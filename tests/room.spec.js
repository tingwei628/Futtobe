import {test,expect} from '@playwright/test'

const origin='http://127.0.0.1:8787'
test.skip(!process.env.TEST_ROOM,'Start npx wrangler dev on 127.0.0.1:8787 and set TEST_ROOM=1')
async function participants(browser,n) {
  const pages=[]
  const errors=[]
  let code
  for(let i=0;i<n;i++){
    const page=await browser.newPage({viewport:{width:850,height:540}})
    pages.push(page)
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error') console.log(i,m.text().slice(0,250))})
    await page.addInitScript(i=>{
      localStorage.futtobe=JSON.stringify({name:'Tester'+i,debug:true,sound:false})
      window.connections=[]
      window.sockets=[]
      window.RTCPeerConnection=class extends RTCPeerConnection {
        constructor(...args){super(...args);connections.push(this)}
      }
      window.WebSocket=class extends WebSocket {
        constructor(...args){super(...args);sockets.push(this)}
      }
    },i)
    await page.goto(origin+(code?'#room='+code:''))
    if(!i) {
      await page.click('#multiBtn')
      await page.check('#roomSize input[value="'+n+'"]')
      await page.getByText('Create room').click()
      code=await page.locator('.roomCode').innerText()
    } else await page.getByText('Join room').click()
    await expect(page.locator('#panel .row')).toHaveCount(i+1,{timeout:9000})
  }
  for(const p of pages) {
    await p.getByRole('button',{name:'Ready',exact:true}).click({timeout:22000})
  }
  for(const p of pages) {
    await expect(p.locator('#hud')).toBeVisible({timeout:9000})
    await p.waitForFunction(()=>sockets.length===1 && sockets[0].readyState===3)
    expect(await p.evaluate(()=>connections.filter(pc=>pc.connectionState==='connected').length)).toBe(n-1)
  }
  return {pages,errors,code}
}
for(const n of [2,4,6,8]) test('room '+n+' live UI match with closed signaling',async({browser})=>{
  test.setTimeout(285000)
  const {pages,errors}=await participants(browser,n)
  try {
    await Promise.all(pages.map(async(p,i)=>{
      await p.mouse.move(425,270)
      await p.mouse.down()
      const key=i%2?'d':'a'
      await p.keyboard.down(key)
      await p.waitForTimeout(960)
      await p.keyboard.up(key)
    }))
    await pages[0].waitForTimeout(2600)
    console.log('Game HUD',await Promise.all(pages.map(p=>p.locator('#debug').innerText())))
    await Promise.all(pages.map(p=>expect(p.locator('#panel')).toBeVisible({timeout:228000})))
    const results=await Promise.all(pages.map(p=>p.locator('#panel').innerText()))
    console.log(results)
    expect(results.every(r=>/Last fighter standing|No survivors/i.test(r))).toBe(true)
    const logs=await Promise.all(pages.map(async(p,i)=>{
      const waiting=p.waitForEvent('download')
      await p.getByText('Save input log').click()
      const d=await waiting
      const stream=await d.createReadStream()
      const chunks=[]
      for await(const b of stream) chunks.push(b)
      return JSON.parse(Buffer.concat(chunks).toString())
    }))
    for(const log of logs) {
      expect(log.tick).toBeLessThanOrEqual(6000)
      expect(log.inputs).toHaveLength(log.tick)
      expect(log).toEqual(logs[0])
    }
    console.log('Verified final',logs[0].hash)
    expect(errors).toEqual([])
  } finally {await Promise.all(pages.map(p=>p.close()))}
})
test('reject wrong origin, wrong path, room overflow and non-signaling frames',async({page,request})=>{
  const home=await page.goto(origin)
  expect(home.headers()['content-security-policy']).toContain("script-src 'self'")
  expect(home.headers()['x-frame-options']).toBe('DENY')
  expect((await request.get(origin+'/api/room/abcd')).status()).toBe(404)
  const url=origin+'/api/room/ABCDEFGHJKLMNPQR?create=1'
  expect((await request.get(url)).status()).toBe(426)
  expect((await request.get(url,{headers:{Origin:'https://invalid.test',Upgrade:'websocket',
    Connection:'Upgrade','Sec-WebSocket-Version':'13','Sec-WebSocket-Key':'dGhlIHNhbXBsZSBub25jZQ=='}})).status()).toBe(403)
  const result=await page.evaluate(async()=>{
    const {VERSION}=await import('/net/protocol.js')
    const root='ws://'+location.host+'/api/room/ABCDEFGHJKLMNPQR'
    const connect=create=>new Promise(resolve=>{
      const ws=new WebSocket(root+(create?'?create=1':''))
      ws.onerror=()=>resolve(null)
      ws.onmessage=e=>{if(JSON.parse(e.data)[1]==='welcome')resolve(ws)}
    })
    const clients=[await connect(true)]
    for(let i=0;i<3;i++)clients.push(await connect(false))
    const full=await connect(false)===null
    const codes=await Promise.all(clients.map((ws,i)=>new Promise(resolve=>{
      ws.onclose=e=>resolve(e.code)
      ws.send(JSON.stringify([VERSION,'join','Tester']))
      for(const msg of [[JSON.stringify([VERSION,'position',1,2])],['[99,"ready",true]'],['a'.repeat(20000)],
        Array(67).fill(JSON.stringify([VERSION,'ready',false]))][i]) ws.send(msg)
    })))
    return {full,codes}
  })
  expect(result).toEqual({full:true,codes:[1008,1008,1008,1008]})
})
for(const mode of ['delay','missing','invalid','desync']) test('RTC fault '+mode,async({browser})=>{
  test.setTimeout(65000)
  const {pages,errors}=await participants(browser,2)
  try {
    // Modify outbound data on one real channel to exercise the peer's checks.
    if(mode==='delay') await pages[1].evaluate(()=>{
      const notice=document.querySelector('#notice')
      new MutationObserver(()=>{
        if(notice.textContent.includes('Waiting'))window.observedWait=true
      }).observe(notice,{childList:true})
    })
    await pages[0].evaluate(mode=>{
      const send=RTCDataChannel.prototype.send
      RTCDataChannel.prototype.send=function(raw) {
        const msg=JSON.parse(raw)
        if(mode==='missing') return
        if(mode==='delay') return setTimeout(()=>send.call(this,raw),650)
        if(mode==='invalid') msg[1]='0000000000000000'
        if(mode==='desync' && msg[2]==='check') msg[4]='deadbeef'
        send.call(this,JSON.stringify(msg))
      }
    },mode)
    if(mode==='delay'){
      await pages[1].waitForFunction(()=>window.observedWait,null,{timeout:4000})
      await expect(pages[1].locator('#time')).toHaveText('2:57',{timeout:6000})
    } else {
      await expect(pages[1].locator('#panel')).toBeVisible({timeout:15000})
      await expect(pages[1].locator('#panel')).not.toContainText(/Last fighter standing|No survivors/i)
      if(mode==='invalid') await expect(pages[1].locator('#panel')).toContainText('Invalid peer')
      if(mode==='desync') await expect(pages[1].locator('#panel')).toContainText('Desync')
    }
    expect(errors).toEqual([])
  } finally {await Promise.all(pages.map(p=>p.close()))}
})
test('disconnect cancels both players without results',async({browser})=>{
  test.setTimeout(60000)
  const {pages,errors}=await participants(browser,2)
  try {
    await pages[0].evaluate(()=>connections[0].close())
    for(const p of pages){
      await expect(p.locator('#panel')).toContainText(/failed|timeout|cancelled|unavailable|closed/i,{timeout:14000})
      await expect(p.locator('#panel')).not.toContainText(/Last fighter standing|No survivors/i)
    }
    expect(errors).toEqual([])
  } finally {await Promise.all(pages.map(p=>p.close()))}
})

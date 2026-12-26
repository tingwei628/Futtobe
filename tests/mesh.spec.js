import {test,expect} from '@playwright/test'

// The test routes signaling locally. All probes cross real RTCDataChannels.
for(const n of [2,4]) test(n+' peers: unique full mesh and bidirectional delivery',async({browser,baseURL})=>{
  test.setTimeout(185000)
  const ids=Array.from({length:n},(_,i)=>String(i+1).padStart(16,'0'))
  const pages=await Promise.all(ids.map(()=>browser.newPage()))
  const signals=[]
  try {
    await Promise.all(pages.map(async(p,i)=>{
      await p.goto(baseURL+'/blank')
      await p.exposeFunction('signal',(to,d)=>signals.push([ids[i],to,d]))
      await p.evaluate(async({ids,i})=>{
        const {Mesh}=await import('/net/mesh.js')
        window.inbox=[]
        window.mesh=new Mesh(ids[i],{signal:window.signal,error:e=>window.failure=e,
          change(){},message:(from,msg)=>inbox.push([from,...msg])})
        mesh.update(ids)
      },{ids,i})
    }))
    const deadline=Date.now()+21000
    while(Date.now()<deadline) {
      // Exercise candidate buffering and duplicate signaling.
      for(const [from,to,d] of signals.splice(0).reverse()) {
        await pages[ids.indexOf(to)].evaluate(([id,d])=>{mesh.receive(id,d);mesh.receive(id,d)},[from,d])
      }
      const status=await Promise.all(pages.map(p=>p.evaluate(()=>window.failure??[...mesh.links.keys()].every(id=>mesh.has(id)))))
      if(status.some(v=>typeof v==='string')) throw Error(status.join())
      if(status.every(Boolean)) break
      await new Promise(resolve=>setTimeout(resolve,40))
    }
    const links=await Promise.all(pages.map(p=>p.evaluate(()=>{
      const offerers=[...mesh.links.values()].filter(l=>l.pc.localDescription?.type==='offer').length
      return {offerers,links:mesh.links.size,sent:mesh.all(['probe'])}
    })))
    expect(links.reduce((n,l)=>n+l.offerers,0)).toBe(n*(n-1)/2)
    for(const l of links){expect(l.links).toBe(n-1);expect(l.sent).toBe(true)}
    for(const [i,p] of pages.entries()) {
      await expect.poll(()=>p.evaluate(()=>inbox.slice().sort())).toEqual(ids.filter((_,k)=>k!==i).map(id=>[id,'probe']))
    }
    await Promise.all(pages.map(p=>p.evaluate(async ids=>{
      const {Lockstep}=await import('/net/lockstep.js')
      const {step,checksum}=await import('/game/sim.js')
      const {bot}=await import('/game/bot.js')
      const events={}
      const params={id:'abc0123456789def',roster:ids.map((id,i)=>[id,'Pilot'+i]),seed:15146,delay:3}
      const session=window.session=new Lockstep(params,mesh,{
        sample:()=>bot(session.state,session.state.players[session.me]),
        step:inputs=>{
          for(const {type} of step(session.state,inputs)) events[type]=(events[type]||0)+1
        },start(){},notice(){},ready:()=>window.ready=true,
        finish:()=>window.result={tick:session.state.tick,events,hash:checksum(session.state),
          inputs:checksum(session.log),winner:session.state.winner,health:session.state.players.map(p=>p.hp)},
        error:e=>window.failure=e
      })
      mesh.callbacks.message=(id,msg)=>session.receive(id,msg,performance.now())
      mesh.callbacks.error=e=>session.fail(e)
    },ids)))
    await Promise.all(pages.map(p=>p.evaluate(()=>session.hello())))
    await Promise.all(pages.map(p=>p.waitForFunction(()=>window.ready)))
    // Accelerate the scheduling clock only. Every tick goes through the production
    // input buffer, simulation, SCTP connection, checksums and final barrier.
    await Promise.all(pages.map(p=>p.evaluate(()=>{
      const start=performance.now()
      session.start(start)
      const timer=setInterval(()=>{
        session.frame(start+2*(performance.now()-start))
        if(session.done)clearInterval(timer)
      },13)
    })))
    const results=await Promise.all(pages.map(async p=>{
      await p.waitForFunction(()=>window.result||window.failure,null,{timeout:146000})
      return p.evaluate(()=>window.result??window.failure)
    }))
    console.log('RTC results',results)
    for(const result of results) {
      expect(result).toEqual(results[0])
      expect(result.tick).toBeLessThanOrEqual(6000)
      expect(result.health.filter(Boolean)).toHaveLength(result.winner===-1?0:1)
      for(const k of ['hit','swing','out']) expect(result.events[k]).toBeGreaterThan(0)
    }
    await Promise.all(pages.map(p=>p.evaluate(()=>mesh.close())))
  } finally {await Promise.all(pages.map(p=>p.close()))}
})

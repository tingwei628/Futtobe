import {test,expect} from '@playwright/test'
test('solo keyboard, mouse and supers without user tick settings',async({page})=>{
  test.setTimeout(155000)
  const errors=[]
  page.on('console',m=>{if(m.type()==='error') errors.push(m.text())})
  page.on('pageerror',e=>errors.push(e.message))
  await page.addInitScript(()=>localStorage.futtobe=JSON.stringify({delay:6}))
  await page.goto('/')
  await page.waitForFunction(()=>!!document.querySelector('#soloBtn').onclick)
  await page.click('#settings')
  await expect(page.locator('#panel select')).toHaveCount(0)
  await page.getByText('Save',{exact:true}).click()
  expect(await page.evaluate(()=>JSON.parse(localStorage.futtobe).delay)).toBeUndefined()
  await page.click('#how')
  await expect(page.locator('#panel')).toContainText('Ring wave')
  await expect(page.locator('#panel')).toContainText('Guard')
  await page.getByText('Got it').click()
  // Observe the real keyboard and pointer samples without altering the simulation.
  await page.evaluate(async()=>{
    const {Controls}=await import('/game/controls.js')
    const read=Controls.prototype.sample
    window.samples=[]
    Controls.prototype.sample=function(view,p,players){
      const input=read.call(this,view,p,players)
      window.samples.push(input)
      window.guarding=p.guard
      return input
    }
  })
  await page.click('#soloBtn')
  await expect(page.locator('#charge, #power')).toHaveCount(0)
  await expect(page.locator('.binding small')).toHaveText(['HOLD','HOLD','HOLD'])
  await page.keyboard.down('ArrowUp')
  await page.keyboard.down('ArrowRight')
  await page.keyboard.down('Space')
  await page.waitForFunction(()=>samples.filter(s=>s.join()==='1,-1,224,1').length>=3)
  await page.keyboard.up('ArrowUp')
  await page.keyboard.up('ArrowRight')
  await page.keyboard.up('Space')
  await page.waitForFunction(()=>samples.at(-1)[3]===0)
  await page.mouse.click(220,320)
  await page.waitForFunction(()=>samples.some(([x,z,a,k])=>!x && !z && k===1 && a>80 && a<180))
  await expect(page.locator('.binding kbd')).toHaveText(['Z','X','C'])
  for(const [key,action] of [['z',2],['X',3],['mouse',2]]) {
    const start=await page.evaluate(()=>samples.length)
    if(key==='mouse') await page.mouse.down({button:'right'})
    else await page.keyboard.down(key)
    await page.waitForFunction(([i,k])=>samples.slice(i).filter(s=>s[3]===k).length>44,[start,action])
    await expect(page.locator('.binding small').nth(action-2)).toHaveText('FIRING')
    await page.keyboard.down('C')
    await page.waitForFunction(()=>guarding>7)
    await expect(page.locator('.binding small').last()).toHaveText('GUARDING')
    await page.keyboard.up('C')
    await page.waitForFunction(k=>samples.at(-1)[3]===k,action)
    if(key==='mouse') await page.mouse.up({button:'right'})
    else await page.keyboard.up(key)
    await page.waitForFunction(()=>samples.at(-1)[3]===0)
  }
  expect(errors).toEqual([])
})

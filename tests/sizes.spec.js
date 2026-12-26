import {test,expect} from '@playwright/test'

test('solo fighter counts persist and switching arenas clears unused avatars',async({page})=>{
  test.setTimeout(90000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error') errors.push(m.text())})
  page.on('websocket',ws=>errors.push(ws.url()))
  await page.goto('/')
  await expect(page.locator('#soloSize :checked')).toHaveValue('4')
  await page.evaluate(async()=>{
    const {Mesh}=await import('/vendor/three.module.min.js')
    const before=Mesh.prototype.onBeforeRender
    window.rendered=new Set()
    Mesh.prototype.onBeforeRender=function(...args){
      if(this.name.endsWith('-left')) rendered.add(this.name)
      before.apply(this,args)
    }
  })
  for(const n of [16,2,12,6,8,4]) {
    await page.check('#soloSize input[value="'+n+'"]')
    await page.evaluate(()=>rendered.clear())
    await page.click('#soloBtn')
    await expect(page.locator('#ranking .life')).toHaveCount(n)
    await page.keyboard.down('z')
    await page.waitForFunction(n=>rendered.size>=n,n)
    await expect(page.locator('.binding small').first()).toHaveText('FIRING')
    await page.keyboard.up('z')
    expect(await page.evaluate(()=>rendered.size)).toBe(n)
    await page.click('#exit')
    await page.getByText('Main menu').click()
  }
  await page.check('#soloSize input[value="16"]')
  await page.reload()
  await expect(page.locator('#soloSize :checked')).toHaveValue('16')
  expect(errors).toEqual([])
})

test('16 fighters finish a solo match and restart with the same count',async({page})=>{
  test.setTimeout(230000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto('/')
  await page.check('#soloSize input[value="16"]')
  await page.click('#soloBtn')
  await page.keyboard.down('z')
  const result=page.locator('#panel .health .row')
  await expect(result).toHaveCount(16,{timeout:210000})
  await page.keyboard.up('z')
  expect(await result.evaluateAll(rows=>rows.filter(r=>+r.dataset.hp>0).length)).toBeLessThanOrEqual(1)
  await page.locator('#panel').getByText('Play again').click()
  await expect(page.locator('#alive')).toHaveText('16 alive')
  await expect(page.locator('#ranking .mine')).toHaveAttribute('data-hp','100')
  expect(errors).toEqual([])
})

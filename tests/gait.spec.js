import {test,expect} from '@playwright/test'
test('walking while guarding alternates boots, standing still returns both to rest',async({page})=>{
  await page.goto('/')
  await page.waitForFunction(()=>!!document.querySelector('#soloBtn').onclick)
  await page.evaluate(async()=>{
    const {Mesh}=await import('/vendor/three.module.min.js')
    const before=Mesh.prototype.onBeforeRender
    window.boots=[]
    let left=0
    Mesh.prototype.onBeforeRender=function(...args) {
      if(this.name==='pilot-0-left') left=this.rotation.x
      if(this.name==='pilot-0-right') boots.push([left,this.rotation.x])
      before.apply(this,args)
    }
  })
  await page.click('#soloBtn')
  await page.keyboard.down('c')
  await page.keyboard.down('ArrowDown')
  await page.waitForFunction(()=>boots.some(([l,r])=>l>.5 && r<-.5) &&
    boots.some(([l,r])=>l<-.5 && r>.5),null,{timeout:1100})
  await page.keyboard.up('ArrowDown')
  await expect(page.locator('.binding small').last()).toHaveText('GUARDING')
  await page.waitForTimeout(215)
  const rest=await page.evaluate(()=>boots.at(-1))
  expect(rest.map(Math.abs)).toEqual([0,0])
})

import {test,expect} from '@playwright/test'
test('WebGL2 desktop scene and frame sample',async({page})=>{
  test.setTimeout(60000)
  await page.goto('/')
  await page.waitForFunction(()=>!!document.querySelector('#soloBtn').onclick)
  for(const [width,height] of [[1440,900],[390,844]]) {
    await page.setViewportSize({width,height})
    await expect(page.locator('#soloSize')).toBeInViewport({ratio:1})
  }
  await page.setViewportSize({width:1920,height:1080})
  await page.keyboard.press('F3')
  await page.click('#soloBtn')
  await page.waitForTimeout(2300)
  const stats=await page.evaluate(async()=>{
    const canvas=document.querySelector('canvas')
    const gl=canvas.getContext('webgl2'), ext=gl.getExtension('WEBGL_debug_renderer_info')
    const start=performance.now()
    let previous=start
    const dt=[]
    await new Promise(done=>requestAnimationFrame(function run(){
      const now=performance.now()
      dt.push(now-previous)
      previous=now
      if(now-start>=10000) done()
      else requestAnimationFrame(run)
    }))
    const avg=(previous-start)/dt.length
    return {userAgent:navigator.userAgent,gpu:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'hidden',
      resolution:[canvas.width,canvas.height],frames:dt.length,ms:avg,fps:1000/avg,
      p95:dt.sort((a,b)=>a-b)[Math.floor(dt.length*.95)],debug:document.querySelector('#debug').textContent}
  })
  console.log(stats)
  expect(+stats.debug.match(/(\d+) draws/)[1]).toBeLessThan(100)
})

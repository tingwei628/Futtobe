import { test,expect,chromium,firefox } from '@playwright/test'
for(const engine of [chromium,firefox]) test(engine.name()+' deterministic replay', async({baseURL})=>{
  const browser=await engine.launch(engine===chromium && process.env.USE_CHROME ? {channel:'chrome'} : {channel:undefined,args:[]})
  try {
    const page=await browser.newPage()
    await page.goto(baseURL+'/blank')
    const result=await page.evaluate(async()=>{
      const {step,checksum,create,C}=await import('/game/sim.js')
      return [4,8,16].map(n=>{
        const s=create(123,n)
        for(let t=0;t<C.ticks && s.winner===null;t++) step(s,s.players.map(({id})=>[
          ((t>>5)+id)%3-1,((t>>6)+id*2)%3-1,t*(id+1)%256,t%101===0?2+(t/101+id)%3:+(t%9===0)]))
        return [s.tick,s.winner,checksum(s)]
      })
    })
    expect(result).toEqual([[5490,0,'5374636b'],[1846,0,'908e565b'],[1228,0,'fe953fc4']])
  } finally {await browser.close()}
})

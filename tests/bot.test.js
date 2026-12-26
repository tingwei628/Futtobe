import {test} from 'node:test'
import assert from 'node:assert/strict'
import {create,step,C,validInput,BOLT,NONE} from '../public/game/sim.js'
import {bot} from '../public/game/bot.js'
import {Controls} from '../public/game/controls.js'
test('bots can swing, use both waves, guard and score through the input interface',()=>{
  const s=create(2), types=new Set()
  while(s.winner===null && s.tick<C.ticks) {
    const inputs=s.players.map(p=>bot(s,p))
    assert.ok(inputs.every(validInput))
    for(const e of step(s,inputs)) types.add(e.type)
  }
  assert.deepEqual(types,new Set(['super','bolt','block','swing','hit','out']))
  assert.ok(s.players[s.winner].hp>0)
  assert.equal(s.players.filter(p=>p.hp>0).length,1)
  assert.equal(s.players.reduce((sum,p)=>sum+p.score,0),3)
})
test('bots respond to a distant attacker without targeting eliminated rivals',()=>{
  const s=create(5,3),[p,near,far]=s.players
  Object.assign(p,{x:0,z:0,source:2,until:C.credit})
  Object.assign(near,{x:5000,z:0})
  Object.assign(far,{x:-8000,z:0})
  assert.equal(bot(s,p)[0],-1)
  far.dead=-1
  assert.equal(bot(s,p)[0],1)
})
test('bots move across a visible lane without walking off the island',()=>{
  for(const z of [0,13000,-13000]) {
    const s=create(1,2),[a,b]=s.players
    Object.assign(a,{x:-8000,z})
    Object.assign(b,{x:8000,z})
    step(s,[[0,0,0,BOLT],NONE])
    let dodged=false
    for(let i=0;i<22;i++) {
      const input=bot(s,b)
      if(input[1]) dodged=true
      step(s,[NONE,input])
    }
    assert.ok(dodged)
    assert.equal(b.falls,0)
  }
})
test('bots time a guard against a visible ring',()=>{
  const s=create(1,2),b=s.players[1]
  step(s,[[0,0,0,2],NONE])
  const events=[]
  for(let i=0;i<22;i++) events.push(...step(s,[NONE,bot(s,b)]))
  assert.ok(events.some(e=>e.type==='block' && e.id===1))
  assert.equal(b.hp,100)
})
test('standing still with X held does not dominate solo matches',()=>{
  let wins=0,shots=0,hits=0
  for(let seed=1;seed<=64;seed++) {
    const s=create(seed),input=new Controls()
    input.key('KeyX',true)
    while(s.winner===null && s.tick<C.ticks) {
      const actions=s.players.map(p=>p.id?bot(s,p):input.sample(null,p,s.players))
      for(const e of step(s,actions)) {
        if(e.type==='bolt' && e.id===0) shots++
        if(e.type==='hit' && e.from===0) hits++
      }
    }
    assert.notEqual(s.winner,null)
    if(s.winner===0) wins++
  }
  console.log('Stationary X across 64 solo seeds',{wins,shots,hits})
  assert.ok(hits>0 && shots>hits)
  assert.ok(wins<=16)
})

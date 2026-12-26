import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Lockstep } from '../public/net/lockstep.js'
import { C,step,checksum } from '../public/game/sim.js'
import { bot } from '../public/game/bot.js'
const params={id:'9999999999999999',delay:3,seed:55,
  roster:[['1111111111111111','A'],['2222222222222222','B']]}
const peer=params.roster[1][0]
function pair() {
  const pending=[],sessions=[],out=[]
  for(let i=0;i<2;i++){
    const mesh={id:params.roster[i][0],links:new Map([[i,1]]),has:()=>true,close(){},
      all:msg=>{pending.push([i,structuredClone(msg)]);return true},send(){}}
    const session=new Lockstep(params,mesh,{start(){},ready(){},notice(){},
      sample:()=>bot(session.state,session.state.players[i]),step:row=>step(session.state,row),
      error:e=>out.push(e),finish:()=>out.push('ok')})
    sessions.push(session)
    session.hello()
  }
  const deliver=()=>{while(pending.length){
    const [i,msg]=pending.shift()
    sessions[1-i].receive(params.roster[i][0],msg,0)
  }}
  deliver()
  sessions.forEach(s=>s.start(0))
  return {sessions,pending,out,deliver,a:sessions[0],b:sessions[1]}
}
test('transport-independent 3 tick delay, delayed input, final hash and health',()=>{
  const {sessions,a,b,deliver,out}=pair()
  for(let t=0;t<=C.ticks+10;t++){
    if(t%4===0) deliver()
    sessions.forEach(s=>s.frame(t*1000/30))
  }
  deliver()
  assert.deepEqual(out,['ok','ok'])
  assert.equal(a.log.length,a.state.tick)
  assert.ok(a.state.tick<=C.ticks)
  assert.notEqual(a.state.winner,null)
  assert.deepEqual(a.log,b.log)
  assert.equal(checksum(a.state),checksum(b.state))
})
test('no progress without complete input, independent capped sampling and timeout',()=>{
  const {a,out}=pair()
  a.frame(400)
  assert.equal(a.state.tick,3)
  a.sample(500)
  assert.equal(a.state.tick,3)
  assert.equal(a.next,13)
  a.frame(6500)
  assert.match(out[0],/timeout/)
})
test('drop identical duplicate, reject conflict, out-of-order, invalid data or version',()=>{
  const {a,out}=pair(),i=['i',3,[0,0,5,1]]
  a.receive(peer,i,0)
  a.receive(peer,i,0)
  assert.equal(out.length,0)
  a.receive(peer,['i',3,[0,0,5,0]],0)
  assert.match(out[0],/duplicate/)
  for(const bad of [['i',999,[0,0,0,0]],['i',3,[0,0,1,5]],['state',{}],['sync',{version:99}]]) {
    const p=pair()
    p.a.receive(peer,bad,0)
    assert.equal(p.a.done,true)
  }
})
test('desync cancels at first mismatched checkpoint',()=>{
  const {sessions,b,out,deliver}=pair()
  b.state.rng++
  for(let t=0;t<=180;t++){
    deliver()
    sessions.forEach(s=>s.frame(t*1000/30))
  }
  assert.match(out[0],/Desync/)
  assert.equal(b.state.tick,150)
})
test('wall clock limit and absent periodic checksum both cancel',()=>{
  const p=pair()
  p.a.lastProgress=240000
  p.a.frame(240001)
  assert.match(p.out[0],/timeout/)
  const {sessions,out,pending,deliver}=pair()
  for(let t=0;t<330;t++) {
    for(let i=pending.length-1;i>=0;i--) if(pending[i][1][0]==='check') pending.splice(i,1)
    deliver()
    sessions.forEach(s=>s.frame(t*1000/30))
  }
  assert.match(out[0],/Missing checksum/)
})
test('wrong final health cannot be certified',()=>{
  const {sessions,pending,out,deliver}=pair()
  for(let t=0;t<=C.ticks+5;t++){
    deliver()
    sessions.forEach(s=>s.frame(t*1000/30))
    if(pending.some(([,msg])=>msg[0]==='check' && msg[3])) break
  }
  for(const [,msg] of pending) if(msg[0]==='check' && msg[3]) {
    const hp=msg[3], i=Math.max(0,hp.findIndex(x=>x>0))
    hp[i]=hp[i]===1?2:Math.abs(hp[i]-1)
  }
  deliver()
  assert.ok(out.length===2 && out.every(s=>s.includes('Desync')))
})

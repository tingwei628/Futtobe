import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Controls} from '../public/game/controls.js'
import {C,SWING,SUPER,BOLT,GUARD,create,step,NONE} from '../public/game/sim.js'

test('keyboard heading persists with no pointer, mixed keys stay normalized',()=>{
  const input=new Controls(), pilot=create(1).players[0]
  input.key('ArrowLeft',true)
  input.key('KeyA',true)
  assert.deepEqual(input.sample(null,pilot),[-1,0,128,0])
  input.key('ArrowLeft',false)
  input.key('KeyA',false)
  input.key('Space',true)
  input.key('Space',false)
  assert.deepEqual(input.sample(null,pilot),[0,0,128,SWING])
  assert.equal(input.sample(null,pilot)[3],0)
})
test('pointer switches aim and buttons are independent',()=>{
  const input=new Controls(),pilot=create(1).players[0], view={cursor:(x,y)=>[x,y]}
  input.point(0,2000)
  input.button(0,true)
  assert.deepEqual(input.sample(view,pilot),[0,0,64,SWING])
  input.button(2,true)
  assert.equal(input.sample(view,pilot)[3],SUPER)
  assert.equal(input.sample(view,pilot)[3],SUPER)
  input.button(2,false)
  assert.equal(input.sample(view,pilot)[3],SWING)
  input.button(0,false)
  assert.equal(input.sample(view,pilot)[3],0)
})
test('shift does not cast, and letter case never changes the action or release',()=>{
  for(const [letter,action] of [['z',SUPER],['x',BOLT],['c',GUARD]]) {
    const input=new Controls(), pilot=create(1).players[0]
    for(const key of [letter,letter.toUpperCase(),'Key'+letter.toUpperCase()]) {
      input.key('ShiftLeft',true)
      assert.equal(input.sample(null,pilot)[3],0)
      input.key(key,true)
      input.key('ShiftLeft',false)
      input.key(letter,false)
      assert.equal(input.sample(null,pilot)[3],action)
      assert.equal(input.sample(null,pilot)[3],0)
    }
  }
})
test('Z, X and right mouse start immediately, repeat continuously and stop on release',()=>{
  const interval=C.wavePeriod
  for(const [key,name] of [['KeyZ','super'],['KeyX','bolt'],['MouseRight','super']]) {
    const input=new Controls(),s=create(15,2),casts=[]
    const hold=down=>key==='MouseRight'?input.button(2,down):input.key(key,down)
    hold(true)
    for(let t=0;t<4*interval;t++){
      if(t===2*interval+1) hold(false)
      const command=input.sample(null,s.players[0])
      for(const e of step(s,[command,NONE])) if(e.type===name) casts.push([t,e.type])
    }
    assert.deepEqual(casts,[0,1,2].map(i=>[i*interval,name]))
  }
})
test('the latest held special wins, reset releases both and cancels a pending tap',()=>{
  const input=new Controls(),pilot=create(1).players[0]
  input.key('KeyX',true)
  input.key('KeyZ',true)
  assert.equal(input.sample(null,pilot)[3],SUPER)
  assert.equal(input.sample(null,pilot)[3],SUPER)
  input.key('KeyZ',false)
  assert.equal(input.sample(null,pilot)[3],BOLT)
  input.key('KeyC',true)
  input.reset()
  assert.equal(input.sample(null,pilot)[3],0)
})
test('holding C overrides attacks, releasing immediately resumes the held wave',()=>{
  const input=new Controls(),p=create(8,2).players[0]
  input.key('c',true)
  input.key('X',true)
  for(let t=0;t<300;t++) assert.equal(input.sample(null,p)[3],GUARD)
  input.key('C',false)
  assert.equal(input.sample(null,p)[3],BOLT)
})
test('keyboard can backpedal while swinging at an unshielded enemy',()=>{
  const input=new Controls(), p={x:0,z:0,id:0}
  const players=[p,{id:1,x:0,z:1500,shield:12},{id:2,x:0,z:-2200}]
  input.key('ArrowDown',true)
  input.key('Space',true)
  assert.deepEqual(input.sample(null,p,players),[0,1,192,SWING])
  players[2].dead=20
  assert.deepEqual(input.sample(null,p,players),[0,1,64,SWING])
})
test('mouse prioritizes an indicated helmet, never snaps across the arena',()=>{
  const input=new Controls(),p={id:0,x:0,z:0}
  const players=[p,{id:1,x:1500,z:0},{id:2,x:2800,z:1200}]
  const view={cursor:(x,y)=>[x,y]}
  input.point(2800,0)
  input.button(0,true)
  assert.equal(input.sample(view,p,players)[2],14)
  input.point(-2800,0)
  assert.equal(input.sample(view,p,players)[2],128)
})
test('line wave acquires distant targets, C guards',()=>{
  const input=new Controls(),p={id:0,x:0,z:0}
  const players=[p,{id:1,x:8300,z:0}]
  input.key('KeyX',true)
  assert.deepEqual(input.sample(null,p,players),[0,0,0,3])
  input.key('KeyX',false)
  assert.equal(input.sample(null,p,players)[3],0)
  input.key('KeyC',true)
  assert.equal(input.sample(null,p,players)[3],4)
})

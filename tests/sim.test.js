import { test } from 'node:test'
import assert from 'node:assert/strict'
import { C,create,step,checksum,NONE,GUARD,validInput,aim,direction,arenaRadius,SUPER,BOLT } from '../public/game/sim.js'

test('spawn slots form a regular polygon inside each arena',()=>{
  for(let n=2;n<=16;n++) {
    const {players}=create(1,n)
    const spacing=players.map((p,i)=>{
      const q=players[(i+1)%n]
      assert.ok(Math.hypot(p.x,p.z)<arenaRadius(n)-C.body)
      assert.equal(p.aim,aim(-p.x,-p.z))
      return Math.hypot(p.x-q.x,p.z-q.z)
    })
    assert.ok(Math.min(...spacing)>C.reach)
    assert.ok(Math.max(...spacing)-Math.min(...spacing)<3)
  }
  assert.throws(()=>create(1,17),RangeError)
})

test('both waves reach the last fighter across the largest arena',()=>{
  for(const action of [SUPER,BOLT]) {
    const s=create(1,16),edge=arenaRadius(16)
    assert.equal(edge,25500)
    const first=s.players[0],last=s.players.at(-1)
    first.x=-edge
    last.x=edge
    first.z=last.z=0
    const idle=s.players.map(()=>NONE)
    step(s,[[0,0,0,action],...idle.slice(1)])
    while(s.tick<Math.ceil(2*edge/C.waveSpeed)) step(s,idle)
    assert.equal(last.hp,100-C.damage[action])
    assert.equal(last.falls,0)
    step(s,idle)
    assert.equal(last.falls,1)
  }
})

test('full deterministic replay and hard stop',()=>{
  for (let i=0;i<2;i++) {
    const s = create(123)
    assert.equal(checksum(s),'24650944')
    for (let t=0;t<=C.ticks;t++) step(s,s.players.map(({id})=>[
      ((t>>5)+id)%3-1,((t>>6)+id*2)%3-1,t*(id+1)%256,t%101===0?2+(t/101+id)%3:+(t%9===0)]))
    assert.equal(s.tick,5490)
    assert.equal(s.winner,0)
    assert.equal(checksum(s),'5374636b')
    const copy = structuredClone(s)
    copy.rng++
    assert.notEqual(checksum(s),checksum(copy))
    assert.equal(checksum({x:1,z:2}),checksum({z:2,x:1}))
  }
})
test('aim roundtrip, malformed inputs',()=>{
  for (let i=0;i<256;i++) assert.equal(aim(...direction(i)),i)
  for (const i of [null,{},[0,0,0],[0,0,0,true],[0,0,0,5],[0,0,0,-1],[2,0,0,1],[0,0,256,1],[0.5,0,1,1]])
    assert.equal(validInput(i),false)
})
function duel() {
  const s = create(42,2)
  Object.assign(s.players[0],{x:-900,z:0})
  Object.assign(s.players[1],{x:900,z:0})
  return s
}
const right = [0,0,0,1], left = [0,0,128,1], idle = [NONE,NONE]
const wave=[0,0,0,2]
test('no pickups or charge, mirrored swings deal equal damage',()=>{
  const s=duel(), [a,b]=s.players
  assert.ok(!('orbs' in s || 'energy' in a))
  step(s,[right,left])
  assert.equal(a.vx,-C.power)
  assert.equal(b.vx,C.power)
  assert.ok(!('charge' in a || 'fullCharge' in C))
  assert.equal(b.hp,a.hp)
  assert.deepEqual(step(s,[right,left]),[])
})
test('normal hit: short displacement and early recovery with counter-steering',()=>{
  for(const steer of [0,-1]) {
    const s=duel(),b=s.players[1],origin=b.x
    step(s,[right,NONE])
    let peak=0
    for(let i=0;i<45;i++) {
      step(s,[NONE,[steer,0,128,0]])
      peak=Math.max(peak,b.x-origin)
    }
    assert.equal(peak,steer?1711:3821)
    assert.equal(b.dead,0)
  }
})
test('ring-out, credit, respawn shield, cooldown and angle',()=>{
  const s=duel(), [a,b]=s.players
  a.x=C.radius-2600
  b.x=C.radius-700
  step(s,[left,NONE])
  assert.equal(b.vx,0)
  step(s,[right,NONE])
  assert.equal(b.vx,0)
  for(let i=0;i<C.cooldown;i++)step(s,idle)
  step(s,[right,NONE])
  step(s,idle)
  step(s,idle)
  assert.equal(a.score,0)
  assert.equal(b.hp,C.maxHp-C.damage[1]-C.fallDamage)
  assert.equal(s.winner,null)
  for(let i=0;i<C.respawn;i++) step(s,idle)
  assert.equal(b.dead,0)
  assert.ok(b.shield)
  a.x=b.x-1500
  a.z=b.z
  step(s,[right,NONE])
  assert.equal(b.vx,0)
  assert.equal(b.hp,C.maxHp-C.damage[1]-C.fallDamage)
  Object.assign(b,{x:C.radius+100,source:0,until:s.tick,hp:1})
  step(s,idle)
  assert.equal(a.score,0)
  assert.equal(b.hp,0)
  assert.equal(s.winner,0)
})
test('every attack damages unshielded targets and grants the last survivor an immediate win',()=>{
  for(const action of [1,2,3]) {
    const s=duel(),[a,b]=s.players

    b.score=2
    b.hp=C.damage[action]
    const events=step(s,[[0,0,0,action],NONE])
    if(action!==1) events.push(...step(s,idle))
    assert.equal(events.find(e=>e.type==='hit').damage,C.damage[action])
    assert.equal(events.filter(e=>e.type==='out').length,1)
    assert.equal(a.score,1)
    assert.equal(b.hp,0)
    assert.equal(s.winner,0)
    const end=structuredClone(s)
    assert.deepEqual(step(s,[right,left]),[])
    assert.deepEqual(s,end)
  }
})
test('simultaneous lethal swings count for both players, producing a draw',()=>{
  const s=duel()
  s.players.forEach(p=>p.hp=1)
  step(s,[right,left])
  assert.deepEqual(s.players.map(p=>[p.hp,p.score]),[[0,1],[0,1]])
  assert.equal(s.winner,-1)
})
test('eliminated players never respawn, hit or block others',()=>{
  const s=create(2,3),[a,b,c]=s.players
  Object.assign(a,{x:0,z:0})
  Object.assign(b,{x:1800,z:0,hp:1})
  Object.assign(c,{x:0,z:12000})
  step(s,[right,NONE,NONE])
  assert.equal(b.hp,0)
  assert.equal(s.winner,null)
  a.x=b.x
  const out=structuredClone(b)
  for(let t=0;t<2*C.respawn;t++) assert.deepEqual(step(s,[NONE,wave,NONE]),[])
  assert.deepEqual(b,out)
  assert.equal(a.x,b.x)
  assert.equal(a.hp,C.maxHp)
  Object.assign(c,{x:C.radius+1,hp:1,source:0,until:s.tick+1})
  step(s,[NONE,NONE,NONE])
  assert.equal(a.score,2)
  assert.equal(s.winner,0)
})
test('overtime drains all remaining HP and cannot run past the limit',()=>{
  const s=create(25,2)
  for(let t=0;t<C.regulation;t++) step(s,idle)
  assert.equal(s.winner,null)
  assert.ok(s.players.every(p=>p.hp===100))
  for(let t=C.regulation;t<C.ticks;t++) step(s,idle)
  assert.equal(s.winner,-1)
  assert.equal(s.tick,C.ticks)
  assert.ok(s.players.every(p=>!p.hp && !p.score))
})
test('waves switch instantly, including right after ordinary swings and defense',()=>{
  const s=create(20,2)
  for(const [action,type] of [[1,'swing'],[2,'super'],[3,'bolt'],[2,'super'],[4,null],[3,'bolt']]) {
    const events=step(s,[[0,0,0,action],NONE])
    assert.equal(events[0]?.type??null,type)
  }
  assert.equal(s.waves.length,4)
  assert.ok(!('skillCd' in s.players[0]))
})
test('both wave fronts travel across the full diameter and hit each target once',()=>{
  for(const action of [2,3]) {
    const s=create(20,4),[a,b,c,d]=s.players
    Object.assign(a,{x:-16100,z:0})
    Object.assign(b,{x:15900,z:0})
    Object.assign(c,{x:0,z:C.boltWidth+1})
    Object.assign(d,{x:0,z:0})
    const hits=[]
    for(let t=0;t<43;t++){
      const events=step(s,[t?NONE:[0,0,0,action],NONE,NONE,NONE])
      for(const e of events) if(e.type==='hit') hits.push([t,e.id])
    }
    assert.deepEqual(hits.map(h=>h[1]),action===2?[2,3,1]:[3,1])
    assert.ok(hits.at(-1)[0]>35)
    assert.equal(s.waves.length,0)
  }
})
test('guarding preserves full movement in all eight directions, including during transitions',()=>{
  for(const x of [-1,0,1]) for(const z of [-1,0,1]) {
    const s=create(1,2), [a,b]=s.players
    const offset=b.z-a.z
    for(const action of [0,GUARD,GUARD,0]) {
      step(s,[[x,z,0,action],[x,z,0,0]])
      assert.equal(a.x,b.x)
      assert.equal(b.z-a.z,offset)
      assert.equal(a.guard>0,action===GUARD)
    }
  }
})
test('a timed guard blocks all three attacks and a held guard takes only one HP',()=>{
  const guard=[0,0,0,GUARD]
  for(const action of [1,2,3]) for(const early of [false,true]) {
    const s=duel(),b=s.players[1]
    if(early) for(let i=0;i<C.parry;i++) step(s,[NONE,guard])
    const events=[...step(s,[[0,0,0,action],guard]),...step(s,[NONE,guard])]
    assert.equal(events.filter(e=>e.type==='block').length,1)
    assert.equal(b.hp,early?99:100)
    assert.equal(b.vx,0)
    assert.equal(b.stun,0)
    step(s,[NONE,[-1,0,128,GUARD]])
    assert.equal(b.x,900-C.speed)
  }
})
test('overlap separation, exact shield expiry and invalid seed',()=>{
  assert.throws(()=>create(0))
  const s=duel(), [a,b]=s.players
  a.x=b.x=0
  b.shield=1
  step(s,[right,NONE])
  assert.equal(b.x-a.x,2*C.body)
  assert.equal(b.vx,C.power)
})
test('stacked hits are capped and credit goes to strongest, then lower id',()=>{
  const s=create(18,3),[a,b,c]=s.players
  Object.assign(a,{x:-1900,z:0})
  Object.assign(b,{x:0,z:0})
  Object.assign(c,{x:0,z:-1900})
  step(s,[right,NONE,[0,0,64,1]])
  assert.ok(Math.hypot(b.vx,b.vz)<=C.maxImpulse+1)
  assert.equal(b.source,0)
})
test('swing catches late arrivals, locks facing, and hits each target once',()=>{
  const s=duel(), [a,b]=s.players
  b.x=a.x+C.reach+220
  assert.equal(step(s,[right,NONE]).length,1)
  assert.equal(step(s,[[0,0,128,0],[-1,0,0,0]])[0].type,'hit')
  assert.equal(b.vx,C.power)
  for(let i=0;i<C.active;i++) {
    Object.assign(b,{x:a.x+1800,vx:0})
    assert.equal(step(s,idle).length,0)
  }
})
test('a launched line keeps its original direction and can be dodged',()=>{
  const s=create(6,3),[a,b,c]=s.players
  Object.assign(a,{x:0,z:0})
  Object.assign(b,{x:12000,z:0})
  Object.assign(c,{x:15000,z:0})
  step(s,[[0,0,0,3],NONE,NONE])
  for(let i=0;i<20;i++) step(s,[[0,-1,128,0],[0,1,0,0],NONE])
  assert.equal(b.hp,100)
  assert.equal(c.hp,97)
})
test('new arena and walking speed apply equally to both axes',()=>{
  const s=duel(), [a,b]=s.players
  Object.assign(a,{x:13000,z:0})
  Object.assign(b,{x:0,z:-13000})
  step(s,[[1,0,0,0],[0,-1,0,0]])
  assert.equal(a.x,13244)
  assert.equal(b.z,-13244)
  assert.equal(a.dead+b.dead,0)
  assert.equal(C.radius,16500)
})

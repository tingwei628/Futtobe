import { readFileSync } from 'node:fs'
import { create,step,checksum,configHash,C } from '../public/game/sim.js'
import { VERSION } from '../public/net/protocol.js'
import assert from 'node:assert/strict'

const {params,inputs,tick,hash}=JSON.parse(readFileSync(process.argv[2],'utf8'))
assert.equal(params.config,configHash)
assert.equal(params.version,VERSION)
const s=create(params.seed,params.roster.length)
assert.equal(checksum(s),params.initial)
assert.ok(inputs.length===tick && tick<=C.ticks)
for(const row of inputs) {
  step(s,row)
  if(s.tick%150===0) console.log(s.tick,checksum(s))
}
assert.equal(s.tick,tick)
console.log('Health',s.players.map(p=>p.hp),'Winner',s.winner,'KOs',s.players.map(p=>p.score))
assert.equal(checksum(s),hash)

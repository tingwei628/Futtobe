import { C,create,checksum,configHash,NONE,validInput } from '../game/sim.js'
import { VERSION,INPUT_DELAY,ID,NAME,HASH,MAX_ONLINE,integer } from './protocol.js'

const CHECK=150, FUTURE=60, WAIT=6000, LIMIT=240000
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
const validHash=s=>typeof s==='string' && HASH.test(s)
export class Lockstep {
  buffer=new Map()
  reports=new Map()
  synced=new Set()
  confirmed=new Set()
  started=false
  done=false
  status='syncing'
  log=[]
  waitSince=null
  rtt=null
  ping=-1
  constructor(params,mesh,hooks) {
    const {id,seed,delay,roster}=params
    if(typeof id!=='string' || !ID.test(id) || !integer(seed,1,0xffffffff)
        || delay!==INPUT_DELAY || !Array.isArray(roster) || !integer(roster.length,2,MAX_ONLINE)
        || roster.some(([key,name],i)=>typeof key!=='string' || !ID.test(key) ||
           typeof name!=='string' || !NAME.test(name) || (i>0 && key<=roster[i-1][0]))) throw Error('Invalid proposal')
    this.mesh=mesh
    this.hooks=hooks
    this.ids=roster.map(p=>p[0])
    this.me=this.ids.indexOf(mesh.id)
    this.peers=roster.length-1
    if(this.me<0 || this.ids.some(k=>k!==mesh.id && !mesh.has(k)) || mesh.links.size!==this.peers)
      throw Error('Incomplete mesh')
    this.state=create(seed,roster.length)
    this.params={id,seed,delay,roster,version:VERSION,config:configHash,tick:0,initial:checksum(this.state)}
    this.next=delay
    for(let t=0;t<delay;t++) this.buffer.set(t,this.ids.map(()=>NONE))
    this.expected=this.ids.map(()=>delay)
    this.nextCheck=this.ids.map(()=>CHECK)
    this.finalTick=null
  }
  hello() {this.mesh.all(['sync',this.params])}
  // The signaling room releases the match only after every participant has
  // verified the complete proposal directly on every open channel.
  start(now) {
    if(this.done || this.started || this.synced.size!==this.peers) return this.fail('Incomplete start confirmation.')
    this.started=true
    this.mesh.started=true
    this.origin=this.lastProgress=now
    this.status='OK'
    this.hooks.start(this.state,this.params.roster.map(p=>p[1]),this.me)
    this.sample(now)
  }
  // Hidden tabs can lose animation frames. Peer inputs drive the clock there,
  // with a timer for quiet channels and timeout checks.
  setBackground(hidden) {
    clearInterval(this.backgroundTimer)
    this.backgroundTimer=hidden && !this.done
      ? setInterval(()=>this.frame(performance.now()),1000/C.hz)
      : null
  }
  receive(id,msg,now) {
    if(this.done) return
    const i=this.ids.indexOf(id)
    const [type,t,data,extra]=msg
    if(i<0 || i===this.me) return this.fail('Unknown peer.')
    if(type==='sync' && msg.length===2) {
      if(!equal(t,this.params)) return this.fail('Start parameters differ.')
      if(this.synced.has(id)) return
      this.synced.add(id)
      if(this.synced.size===this.peers) this.hooks.ready(this.params)
      return
    }
    if(!this.synced.has(id)) return this.fail('Unconfirmed sender.')
    if(type==='i' && msg.length===3 && validInput(data) && integer(t,this.params.delay,C.ticks-1)) {
      if(t<this.expected[i]) {
        const old=this.log[t]?.[i] ?? this.buffer.get(t)?.[i]
        if(!equal(data,old)) this.fail('Conflicting duplicate input.')
        return
      }
      if(t!==this.expected[i] || t>this.state.tick+FUTURE) return this.fail('Invalid input sequence.')
      this.expected[i]++
      this.insert(i,t,data)
      if(this.backgroundTimer) this.frame(now)
      return
    }
    if(type==='check' && msg.length===4 && validHash(data) && integer(t,1,C.ticks)) {
      const final=extra!==null, next=this.nextCheck[i]
      if(final && (!Array.isArray(extra) || extra.length!==this.ids.length ||
          !extra.every(hp=>integer(hp,0,C.maxHp)) || extra.filter(Boolean).length>1))
        return this.fail('Invalid final health.')
      // A terminal tick replaces the upcoming periodic check, including when
      // the final knockout falls exactly on a checkpoint.
      if(t>this.state.tick+FUTURE || t<=next-CHECK || t>next || (!final && (t!==next || t===C.ticks)))
        return this.fail('Invalid checksum sequence.')
      if(final) {
        if((this.finalTick!==null && this.finalTick!==t) ||
            (this.state.tick>=t && (this.state.tick!==t || this.state.winner===null)))
          return this.fail('Desync at final tick.')
        this.finalTick=t
      }
      this.nextCheck[i]=final?Infinity:next+CHECK
      this.report(i,t,data,extra)
      return
    }
    if(type==='ack' && msg.length===2 && validHash(t) && this.nextCheck[i]===Infinity) {
      if(this.endHash && this.endHash!==t) return this.fail('Final checksum mismatch.')
      this.endHash=t
      this.confirmed.add(id)
      this.finish()
      return
    }
    if(type==='ping' && msg.length===2 && integer(t,0,LIMIT)) {
      this.mesh.send(id,['pong',t])
      return
    }
    if(type==='pong' && msg.length===2 && integer(t,0,LIMIT)) {
      if(this.ping===t) this.rtt=Math.max(this.rtt??0,Math.round(now-this.origin-t))
      return
    }
    this.fail('Invalid peer input. Match cancelled.')
  }
  insert(i,t,input) {
    if(!this.buffer.has(t)) this.buffer.set(t,this.ids.map(()=>null))
    this.buffer.get(t)[i]=input
  }
  // Producer has its own clock. It keeps filling a bounded lookahead even
  // if a missing remote input blocks the consumer.
  sample(now) {
    if(!this.started || this.done) return
    const current=Math.max(0,now-this.origin)
    if(current>LIMIT || now-this.lastProgress>WAIT) return this.fail('Peer timeout. Match cancelled.')
    if(this.state.winner!==null) return
    if(this.nextCheck.some((tick,i)=>i!==this.me && this.state.tick-tick>=CHECK)) {
      return this.fail('Missing checksum. Match cancelled.')
    }
    const target=Math.min(Math.floor(current*C.hz/1000)+this.params.delay,
      this.state.tick+this.params.delay+6,C.ticks-1)
    while(this.next<=target && !this.done) {
      const input=this.hooks.sample()
      this.insert(this.me,this.next,input)
      if(!this.mesh.all(['i',this.next,input])) return
      this.next++
    }
    if(current-this.ping>2000) {
      this.ping=Math.floor(current)
      this.rtt=null
      this.mesh.all(['ping',this.ping])
    }
  }
  frame(now) {
    if(this.done || !this.started) return 1
    this.sample(now)
    const goal=Math.max(0,(now-this.origin)*C.hz/1000)
    const end=Math.min(C.ticks,Math.floor(goal),this.state.tick+10)
    while(!this.done && this.state.winner===null && this.state.tick<end) {
      const t=this.state.tick, row=this.buffer.get(t)
      if(!row || row.includes(null)) {
        this.waitSince??=now
        if(now-this.waitSince>180 && this.status!=='waiting') {
          this.status='waiting'
          this.hooks.notice('Waiting for inputs…',C.ticks)
        }
        break
      }
      if(this.status==='waiting'){this.status='OK';this.hooks.notice('',1)}
      this.waitSince=null
      this.buffer.delete(t)
      this.log.push(row)
      this.hooks.step(row)
      this.lastProgress=now
      const final=this.state.winner!==null
      if(this.finalTick!==null && (final ? t+1!==this.finalTick : t+1>=this.finalTick)) {
        this.fail('Desync at final tick.')
        break
      }
      if(final || (t+1)%CHECK===0) {
        const hash=checksum(this.state), health=final?this.state.players.map(p=>p.hp):null
        if(final) {
          this.finalTick=t+1
          this.hooks.notice('Verifying result…',C.ticks)
        }
        if(!this.mesh.all(['check',t+1,hash,health])) break
        this.report(this.me,t+1,hash,health)
      }
    }
    return Math.max(0,Math.min(1,goal-this.state.tick))
  }
  report(i,t,hash,health) {
    const report=this.reports.get(t)??{hash,health,who:new Set()}
    if(report.hash!==hash || !equal(report.health,health)) return this.fail('Desync at tick '+t+'. Match cancelled.')
    report.who.add(i)
    this.reports.set(t,report)
    if(report.who.size!==this.ids.length) return
    this.reports.delete(t)
    if(health!==null) {
      if(this.endHash && this.endHash!==hash) return this.fail('Final checksum mismatch.')
      this.endHash=hash
      this.verified=true
      if(this.mesh.all(['ack',hash])) this.finish()
    }
  }
  finish() {
    if(!this.verified || this.confirmed.size!==this.peers || this.done) return
    this.done=true
    this.setBackground(false)
    this.status='verified'
    this.hooks.finish()
  }
  fail(reason) {
    if(this.done) return
    this.status='cancelled'
    this.close()
    this.hooks.error(reason)
  }
  close() {
    this.done=true
    this.setBackground(false)
    this.mesh.close()
  }
  download() {
    const text=JSON.stringify({params:this.params,inputs:this.log,tick:this.state.tick,hash:checksum(this.state)})
    const url=URL.createObjectURL(new Blob([text],{type:'application/json'}))
    const a=document.createElement('a')
    a.download='futtobe-'+this.params.id+'.json'
    a.href=url
    a.click()
    setTimeout(()=>URL.revokeObjectURL(url),1000)
  }
}

import { VERSION,INPUT_DELAY,CODE,ID,NAME,MAX_SIGNAL,ROOM_SIZES,fits } from './protocol.js'
import { Mesh } from './mesh.js'
import { Lockstep } from './lockstep.js'

export function newCode() {
  const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>alphabet[b&31]).join('')
}

export class Lobby {
  members=[]
  early=new Map()
  cancelled=new Set()
  constructor(code,capacity,prefs,hooks) {
    if(!CODE.test(code)) throw Error('Invalid room code.')
    this.hooks=hooks
    const url=new URL('/api/room/'+code,location.href)
    url.protocol=location.protocol==='https:'?'wss:':'ws:'
    if(capacity) {
      url.searchParams.set('create','1')
      url.searchParams.set('size',capacity)
    }
    const ws=this.ws=new WebSocket(url)
    ws.onopen=()=>this.send('join',prefs.name)
    ws.onmessage=e=>{
      if(this.closed || this.playing) return
      try {
        if(!fits(e.data,MAX_SIGNAL)) throw Error()
        const msg=JSON.parse(e.data)
        if(!Array.isArray(msg) || msg[0]!==VERSION) throw Error()
        this.handle(...msg.slice(1))
      } catch {this.fail('Room protocol error. Reload to check for updates.')}
    }
    ws.onclose=e=>{
      if(e.reason==='Room idle') this.expire()
      else this.fail('Room unavailable or signaling quota reached. Check your code or try later. Solo is still available.')
    }
    this.timer=setTimeout(()=>this.fail('Signaling timed out. Try again later.'),12000)
  }
  send(...msg) {
    if(this.closed || this.playing) return
    if(this.ws.readyState!==1 || this.ws.bufferedAmount>65536) return this.fail('Signaling unavailable.')
    try {this.ws.send(JSON.stringify([VERSION,...msg]))}
    catch {this.fail('Signaling unavailable.')}
  }
  activity() {
    if(this.members.length===1) this.send('activity')
  }
  show() {
    const mine=this.members.find(m=>m.id===this.mesh.id)
    const complete=this.members.length>=2 && this.members.every(p=>p===mine || this.mesh.has(p.id))
    this.hooks.room(this.members,this.mesh,!!(complete&&!this.session),mine?.ready)
    if(complete && this.canLaunch) {
      this.canLaunch=false
      this.send('launch',this.session.params.id)
    }
  }
  stopCountdown() {
    clearTimeout(this.countdownTimer)
    this.starting=this.canLaunch=false
  }
  handle(type,d,arg) {
    if(type==='error') return this.fail(String(d).slice(0,128))
    if(type==='idle') return this.expire()
    if(type==='welcome' && !this.mesh && ID.test(d)) {
      this.mesh=new Mesh(d,{
        signal:(id,data)=>this.send('signal',id,data),
        error:reason=>this.playing?this.session.fail(reason):this.fail(reason),
        change:()=>this.show(),
        message:(id,msg)=>{
          if(msg[0]==='sync' && this.cancelled.has(msg[1]?.id)) return
          if(this.session) this.session.receive(id,msg,performance.now())
          else if(msg[0]==='sync' && !this.early.has(id)) this.early.set(id,msg)
          else this.fail('Unexpected peer message.')
        }
      })
      return
    }
    if(type==='room' && Array.isArray(d) && ROOM_SIZES.includes(arg) && d.length<=arg &&
      d.every(m=>typeof m.name==='string' && NAME.test(m.name) && typeof m.ready==='boolean')) {
      clearTimeout(this.timer)
      this.stopCountdown()
      if(this.session) {
        this.cancelled.add(this.session.params.id)
        this.session=null
        this.early.clear()
      }
      this.capacity=arg
      this.members=d
      this.mesh.update(d.map(m=>m.id))
      for(const id of this.early.keys()) if(!this.mesh.links.has(id)) this.early.delete(id)
      this.show()
      return
    }
    if(type==='signal' && !this.members.some(m=>m.id===d)) return
    if(type==='signal') return this.mesh.receive(d,arg)
    if(type==='proposal' && !this.session && this.members.every(m=>m.ready) &&
      d.delay===INPUT_DELAY && JSON.stringify(d.roster)===JSON.stringify(this.members.map(m=>[m.id,m.name]))) {
      clearTimeout(this.timer)
      this.timer=setTimeout(()=>this.fail('Match confirmation timed out.'),12000)
      this.session=new Lockstep(d,this.mesh,{
        ...this.hooks,
        ready:p=>this.send('confirm',p.id,p.config,p.initial),
        error:reason=>{
          if(this.playing) this.hooks.error(reason)
          else this.fail(reason)
        }
      })
      this.show()
      this.session.hello()
      for(const [id,msg] of this.early) this.session.receive(id,msg,performance.now())
      this.early.clear()
      return
    }
    if(type==='starting' && this.session && d===this.session.params.id) {
      if(this.starting) return
      this.starting=true
      this.countdownTimer=setTimeout(()=>{
        this.canLaunch=true
        this.show()
      },2000)
      this.show()
      return
    }
    if(type==='go' && this.session && d===this.session.params.id) {
      clearTimeout(this.timer)
      this.stopCountdown()
      this.playing=true
      this.ws.onclose=null
      this.ws.close(1000)
      this.hooks.play(this.session)
      this.session.start(performance.now())
      return
    }
    throw Error('Unexpected message')
  }
  fail(reason) {
    if(this.closed || this.playing) return
    this.close()
    this.hooks.error(reason)
  }
  expire() {
    if(this.closed || this.playing) return
    this.close()
    this.hooks.idle()
  }
  close() {
    if(this.closed) return
    this.closed=true
    clearTimeout(this.timer)
    this.stopCountdown()
    this.ws.onclose=null
    if(!this.playing && this.ws.readyState===WebSocket.OPEN) {
      try {this.ws.send(JSON.stringify([VERSION,'leave']))} catch {}
    }
    this.ws.close(1000)
    this.mesh?.close()
  }
}

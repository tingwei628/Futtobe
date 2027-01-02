import { DurableObject } from 'cloudflare:workers'
import { C } from '../public/game/sim.js'
import { VERSION,INPUT_DELAY,CODE,ID,NAME,HASH,MAX_SIGNAL,ROOM_SIZES,ROOM_PING,ROOM_PONG,LONE_WAIT_MS,validSignal,fits,integer } from '../public/net/protocol.js'

const reject=status=>new Response(null,{status,headers:{'Cache-Control':'no-store'}})

export default {
  async fetch(request,env) {
    const url=new URL(request.url), path=url.pathname.split('/')
    const stats=url.pathname==='/api/players'
    let limiter,id,event
    if(stats) {
      if(request.method!=='POST') return reject(405)
      id=request.headers.get('X-Player-ID')
      event=request.headers.get('X-Player-Event')
      if(url.search || !/^[0-9a-f]{32}$/.test(id) || !['online','play'].includes(event)) return reject(400)
      limiter=env.PLAYER_STATS_LIMIT
    } else {
      if(path.length!==4 || path[1]!=='api' || path[2]!=='room' || !CODE.test(path[3]))
        return reject(404)
      if(request.method!=='GET' || request.headers.get('Upgrade')?.toLowerCase()!=='websocket')
        return reject(426)
      if(url.search && url.search!=='?create=1' &&
        !ROOM_SIZES.some(n=>url.search==='?create=1&size='+n)) return reject(400)
      limiter=url.searchParams.has('create')?env.CREATE_ROOM_LIMIT:env.JOIN_ROOM_LIMIT
    }
    if(request.headers.get('Origin')!==url.origin) return reject(403)
    try {
      const key=request.headers.get('CF-Connecting-IP') || 'unknown'
      const {success}=await limiter.limit({key})
      if(!success) return new Response(null,{status:429,headers:{
        'Cache-Control':'no-store','Retry-After':'60'
      }})
      if(stats) {
        const players=env.PLAYER_STATS.getByName('global')
        const counts=await players.record(id,event==='play')
        return Response.json(counts,{headers:{'Cache-Control':'no-store'}})
      }
      return await env.ROOMS.get(env.ROOMS.idFromName(path[3])).fetch(request)
    } catch {return reject(503)}
  }
}

export class PlayerStats extends DurableObject {
  constructor(ctx,env) {
    super(ctx,env)
    this.sql=ctx.storage.sql
    this.sql.exec('CREATE TABLE IF NOT EXISTS online (id TEXT PRIMARY KEY, seen INTEGER NOT NULL)')
    this.sql.exec('CREATE INDEX IF NOT EXISTS last_seen ON online(seen)')
    this.sql.exec('CREATE TABLE IF NOT EXISTS players (number INTEGER PRIMARY KEY, id TEXT UNIQUE NOT NULL)')
  }
  record(id,played) {
    const now=Date.now()
    this.sql.exec('DELETE FROM online WHERE seen <= ?',now-60000)
    this.sql.exec('INSERT INTO online VALUES (?,?) ON CONFLICT(id) DO UPDATE SET seen=excluded.seen',id,now)
    if(played) this.sql.exec('INSERT OR IGNORE INTO players (id) VALUES (?)',id)
    // The player registry is append-only. Its last row number is the lifetime count.
    return this.sql.exec(`SELECT (SELECT count(*) FROM online) AS online,
      coalesce(max(number),0) AS total FROM players`).one()
  }
}

const randomID=()=>crypto.randomUUID().replaceAll('-','').slice(-16)
function send(ws,...args) {
  if(ws.readyState===1) ws.send(JSON.stringify([VERSION,...args]))
}
function drop(ws,reason) {
  send(ws,'error',reason)
  ws.close(1008,'Room closed')
}
const JOIN_TIMEOUT=10000
export class Room extends DurableObject {
  constructor(ctx,env) {
    super(ctx,env)
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(ROOM_PING,ROOM_PONG))
  }
  // Attachments keep lobby deadlines across hibernation.
  sockets(except) {
    return this.ctx.getWebSockets().filter(ws=>ws!==except && ws.readyState===1)
      .map(ws=>({ws,a:ws.deserializeAttachment()}))
      .filter(({a})=>a && !a.sent)
      .sort((p,q)=>p.a.id<q.a.id?-1:1)
  }
  players(except) {
    return this.sockets(except).filter(p=>p.a.name)
  }
  expireRoom(now) {
    const sockets=this.sockets()
    if(!sockets.some(({a})=>a.readyBy && now>=a.readyBy)) return false
    for(const {ws,a} of sockets) {
      a.sent=true
      ws.serializeAttachment(a)
      send(ws,'ready-timeout')
      ws.close(1000,'Ready deadline expired')
    }
    return true
  }
  expireSockets(now) {
    if(this.expireRoom(now)) return true
    for(const {ws,a} of this.sockets()) {
      if(!a.name && now-a.since>=JOIN_TIMEOUT) drop(ws,'Join timed out.')
    }
    return false
  }
  scheduleAlarm(except) {
    let next=Infinity
    for(const {a} of this.sockets(except)) {
      if(!a.name) next=Math.min(next,a.since+JOIN_TIMEOUT)
      if(a.readyBy) next=Math.min(next,a.readyBy)
    }
    return Number.isFinite(next)?this.ctx.storage.setAlarm(next):this.ctx.storage.deleteAlarm()
  }
  alarm() {
    this.expireSockets(Date.now())
    return this.scheduleAlarm()
  }
  async fetch(request) {
    const now=Date.now(), params=new URL(request.url).searchParams, create=params.has('create')
    if(this.expireSockets(now)) await this.scheduleAlarm()
    const open=this.sockets()
    if(create && open.length) return reject(409)
    if(!create && !open.length) return reject(404)
    const capacity=create?Number(params.get('size')??4):open[0].a.capacity
    if(!ROOM_SIZES.includes(capacity) || open.length>=capacity || open.some(p=>p.a.match)) return reject(409)
    const pair=new WebSocketPair(), [client,ws]=Object.values(pair)
    const a={id:randomID(),epoch:open[0]?.a.epoch??randomID(),capacity,since:now,readyBy:0,
      name:null,ready:false,window:now,count:0,total:0}
    this.ctx.acceptWebSocket(ws)
    ws.serializeAttachment(a)
    send(ws,'welcome',a.id)
    await this.scheduleAlarm()
    return new Response(null,{status:101,webSocket:client})
  }
  publish(reset=false,except) {
    const users=this.players(except)
    // A cancelled start needs fresh peer links. Reject signaling from the old links.
    const epoch=reset && users.some(p=>p.a.match)?randomID():null
    if(reset) for(const {ws,a} of users) {
      if(epoch) a.epoch=epoch
      a.ready=false
      a.match=null
      a.confirm=null
      a.matchPlayers=0
      a.countdown=false
      a.launch=false
      a.go=false
      a.live=false
      a.active=false
      a.revision=null
      a.frozen=null
      a.resumeHash=null
      a.finished=false
      ws.serializeAttachment(a)
    }
    // Once a room has only one player, only another player's Ready clears the deadline.
    const waiting=users.find(p=>p.a.readyBy) ?? (users.length===1?users[0]:null)
    let remaining=0
    if(waiting) {
      const now=Date.now(),{ws,a}=waiting
      a.readyBy=users.some(p=>p!==waiting && p.a.ready)?0:(a.readyBy || now+LONE_WAIT_MS)
      ws.serializeAttachment(a)
      if(a.readyBy) remaining=Math.max(0,a.readyBy-now)
    }
    const list=users.map(({a})=>({id:a.id,name:a.name,ready:a.ready}))
    for(const {ws,a} of users) send(ws,'room',list,a.capacity,a.epoch,remaining)
    if(users.length<2 || !users.every(p=>p.a.ready)) return
    const proposal={id:randomID(),delay:INPUT_DELAY,roster:list.map(m=>[m.id,m.name]),
      seed:crypto.getRandomValues(new Uint32Array(1))[0]||1}
    for(const {ws,a} of users) {
      a.match=proposal.id
      a.matchPlayers=users.length
      ws.serializeAttachment(a)
      send(ws,'proposal',proposal)
    }
  }
  freezeRound(users) {
    const revision=randomID(), roster=users.map(p=>p.a.id)
    for(const {ws,a} of users) {
      a.revision=revision
      a.frozen=null
      a.resumeHash=null
      a.finished=false
      ws.serializeAttachment(a)
      send(ws,'freeze',revision,roster)
    }
  }
  finishRound(users) {
    for(const {ws,a} of users) {
      a.sent=true
      ws.serializeAttachment(a)
      send(ws,'finished',a.match)
      ws.close(1000,'Match finished')
    }
    return this.scheduleAlarm()
  }
  async webSocketMessage(ws,raw) {
    try {
      const a=ws.deserializeAttachment(),now=Date.now()
      if(a.sent || ws.readyState!==1) return
      if(!a.name && now-a.since>=JOIN_TIMEOUT) return this.alarm()
      if(now-a.window>=1000) {a.window=now;a.count=0}
      if(++a.count>64 || !fits(raw,MAX_SIGNAL)) return drop(ws,'Signaling limit reached.')
      const msg=JSON.parse(raw)
      if(!Array.isArray(msg) || msg[0]!==VERSION) return drop(ws,'Incompatible client.')
      const [,type,d,arg,initial]=msg
      if(type==='leave' && msg.length===2) {
        const pending=this.leave(ws,a)
        ws.close(1000,'Left room')
        return await pending
      }
      if(++a.total>400) return drop(ws,'Signaling limit reached.')
      if(!a.name) {
        if(this.expireRoom(now)) return await this.scheduleAlarm()
        if(type!=='join' || msg.length!==3 || typeof d!=='string' || !NAME.test(d) ||
          this.sockets().some(p=>p.a.match)) return drop(ws,'Invalid join request.')
        a.name=d
        a.epoch=this.sockets(ws).find(p=>p.a.name)?.a.epoch??a.epoch
        ws.serializeAttachment(a)
        this.publish(true)
        return await this.scheduleAlarm()
      }
      if(type==='signal' && msg.length===5 && typeof d==='string' && ID.test(d) && d!==a.id && validSignal(arg)) {
        if(initial!==a.epoch || a.go) return
        const peer=this.sockets().find(p=>p.a.id===d && p.a.name)
        if(arg.type && arg.type!==(a.id<d?'offer':'answer')) return drop(ws,'Invalid destination.')
        ws.serializeAttachment(a)
        if(peer?.a.epoch===a.epoch) send(peer.ws,'signal',a.id,arg,a.epoch)
        return
      }
      if(type==='ready' && msg.length===3 && typeof d==='boolean') {
        if(this.expireRoom(now)) return await this.scheduleAlarm()
        if(a.match) return
        a.ready=d
        ws.serializeAttachment(a)
        this.publish()
        return await this.scheduleAlarm()
      }
      if(type==='confirm' && msg.length===5 && typeof d==='string' && ID.test(d) &&
        typeof arg==='string' && HASH.test(arg) && typeof initial==='string' && HASH.test(initial)) {
        if(d!==a.match) return
        a.confirm=arg+initial
        ws.serializeAttachment(a)
        const users=this.players()
        if(users.some(p=>p.a.match!==d || (p.a.confirm && p.a.confirm!==a.confirm))) {
          for(const p of users) drop(p.ws,'Inconsistent match parameters.')
          return
        }
        if(users.length!==a.matchPlayers || !users.every(p=>p.a.confirm) || users.some(p=>p.a.countdown)) return
        for(const {ws,a} of users) {
          a.countdown=true
          ws.serializeAttachment(a)
          send(ws,'starting',d)
        }
        return
      }
      if(type==='launch' && msg.length===3 && typeof d==='string' && ID.test(d)) {
        if(d!==a.match || !a.countdown || a.go) return
        a.launch=true
        ws.serializeAttachment(a)
        const users=this.players()
        // A socket can disappear before its close callback updates the roster.
        if(users.length!==a.matchPlayers || !users.every(p=>p.a.match===d && p.a.launch)) return
        for(const {ws,a} of users) {
          a.go=true
          ws.serializeAttachment(a)
          send(ws,'go',d)
        }
        return
      }
      if(type==='abort' && msg.length===3 && typeof d==='string' && ID.test(d)) {
        if(d===a.match) {
          this.publish(true)
          await this.scheduleAlarm()
        }
        return
      }
      if(type==='live' && msg.length===3 && typeof d==='string' && ID.test(d)) {
        if(d!==a.match || !a.go || a.active) return
        a.live=true
        ws.serializeAttachment(a)
        const users=this.players()
        if(users.length!==a.matchPlayers || !users.every(p=>p.a.match===d && p.a.live)) return
        for(const p of users) {
          p.a.active=true
          p.ws.serializeAttachment(p.a)
          send(p.ws,'live',d)
        }
        return
      }
      if(type==='frozen' && msg.length===4 && typeof d==='string' && ID.test(d) && integer(arg,0,C.ticks)) {
        if(!a.active || d!==a.revision || a.frozen!==null) return
        a.frozen=arg
        ws.serializeAttachment(a)
        const users=this.players()
        if(users.length!==a.matchPlayers || !users.every(p=>p.a.revision===d && p.a.frozen!==null)) return
        const tick=Math.min(...users.map(p=>p.a.frozen))
        for(const {ws} of users) send(ws,'rewind',d,tick)
        return
      }
      if(type==='resynced' && msg.length===4 && typeof d==='string' && ID.test(d) &&
        typeof arg==='string' && HASH.test(arg)) {
        if(!a.active || d!==a.revision || a.frozen===null || a.resumeHash) return
        a.resumeHash=arg
        ws.serializeAttachment(a)
        const users=this.players()
        if(users.length!==a.matchPlayers || !users.every(p=>p.a.revision===d && p.a.resumeHash)) return
        if(users.some(p=>p.a.resumeHash!==arg)) {
          this.publish(true)
          return await this.scheduleAlarm()
        }
        for(const {ws,a} of users) {
          a.revision=null
          ws.serializeAttachment(a)
          send(ws,'resume',d)
        }
        return
      }
      if(type==='finished' && msg.length===3 && typeof d==='string' && ID.test(d)) {
        if(d!==a.match || !a.active || a.revision) return
        a.finished=true
        ws.serializeAttachment(a)
        const users=this.players()
        if(users.length===a.matchPlayers && users.every(p=>p.a.finished)) return await this.finishRound(users)
        return
      }
      drop(ws,'Invalid signaling message.')
    } catch {drop(ws,'Malformed message.')}
  }
  leave(ws,a) {
    if(!a || a.sent) return
    if(ws.readyState===1) {
      a.sent=true
      ws.serializeAttachment(a)
    }
    if(a.name) {
      const remaining=this.players(ws)
      if(remaining.length && remaining.every(p=>p.a.finished)) return this.finishRound(remaining)
      if(a.active && remaining.length>=2) {
        for(const {ws,a} of remaining) {
          a.matchPlayers=remaining.length
          ws.serializeAttachment(a)
        }
        this.freezeRound(remaining)
      } else this.publish(true,ws)
    }
    return this.scheduleAlarm(ws)
  }
  webSocketClose(ws) {
    const a=ws.deserializeAttachment()
    try {return this.leave(ws,a)}
    finally {try {ws.close()} catch {}}
  }
  webSocketError(ws) {return this.webSocketClose(ws)}
}

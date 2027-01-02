function playerId() {
  const bytes=crypto.getRandomValues(new Uint8Array(16))
  const id=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')
  // IndexedDB creates the store once, even when two tabs open for the first time together.
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open('futtobe.players',1)
    open.onupgradeneeded=()=>open.result.createObjectStore('identity').add(id,1)
    open.onerror=reject
    open.onsuccess=()=>{
      const db=open.result
      const read=db.transaction('identity').objectStore('identity').get(1)
      read.onsuccess=()=>resolve(read.result)
      read.onerror=reject
      db.close()
    }
  }).catch(()=>id) // When storage is blocked, the ID lasts for this page only.
}

export function trackPlayers(show) {
  const identity=playerId()
  let timer, sending=false, disabled=false, played=false, recorded=false, retryAt=0

  async function report() {
    const register=played && !recorded
    if(disabled || sending || (document.hidden && !register)) return
    clearTimeout(timer)
    const wait=retryAt-Date.now()
    if(wait>0) {
      timer=setTimeout(report,wait)
      return
    }
    sending=true
    try {
      const response=await fetch('/api/players',{
        method:'POST',keepalive:true,signal:AbortSignal.timeout?.(8000),
        headers:{'X-Player-ID':await identity,'X-Player-Event':register?'play':'online'}
      })
      if(response.status===204 || response.status===404) {
        disabled=true
        show(null,null)
        return
      }
      if(response.status===429) retryAt=Date.now()+60000
      if(!response.ok) throw Error()
      const {online,total}=await response.json()
      if(!Number.isSafeInteger(online) || !Number.isSafeInteger(total)) throw Error()
      if(register) recorded=true
      show(online,total)
    } catch {
      show(null,null)
    } finally {
      sending=false
      // A match may have started while the menu's request was in flight.
      if(played && !recorded && !register) report()
      else if(!disabled && !document.hidden) timer=setTimeout(report,20000)
    }
  }

  document.addEventListener('visibilitychange',()=>{
    if(document.hidden) clearTimeout(timer)
    else report()
  })
  window.addEventListener('pageshow',e=>{if(e.persisted) report()})
  report()
  return ()=>{
    played=true
    if(!recorded) report()
  }
}

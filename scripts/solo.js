import { execFile } from 'node:child_process'
import { staticServer } from './static.js'

const host='127.0.0.1', port=4173
const server=staticServer()
function open(url) {
  console.log('Futtobe Single Player  '+url)
  if(process.platform==='win32' && process.argv.includes('--open')) {
    execFile('rundll32.exe',['url.dll,FileProtocolHandler',url],{windowsHide:true},err=>{
      if(err) console.error('Please open the URL above in your browser.')
    })
  }
}
server.on('error',async err=>{
  if(err.code==='EADDRINUSE' && err.port===port) {
    const url='http://'+host+':'+port+'/'
    try {
      const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(1200)})
      if((await response.text()).includes('<title>Futtobe • Sky Arena</title>')) return open(url)
    } catch {}
    server.listen(0,host)
    return
  }
  console.error(err.message)
  process.exitCode=1
})
server.on('listening',()=>{
  open('http://'+host+':'+server.address().port+'/')
  console.log('Keep this window open while playing. Press Ctrl+C to stop.')
})
server.listen(port,host)

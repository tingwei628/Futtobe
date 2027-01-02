import http from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'

const root=new URL('../public/',import.meta.url)
const types={'.js':'text/javascript','.css':'text/css','.woff2':'font/woff2',
  '.svg':'image/svg+xml','.html':'text/html; charset=utf-8','.txt':'text/plain'}
export function staticServer() {
  return http.createServer(async(req,res)=>{
    try {
      if(!/^127\.0\.0\.1:\d+$/.test(req.headers.host)) return res.writeHead(403).end()
      if(req.method==='POST' && req.url==='/api/players') return res.writeHead(204).end()
      if(req.method!=='GET' && req.method!=='HEAD') return res.writeHead(405).end()
      let path=req.url.split('?')[0]
      if(path==='/') path='/index.html'
      if(!/^\/(?:[\w-]+\/)*[\w.-]+$/.test(path) || !types[extname(path)]) throw Error()
      const body=await readFile(new URL('.'+path,root))
      res.setHeader('Content-Type',types[extname(path)])
      res.setHeader('X-Content-Type-Options','nosniff')
      res.setHeader('Cache-Control','no-store')
      res.end(body)
    } catch {res.writeHead(404).end()}
  })
}

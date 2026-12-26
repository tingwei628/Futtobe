import { staticServer } from '../scripts/static.js'

export default async function setup() {
  const server=staticServer(true)
  await new Promise((resolve,reject)=>{
    server.once('error',reject)
    server.listen(Number(process.env.TEST_PORT)||4199,'127.0.0.1',resolve)
  })
  return ()=>server.close()
}

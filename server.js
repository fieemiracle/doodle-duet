// Loopback only. Pages serves the static files and never receives this environment.
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {callKimi} from './server/kimi.js'
import {parseQuestion,parseGuess,parseJudgment} from './src/ai/schema.js'

const types={html:'text/html; charset=utf-8',css:'text/css',js:'text/javascript',svg:'image/svg+xml',woff2:'font/woff2',json:'application/json',bin:'application/octet-stream'}
const parsers={question:parseQuestion,guess:parseGuess,judge:parseJudgment}

export function createGameServer({key=process.env.KIMI_API_KEY,transport}={}){
  let active=false, recent=[]
  return createServer(async (req,res)=>{
    const port=req.socket.localPort
    const host=req.headers.host
    const json=(code,data)=>{
      if(res.destroyed)return
      res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'})
      res.end(JSON.stringify(data))
    }
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('X-Frame-Options','DENY')
    res.setHeader('Referrer-Policy','no-referrer')
    if(host!=='127.0.0.1:'+port && host!=='localhost:'+port)return json(403,{error:'local'})
    let path
    try{path=new URL(req.url,'http://localhost').pathname}
    catch{return json(400,{error:'invalid'})}
    if(path==='/api/status' && req.method==='GET')return json(200,{kimi:Boolean(key)})
    if(path==='/api/ai'){
      if(req.method!=='POST'||req.headers.origin!=='http://'+host||req.headers['content-type']!=='application/json'||req.headers['x-doodle']!=='sketch')return json(403,{error:'origin'})
      if(!key)return json(503,{error:'missing'})
      recent=recent.filter(t=>Date.now()-t<60000)
      if(active||recent.length>=15)return json(429,{error:'busy'})
      active=true
      const controller=new AbortController()
      res.on('close',()=>controller.abort())
      const timeout=setTimeout(()=>controller.abort(),85000)
      try{
        let size=0
        const chunks=[]
        for await(const chunk of req){
          size+=chunk.length
          if(size>620000)return json(413,{error:'size'})
          chunks.push(chunk)
        }
        const input=JSON.parse(Buffer.concat(chunks).toString('utf8'))
        if(typeof input?.kind!=='string'||!Object.hasOwn(parsers,input.kind))return json(400,{error:'invalid'})
        recent.push(Date.now())
        const raw=await callKimi(input,{key,transport,signal:controller.signal})
        let result
        try{result=parsers[input.kind](raw)}catch{return json(502,{error:'format'})}
        return json(200,result)
      }catch(e){
        const error=/^(provider-\d+|length|format)$/.test(e.message)?e.message:
          controller.signal.aborted?'timeout':e instanceof SyntaxError?'invalid':'unavailable'
        return json(502,{error})
      }finally{
        clearTimeout(timeout)
        active=false
      }
    }
    try{
      const file=path==='/'?'/index.html':path
      if(req.method!=='GET'||!/^\/(?:index\.html|(?:assets|src|model)\/[a-z0-9_/-]+\.\w+)$/i.test(file))throw Error()
      const content=await readFile(new URL('.'+file,import.meta.url))
      res.writeHead(200,{'Content-Type':types[file.split('.').pop()]||'application/octet-stream','Cache-Control':'no-store'})
      res.end(content)
    }catch{res.writeHead(404);res.end('Not found')}
  })
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const port=Number(process.env.PORT||5173)
  createGameServer().listen(port,'127.0.0.1',()=>console.log('Doodle Duet http://127.0.0.1:'+port))
}

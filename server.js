// Run a static preview on loopback only, without exposing the Git directory.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
const types = { html: 'text/html; charset=utf-8',css:'text/css',js:'text/javascript',svg:'image/svg+xml',woff2:'font/woff2',json:'application/json',bin:'application/octet-stream' }
const port = Number(process.env.PORT || 5173)
createServer(async (req,res) => {
  try {
    const path = new URL(req.url, 'http://localhost').pathname.replace(/^\/$/,'/index.html')
    if (!/^\/(?:index\.html|(?:assets|src|model)\/[a-z0-9_/-]+\.\w+)$/i.test(path)) throw Error()
    const content = await readFile(new URL('.'+path,import.meta.url))
    res.writeHead(200,{'Content-Type':types[path.split('.').pop()]||'application/octet-stream','Cache-Control':'no-store'})
    res.end(content)
  } catch { res.writeHead(404); res.end('Not found') }
}).listen(port,'127.0.0.1',()=>console.log('Doodle Duet http://127.0.0.1:'+port))

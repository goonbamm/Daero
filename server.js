import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { generate } from './model.js'
import { valid } from './public/schema.js'

const types = {
  js: 'text/javascript',
  css: 'text/css',
  html: 'text/html',
  webp: 'image/webp',
  svg: 'image/svg+xml',
}

export function createApp({ generator = generate, ai = Boolean(process.env.GENAPP_API_KEY) } = {}) {
  return createServer(async (req, res) => {
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'"
    )
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cache-Control', 'no-store')
    const send = (code, text = '') => {
      res.writeHead(code)
      res.end(text)
    }
    const path = req.url.split('?')[0]
    const host = req.headers.host
    const local =
      ai && ['localhost', '127.0.0.1'].some((name) => host === name + ':' + req.socket.localPort)
    if (path === '/config' && req.method === 'GET') {
      res.setHeader('Content-Type', 'application/json')
      return send(200, JSON.stringify({ ai: local }))
    }
    if (path === '/generate' && req.method === 'POST') {
      if (
        !local ||
        req.headers.origin !== 'http://' + host ||
        req.headers['content-type'] !== 'application/json'
      )
        return send(403)
      let data
      try {
        const chunks = []
        let bytes = 0
        for await (const chunk of req) {
          bytes += chunk.length
          if (bytes > 32768) return send(413)
          chunks.push(chunk)
        }
        data = JSON.parse(Buffer.concat(chunks))
        if (
          typeof data.text !== 'string' ||
          !data.text.trim() ||
          data.text.length > 2000 ||
          !valid(data.previous)
        )
          return send(400)
      } catch {
        return send(400)
      }
      const controller = new AbortController()
      res.on('close', () => controller.abort())
      res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8' })
      const specs = []
      try {
        for await (const spec of generator({
          text: data.text,
          previous: data.previous,
          signal: controller.signal,
        })) {
          specs.push(spec)
          if (!valid(specs)) throw new Error()
          res.write(JSON.stringify({ spec }) + '\n')
        }
        if (!specs.length) throw new Error()
        res.end('{"done":true}\n')
      } catch {
        res.end('{"error":true}\n')
      }
      return
    }
    if (req.method !== 'GET' || !/^\/(?:[\w-]+\.(?:css|js|webp|svg|html))?$/.test(path))
      return send(404)
    const file = path === '/' ? '/index.html' : path
    try {
      const body = await readFile(new URL('./public' + file, import.meta.url))
      res.setHeader('Content-Type', types[file.split('.').pop()])
      if (path.endsWith('.webp')) res.setHeader('Cache-Control', 'public,max-age=3600')
      send(200, body)
    } catch {
      send(404)
    }
  })
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 3000)
  const host = process.env.GENAPP_API_KEY ? '127.0.0.1' : process.env.HOST || '127.0.0.1'
  createApp().listen(port, host, () => console.log('Genlet http://' + host + ':' + port))
}

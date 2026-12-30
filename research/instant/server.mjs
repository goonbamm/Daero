import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { generate } from './api.mjs'
const host = '127.0.0.1:8137'
const html = readFileSync('live.html')
createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store')
  if (req.headers.host !== host) return res.writeHead(403).end()
  if (req.url === '/' && req.method === 'GET')
    return res
      .writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'X-Frame-Options': 'DENY' })
      .end(html)
  if (
    req.method !== 'POST' ||
    req.url !== '/generate' ||
    req.headers.origin !== 'http://' + host ||
    req.headers['content-type'] !== 'application/json'
  )
    return res.writeHead(403).end()
  const ctrl = new AbortController()
  res.on('close', () => ctrl.abort())
  const send = (obj) => res.write(JSON.stringify(obj) + '\n')
  try {
    let data = ''
    req.setEncoding('utf8')
    for await (const part of req) {
      data += part
      if (data.length > 5000) return res.writeHead(413).end()
    }
    const { text } = JSON.parse(data)
    res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8' })
    for await (const e of generate(text, {
      signal: AbortSignal.any([ctrl.signal, AbortSignal.timeout(90000)]),
    }))
      send(e)
  } catch {
    if (!ctrl.signal.aborted) send({ error: '생성 실패 · 서버 모델 설정과 요청을 확인하세요.' })
  }
  res.end()
}).listen(8137, '127.0.0.1', () => console.log('http://' + host))

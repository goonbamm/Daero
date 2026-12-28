import { localModel } from './local-model.js'
import { bridgeSpeech, startSpeech } from './voice-bridge.js'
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

function allowedOrigin(req, origin) {
  const host = req.headers.host
  const loopback =
    ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) &&
    ['localhost', '127.0.0.1'].some((name) => host === name + ':' + req.socket.localPort)
  if (loopback) return 'http://' + host
  return origin && origin === 'https://' + host ? origin : null
}
export function createApp({
  generator = generate,
  ai = Boolean(process.env.GENAPP_API_KEY),
  worker,
  origin,
  voice,
} = {}) {
  // A user-confirmed request gets priority over one optional prediction
  // on this computer. The worker already drains cancelled packets.
  let prediction
  const server = createServer(async (req, res) => {
    const expected = allowedOrigin(req, origin)
    const speech = Boolean(voice?.port && expected)
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'" +
        (speech ? "; connect-src 'self' " + expected.replace(/^http/, 'ws') : '')
    )
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cache-Control', 'no-store')
    const send = (code, text = '') => {
      res.writeHead(code)
      res.end(text)
    }
    const path = req.url.split('?')[0]
    const local = Boolean(ai && expected?.startsWith('http://'))
    const localWorker = Boolean(worker && expected)
    if (path === '/config' && req.method === 'GET') {
      res.setHeader('Content-Type', 'application/json')
      const config = localWorker
        ? { ai: true, worker: true, ...(worker.prepare ? { prefill: true } : {}) }
        : { ai: local }
      if (speech)
        config.speech = {
          language: voice.language,
          refine: voice.refine,
          ...(voice.review ? { review: true } : {}),
          ...(voice.tail ? { tail: true } : {}),
          ...(voice.drafts ? { drafts: true } : {}),
          ...(voice.words ? { words: true } : {}),
        }
      return send(200, JSON.stringify(config))
    }
    if ((path === '/generate' || path === '/prepare') && req.method === 'POST') {
      if (
        !(local || localWorker) ||
        (path === '/prepare' && (!localWorker || !worker.prepare)) ||
        req.headers.origin !== expected ||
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
        if (path === '/prepare') {
          if (
            typeof data?.text !== 'string' ||
            !data.text.trim() ||
            data.text.length > 256 ||
            Object.keys(data).length !== 1
          )
            return send(400)
          const ready = await worker.prepare(data.text)
          return send(ready ? 204 : 409)
        }
        if (
          typeof data.text !== 'string' ||
          !data.text.trim() ||
          data.text.length > 2000 ||
          (data.reuse !== undefined && (!localWorker || typeof data.reuse !== 'boolean')) ||
          (data.full !== undefined && (!localWorker || typeof data.full !== 'boolean')) ||
          (data.speculative !== undefined &&
            (!localWorker ||
              !expected.startsWith('http://') ||
              data.speculative !== true ||
              data.full ||
              data.mode !== 'program' ||
              data.text.length > 256 ||
              !Array.isArray(data.previous) ||
              data.previous.length)) ||
          (data.mode !== undefined && !['program', 'catalog'].includes(data.mode)) ||
          !valid(data.previous)
        )
          return send(400)
      } catch {
        return send(400)
      }
      const controller = new AbortController()
      if (data.speculative) {
        if (prediction && !prediction.signal.aborted) return send(409)
        prediction = controller
      } else if (localWorker) {
        prediction?.abort()
        prediction = undefined
      }
      res.on('close', () => {
        controller.abort()
        if (prediction === controller) prediction = undefined
      })
      res.writeHead(200, {
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'X-Accel-Buffering': 'no',
      })
      res.flushHeaders()
      const specs = []
      try {
        const run = localWorker ? worker.generate : generator
        for await (const spec of run({
          mode: localWorker ? 'program' : data.mode,
          text: data.text,
          previous: data.previous,
          ...(localWorker ? { reuse: data.reuse === true } : {}),
          ...(data.full === true ? { full: true } : {}),
          signal: controller.signal,
        })) {
          if (spec?.type === 'program' && specs.length === 1 && specs[0].type === 'program') {
            if (!spec.source?.startsWith(specs[0].source + '\n')) throw new Error()
            specs.length = 0
          }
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
      const folder =
        speech && ['/local.js', '/pcm.js'].includes(file) ? './examples/voice' : './public'
      const body = await readFile(new URL(folder + file, import.meta.url))
      res.setHeader('Content-Type', types[file.split('.').pop()])
      if (path.endsWith('.webp')) res.setHeader('Cache-Control', 'public,max-age=3600')
      send(200, body)
    } catch {
      send(404)
    }
  })
  if (voice) {
    server.on('upgrade', (req, socket, head) =>
      bridgeSpeech(req, socket, head, voice, allowedOrigin(req, origin))
    )
    server.on('close', voice.close)
  }
  return server
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 3000)
  const path = process.env.GENLET_MODEL_PATH
  const origin = process.env.GENLET_ORIGIN
  if (origin && (!origin.startsWith('https://') || new URL(origin).origin !== origin))
    throw new Error('Expected one exact HTTPS origin')
  if (path && process.env.GENAPP_API_KEY) throw new Error('Choose one model provider')
  const worker = path
    ? localModel({
        path,
        python: process.env.GENLET_PYTHON,
        threads: Number(process.env.GENLET_THREADS || 2),
        guided: process.env.GENLET_GUIDED !== '0',
        designer: process.env.GENLET_DESIGNER !== '0',
        formulas: process.env.GENLET_FORMULAS !== '0',
        outlines: ['implicit', 'adaptive', 'focused'].includes(process.env.GENLET_OUTLINE)
          ? process.env.GENLET_OUTLINE
          : process.env.GENLET_OUTLINE === '1',
        brief: process.env.GENLET_BRIEF === '1',
      })
    : undefined
  const zipformer = process.env.GENLET_ZIPFORMER_PATH
  if (zipformer && process.env.GENLET_VOSK_PATH) throw new TypeError('Choose one speech model')
  const voicePath = zipformer || process.env.GENLET_VOSK_PATH
  const host =
    process.env.GENAPP_API_KEY || ((path || voicePath) && !origin)
      ? '127.0.0.1'
      : process.env.HOST || '127.0.0.1'
  const drafts = process.env.GENLET_RECORD_PREVIEW === '1'
  const voice = voicePath
    ? await startSpeech({
        model: voicePath,
        zipformer: Boolean(zipformer),
        refine: process.env.GENLET_REFINE_PATH,
        review: process.env.GENLET_REVIEW_PATH,
        early: drafts || process.env.GENLET_EARLY === '1',
        tail: drafts || process.env.GENLET_TAIL_PREVIEW === '1',
        drafts,
        operators: drafts,
        words: process.env.GENLET_KOREAN_WORDS === '1',
        language: process.env.GENLET_LANGUAGE,
        python: process.env.GENLET_PYTHON,
      })
    : null
  if (voice) process.on('exit', voice.close)
  const server = createApp({ worker, origin, voice })
  if (worker || voice)
    for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => process.exit(0))
  if (worker) {
    server.on('close', worker.close)
    process.on('exit', worker.close)
    worker
      .warm()
      .then(() => console.log('Local model ready'))
      .catch(() =>
        console.error('Local model unavailable. Check the Python environment and GGUF path.')
      )
  }
  server.listen(port, host, () => console.log('Daero http://' + host + ':' + port))
}

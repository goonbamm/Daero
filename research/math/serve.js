// A loopback-only launcher for the same offline artifact. No task labels,
// remote recognition or generated source are accepted by this server.
import { createServer } from 'node:http'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { startSpeech, bridgeSpeech } from '../../voice-bridge.js'

export async function launch(
  directory,
  port = 0,
  numbers = false,
  fields = false,
  drafts = fields
) {
  if (fields && numbers) throw Error('The numeric cue model only applies to the math lab')
  if (!directory || !Number.isInteger(port) || port < 0 || port > 65535)
    throw Error('Expected a model directory and optional port')
  const file = fields ? 'Daero-fields.html' : 'Daero-math.html'
  const offline = await readFile(new URL('../../dist/' + file, import.meta.url), 'utf8')
  const pcm = await readFile(new URL('../../examples/voice/pcm.js', import.meta.url))
  const voice = await startSpeech({
    model: join(directory, 'zip-stream'),
    review: join(directory, 'zip-batch'),
    zipformer: true,
    language: 'ko',
    early: true,
    tail: !numbers,
    drafts,
    quantityHead: numbers ? fileURLToPath(new URL('./ear.npz', import.meta.url)) : undefined,
    python: process.env.PYTHON || 'python3',
  })
  let host, origin, page
  const server = createServer((req, res) => {
    if (req.headers.host !== host || req.method !== 'GET' || !['/', '/pcm.js'].includes(req.url)) {
      res.writeHead(404)
      res.end()
      return
    }
    const worklet = req.url === '/pcm.js'
    res.writeHead(200, {
      'Content-Type': (worklet ? 'text/javascript' : 'text/html') + '; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Permissions-Policy': 'microphone=(self)',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Referrer-Policy': 'no-referrer',
    })
    res.end(worklet ? pcm : page)
  })
  server.on('upgrade', (req, socket, head) => {
    if (req.headers.host !== host) return socket.destroy()
    bridgeSpeech(req, socket, head, voice, origin)
  })
  server.once('close', () => voice.close())
  try {
    server.listen(port, '127.0.0.1')
    await once(server, 'listening')
    host = '127.0.0.1:' + server.address().port
    origin = 'http://' + host
    page = offline
      .replace(
        '<html lang="ko">',
        numbers ? '<html lang="ko" data-loopback data-numbers>' : '<html lang="ko" data-loopback>'
      )
      .replace(
        "script-src 'unsafe-inline';",
        "script-src 'self' 'unsafe-inline'; worker-src 'self'; connect-src ws://" + host + ';'
      )
    return {
      origin,
      close() {
        voice.close()
        server.close()
        server.closeAllConnections()
      },
    }
  } catch (e) {
    voice.close()
    server.close()
    throw e
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  const numbers = args.includes('--numbers')
  const fields = args.includes('--fields')
  const [folder, port, ...extra] = args.filter((s) => s !== '--numbers' && s !== '--fields')
  const directory = folder || process.env.MODELS
  if (!directory || extra.length)
    throw Error('Usage: node research/math/serve.js MODEL_DIRECTORY [PORT] [--numbers | --fields]')
  const server = await launch(directory, Number(port ?? 0), numbers, fields)
  console.log('Daero · ' + server.origin)
  process.once('SIGTERM', server.close)
  process.once('SIGINT', server.close)
}

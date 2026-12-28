// Bridge a single same-origin WebSocket endpoint to a private child. The
// child chooses a loopback port. Neither the path nor the destination comes
// from a client. Cookies, bearer tokens and forwarding headers stay out.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { request } from 'node:http'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

export async function startSpeech({
  model,
  refine,
  review,
  early = false,
  tail = false,
  drafts = false,
  operators = false,
  words = false,
  quantityHead,
  language = 'ko',
  python = 'python3',
  zipformer = false,
}) {
  if (quantityHead && (!review || !zipformer || language !== 'ko' || words || tail || refine))
    throw new TypeError(
      'Quantity recognition needs two Korean Zipformer models and no other reviewer'
    )
  if (early && (!review || !zipformer)) throw new TypeError('Expected both Zipformer models')
  if (operators && !(early && drafts && review && tail && zipformer && language === 'ko'))
    throw new TypeError('Operator review needs Korean drafts and review')
  if (drafts && !tail) throw new TypeError('Early drafts require tail projections')
  if (tail && (!zipformer || language !== 'ko')) throw new TypeError('Expected Korean Zipformer')
  if (words && (!review || !zipformer || language !== 'ko'))
    throw new TypeError('Expected Korean Zipformer and review')
  if (!model || !['ko', 'en'].includes(language))
    throw new TypeError('Expected a speech model and language')
  const script = fileURLToPath(new URL('./examples/voice/server.py', import.meta.url))
  const child = spawn(
    python,
    [
      '-u',
      script,
      '--model',
      model,
      '--port',
      '0',
      '--language',
      language,
      ...(zipformer ? ['--zipformer'] : []),
      ...(refine ? ['--refine', refine] : []),
      ...(review ? ['--review', review] : []),
      ...(early ? ['--early'] : []),
      ...(tail ? ['--tail'] : []),
      ...(drafts ? ['--drafts'] : []),
      ...(operators ? ['--operators'] : []),
      ...(words ? ['--words'] : []),
      ...(quantityHead ? ['--quantities', quantityHead] : []),
    ],
    {
      stdio: ['ignore', 'pipe', 'inherit'],
      env: { ...process.env, GENAPP_API_KEY: '', OPENBLAS_NUM_THREADS: '1', OMP_NUM_THREADS: '2' },
    }
  )
  const output = createInterface({ input: child.stdout })
  const close = () => {
    output.close()
    child.kill()
  }
  const voice = {
    language,
    refine: Boolean(refine),
    review: Boolean(review),
    tail,
    drafts,
    words,
    close,
    port: 0,
  }
  const abort = new AbortController()
  const timeout = setTimeout(() => abort.abort(), 90_000)
  try {
    const first = once(output, 'line', { signal: abort.signal })
    child.on('exit', () => {
      voice.port = 0
      abort.abort()
    })
    child.on('error', () => abort.abort())
    const [url] = await first
    const match = url.match(/^http:\/\/127\.0\.0\.1:(\d{1,5})$/)
    if (!match || !Number(match[1]) || Number(match[1]) > 65535)
      throw new Error('Invalid speech listener')
    voice.port = Number(match[1])
    return voice
  } catch (error) {
    close()
    throw error
  } finally {
    clearTimeout(timeout)
  }
}

export function bridgeSpeech(req, client, head, voice, expected) {
  const key = req.headers['sec-websocket-key']
  if (
    !expected ||
    req.headers.origin !== expected ||
    !voice.port ||
    req.method !== 'GET' ||
    !['/speech', '/speech?continuous=1'].includes(req.url) ||
    req.headers.upgrade?.toLowerCase() !== 'websocket' ||
    req.headers['sec-websocket-version'] !== '13' ||
    !/^[A-Za-z0-9+/]{22}==$/.test(key ?? '') ||
    head.length
  ) {
    client.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
    return
  }
  const host = '127.0.0.1:' + voice.port
  const upstream = request({
    hostname: '127.0.0.1',
    port: voice.port,
    path: req.url,
    agent: false,
    headers: {
      Host: host,
      Origin: 'http://' + host,
      Connection: 'Upgrade',
      Upgrade: 'websocket',
      'Sec-WebSocket-Key': key,
      'Sec-WebSocket-Version': '13',
    },
  })
  let peer
  const stop = () => {
    client.destroy()
    peer?.destroy()
    upstream.destroy()
  }
  client.setTimeout(65_000, stop)
  client.on('error', stop)
  client.on('close', () => {
    peer?.destroy()
    upstream.destroy()
  })
  upstream.setTimeout(10_000, stop)
  upstream.on('error', stop)
  upstream.on('response', (res) => {
    res.resume()
    stop()
  })
  upstream.on('upgrade', (reply, socket, start) => {
    peer = socket
    const accept = reply.headers['sec-websocket-accept']
    if (client.destroyed || reply.statusCode !== 101 || !/^[A-Za-z0-9+/]{27}=$/.test(accept ?? ''))
      return stop()
    socket.setTimeout(65_000, stop)
    socket.on('error', stop)
    socket.on('close', () => client.end())
    client.write(
      'HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Accept: ' +
        accept +
        '\r\n\r\n'
    )
    if (start.length) client.write(start)
    socket.pipe(client)
    client.pipe(socket)
  })
  upstream.end()
}

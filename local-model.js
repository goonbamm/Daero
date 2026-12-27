import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { instructions, programMessages, programStream } from './program-model.js'

const script = fileURLToPath(new URL('./examples/model/worker.py', import.meta.url))

// One resident worker. Only the fixed instructions persist across requests.
// A user can opt in to prefill a single short partial for the next request.
// Abort a stale generation rather than making the next request wait for it.
export function localModel({
  path,
  python = 'python3',
  threads = 2,
  guided = true,
  brief = false,
  onEvent = () => {},
}) {
  if (!path || !Number.isInteger(threads) || threads < 1 || threads > 64)
    throw new TypeError('Check model settings')
  let worker,
    busy = false,
    preparing
  function close() {
    const old = worker
    worker = undefined
    if (old) {
      old.lines.close()
      old.child.kill()
    }
  }
  function start() {
    if (worker) return worker
    const child = spawn(python, ['-u', script, path, String(threads)], {
      stdio: ['pipe', 'pipe', 'inherit'],
      env: {
        ...process.env,
        GENAPP_API_KEY: '',
        OPENBLAS_NUM_THREADS: '1',
        OMP_NUM_THREADS: String(threads),
      },
    })
    const lines = createInterface({ input: child.stdout, crlfDelay: Infinity })
    const iterator = lines[Symbol.asyncIterator]()
    const next = async () => {
      const line = await iterator.next()
      if (line.done) throw new Error('Model worker closed')
      return JSON.parse(line.value)
    }
    function failed() {
      if (worker?.child === child) close()
    }
    child.on('error', failed)
    child.stdin.on('error', failed)
    child.on('exit', failed)
    const ready = next().then((packet) => {
      if (!packet.ready) throw new Error('Model initialization failed')
      onEvent(packet)
      return packet
    })
    // The first request may not have arrived when startup fails.
    ready.catch(failed)
    worker = { child, lines, next, ready }
    child.stdin.write(
      JSON.stringify(guided || brief ? { guided: true, brief } : { system: instructions }) + '\n'
    )
    return worker
  }
  async function prepare(text) {
    if (busy || preparing || !text || text.length > 256) return false
    const handle = start()
    preparing = (async () => {
      try {
        await handle.ready
        handle.preparedUntil = 0
        handle.child.stdin.write(JSON.stringify({ prepare: text }) + '\n')
        const packet = await handle.next()
        if (!packet.prepared) return false
        handle.preparedUntil = performance.now() + 20_000
        return true
      } catch {
        if (handle === worker) close()
        return false
      }
    })()
    try {
      return await preparing
    } finally {
      preparing = undefined
    }
  }
  async function* tokens(text, signal, allowReuse) {
    if (busy) throw new Error('Model is busy')
    signal.throwIfAborted()
    busy = true
    const handle = start()
    let drained = false
    const stop = () => {
      if (handle === worker) close()
    }
    signal.addEventListener('abort', stop, { once: true })
    try {
      await handle.ready
      if (preparing) await preparing
      signal.throwIfAborted()
      const reuse = allowReuse && performance.now() < handle.preparedUntil
      handle.preparedUntil = 0
      handle.child.stdin.write(JSON.stringify({ text, reuse }) + '\n')
      while (true) {
        const packet = await handle.next()
        signal.throwIfAborted()
        if (packet.done || packet.error) {
          drained = true
          if (packet.error) throw new Error('Incomplete response')
          return
        }
        if (typeof packet.token !== 'string') throw new Error('Broken response')
        onEvent(packet)
        yield packet.token
      }
    } finally {
      signal.removeEventListener('abort', stop)
      if (!drained) stop()
      busy = false
    }
  }
  return {
    close,
    prepare,
    warm: () => start().ready,
    generate({ text, previous = [], signal, reuse = false }) {
      const timeout = AbortSignal.timeout(180_000)
      const user = programMessages(text, previous, true)[1].content
      return programStream(
        tokens(
          user,
          signal ? AbortSignal.any([signal, timeout]) : timeout,
          reuse && !previous.length
        ),
        { brief }
      )
    },
  }
}

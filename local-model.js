import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { instructions, programMessages, programStream } from './program-model.js'
import { normalizeWon } from './public/ground.js'
import { equationProgram, wantsEquation } from './equation-model.js'
import { outlineProgram } from './outline-model.js'
import { implicitProgram } from './implicit-model.js'
import { tryInline } from './decode-policy.js'
import { focusOf } from './focus.js'
import { missingCapability } from './public/capabilities.js'

const script = fileURLToPath(new URL('./examples/model/worker.py', import.meta.url))

// One resident worker. Only the fixed instructions persist across requests.
// A user can opt in to prefill a single short partial for the next request.
// Abort a stale generation rather than making the next request wait for it.
export function localModel(
  {
    path,
    python = 'python3',
    threads = 2,
    guided = true,
    designer = true,
    brief = false,
    formulas = true,
    outlines = false,
    onEvent = () => {},
  },
  launch = spawn
) {
  if (!path || !Number.isInteger(threads) || threads < 1 || threads > 64)
    throw new TypeError('Check model settings')
  const focused = outlines === 'focused'
  const adaptive = focused || outlines === 'adaptive'
  if (adaptive) outlines = 'implicit'
  if (![false, true, 'implicit'].includes(outlines)) throw new TypeError('Unknown outline mode')
  const useOutline = (text) => Boolean(outlines && (!adaptive || tryInline(text)))
  const compileLine = outlines === 'implicit' ? implicitProgram : outlineProgram
  if (outlines && (!guided || !designer || brief))
    throw new TypeError('Outlines require the guided designer')
  const math = guided && designer && formulas && !brief && !outlines
  let worker,
    active,
    serial = 0,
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
    const child = launch(python, ['-u', script, path, String(threads)], {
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
      JSON.stringify(
        guided || brief
          ? {
              guided: true,
              brief,
              designer,
              formulas: math,
              ...(outlines ? { outlines } : {}),
              ...(focused ? { focused: true } : {}),
            }
          : { system: instructions }
      ) + '\n'
    )
    return worker
  }
  async function prepare(text) {
    if (active || preparing || !text || text.length > 256 || (outlines && missingCapability(text)))
      return false
    const handle = start()
    preparing = (async () => {
      try {
        await handle.ready
        await handle.idle
        if (handle !== worker) return false
        handle.preparedUntil = 0
        handle.child.stdin.write(
          JSON.stringify({
            prepare: normalizeWon(text),
            formula: math && wantsEquation(text),
            ...(useOutline(normalizeWon(text)) ? { outline: true } : {}),
          }) + '\n'
        )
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
  // Do not discard a minute of prompt evaluation when a speaker changes
  // their mind. Drop all packets through the old terminal marker before
  // the next request. A dead or unresponsive process is still replaced.
  async function discard(handle, pending) {
    const timeout = setTimeout(() => {
      if (handle === worker) close()
    }, 10_000)
    try {
      let packet = await (pending ?? handle.next())
      while (!packet.done && !packet.error) packet = await handle.next()
    } catch {
      if (handle === worker) close()
    } finally {
      clearTimeout(timeout)
    }
  }
  async function* tokens(text, signal, allowReuse, formula = false, outline = false, scope = null) {
    if (active) throw new Error('Model is busy')
    signal.throwIfAborted()
    const handle = start()
    const id = (active = ++serial)
    const cancelled = Promise.withResolvers()
    let sent = false,
      drained = false,
      pending
    const stop = () => {
      if (active !== id) return
      active = undefined
      cancelled.resolve()
      if (sent && !drained && handle === worker) {
        handle.child.stdin.write(JSON.stringify({ cancel: id }) + '\n')
        handle.idle = discard(handle, pending)
      }
    }
    signal.addEventListener('abort', stop, { once: true })
    try {
      await Promise.race([Promise.all([handle.ready, preparing, handle.idle]), cancelled.promise])
      signal.throwIfAborted()
      if (handle !== worker) throw new Error('Model worker closed')
      const reuse = allowReuse && performance.now() < handle.preparedUntil
      handle.preparedUntil = 0
      sent = true
      handle.child.stdin.write(
        JSON.stringify({
          id,
          text,
          reuse,
          formula,
          ...(outline ? { outline } : {}),
          ...(scope ? { scope } : {}),
        }) + '\n'
      )
      while (true) {
        signal.throwIfAborted()
        pending = handle.next()
        const packet = await Promise.race([pending, cancelled.promise])
        signal.throwIfAborted()
        pending = undefined
        if (!packet.error && (packet.scope ?? null) !== scope) {
          close()
          throw new Error('Model grammar mismatch')
        }
        if (packet.done || packet.error) {
          drained = true
          if (packet.error) throw new Error('Incomplete response')
          return
        }
        if (typeof packet.token !== 'string') throw new Error('Broken response')
        onEvent({
          ...packet,
          formula,
          ...(outline ? { outline } : {}),
        })
        yield packet.token
      }
    } finally {
      signal.removeEventListener('abort', stop)
      stop()
    }
  }
  return {
    close,
    prepare,
    warm: () => start().ready,
    async *generate({
      text,
      previous = [],
      signal,
      reuse = false,
      full = false,
      adaptiveControl = false,
    }) {
      const timeout = AbortSignal.timeout(180_000)
      const user = programMessages(previous.length ? text : normalizeWon(text), previous, true)[1]
        .content
      const stop = signal ? AbortSignal.any([signal, timeout]) : timeout
      if (outlines && !previous.length && missingCapability(user))
        throw new Error('Unsupported source')
      if ((useOutline(user) || (math && wantsEquation(user))) && !full && !previous.length) {
        let raw = ''
        try {
          const scope = focused && !adaptiveControl ? focusOf(user) : null
          for await (const part of tokens(user, stop, reuse, !outlines, outlines, scope))
            raw += part
        } catch (error) {
          if (stop.aborted || error.message !== 'Incomplete response') throw error
          raw = ''
        }
        stop.throwIfAborted()
        if (outlines && raw.trim() === 'UNSUPPORTED') throw new Error('Unsupported source')
        const app = outlines
          ? compileLine(user, raw)
          : equationProgram(user, raw, { editable: true })
        if (app) {
          yield app
          return
        }
        // Reject the sketch atomically before showing anything. A longer
        // design may handle a goal that doesn't fit one small expression or query.
        reuse = false
      }
      yield* programStream(
        tokens(user, stop, reuse && !previous.length && (!outlines || adaptive)),
        {
          brief,
          assist: guided && designer && !brief,
        }
      )
    },
  }
}

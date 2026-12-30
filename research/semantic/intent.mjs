// Keep the existing synchronous session API. Only the worker owns the
// subprocess pipes. No private FD access, no service or transcript cache.
import { Worker, workerData, parentPort } from 'node:worker_threads'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
const here = (name) => fileURLToPath(new URL(name, import.meta.url))
const memory = workerData?.semanticPipe
if (memory) {
  const state = new Int32Array(memory, 0, 2)
  const out = new Uint8Array(memory, 8)
  const child = spawn(process.env.PYTHON || 'python3', ['-u', here('infer.py'), workerData.kind], {
    stdio: ['pipe', 'pipe', 'inherit'],
    env: {
      ...process.env,
      OMP_NUM_THREADS: '1',
      MKL_NUM_THREADS: '1',
      OPENBLAS_NUM_THREADS: '1',
      TOKENIZERS_PARALLELISM: 'false',
      PYTHONDONTWRITEBYTECODE: '1',
    },
  })
  function publish(line, error = false) {
    const bytes = Buffer.from(line)
    if (bytes.length > out.length) return publish('Unexpected response length', true)
    out.set(bytes)
    Atomics.store(state, 1, bytes.length)
    Atomics.store(state, 0, error ? -1 : 1)
    Atomics.notify(state, 0)
  }
  const fail = () =>
    publish('Local encoder exited unexpectedly. Check Python, DAERO_E5 and the asset hashes.', true)
  child.on('error', fail)
  child.stdin.on('error', fail)
  child.on('exit', () => {
    fail()
    parentPort.close()
  })
  createInterface({ input: child.stdout }).on('line', (line) => publish(line))
  parentPort.on('message', (line) =>
    line === null ? child.stdin.end() : child.stdin.write(line + '\n')
  )
}
export function classifier(kind) {
  if (!['lexical', 'encoder'].includes(kind)) throw new Error('Unsupported feature set')
  const buf = new SharedArrayBuffer(8192)
  const state = new Int32Array(buf, 0, 2)
  const worker = new Worker(new URL(import.meta.url), {
    workerData: { kind, semanticPipe: buf },
    execArgv: [],
  })
  let closed = false
  function read(timeout) {
    if (Atomics.wait(state, 0, 0, timeout) === 'timed-out') {
      worker.terminate()
      throw new Error('Local encoder timeout')
    }
    const msg = Buffer.from(buf, 8, Atomics.load(state, 1)).toString('utf8')
    if (Atomics.load(state, 0) !== 1) throw new Error(msg)
    return JSON.parse(msg)
  }
  if (!read(60000).ready) throw new Error('Failed to start local encoder')
  const predict = (text, duringInference) => {
    if (closed || typeof text !== 'string' || text.length > 512)
      throw new Error('Invalid classification call')
    if (Atomics.compareExchange(state, 0, 1, 0) !== 1) throw new Error('Local encoder unavailable')
    worker.postMessage(JSON.stringify(text))
    if (duringInference) {
      try {
        duringInference()
      } catch (error) {
        read(10000) // drain this reply before reusing the single-slot mailbox
        throw error
      }
    }
    return read(10000)
  }
  predict.close = () => {
    if (!closed) {
      closed = true
      worker.postMessage(null)
    }
  }
  return predict
}

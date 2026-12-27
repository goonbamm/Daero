// Time the real resolver, worker pipe and VM acceptance. No microphone, UI,
// answer cache or prefilled user tokens. Run one request at a time.
import { readFile } from 'node:fs/promises'
import { basename } from 'node:path'
import assert from 'node:assert/strict'
import { jsonl, hash } from '../generation/score.js'
import { localModel } from '../../local-model.js'
import { plan } from '../../public/index.js'

const [path, ...args] = process.argv.slice(2)
const file = (name) => new URL(name, import.meta.url)
const decoder = (name) => readFile(file('../../examples/model/' + name), 'utf8')
const designer = !args.includes('--compact')
const [prompt, grammar] = await Promise.all([
  decoder(designer ? 'designer.txt' : 'compact.txt'),
  decoder('program.gbnf'),
])
const prompts = args.includes('--open')
  ? await jsonl(file('open.jsonl'))
  : [
      ...(await jsonl(file('../generation/prompts.jsonl'))),
      ...(await jsonl(file('../generation/holdout.jsonl'))),
    ]
const threads = Number(process.env.GENLET_THREADS ?? 2)
const clock = () => Math.round((performance.now() - start) * 1000) / 1000
let start = performance.now(),
  jobs = 0,
  capture
const worker = localModel({
  python: process.env.GENLET_PYTHON,
  threads,
  path,
  designer,
  formulas: false,
  onEvent(packet) {
    if (packet.ready) jobs++
    if (!capture || !packet.token) return
    const now = clock()
    capture.firstMs ??= now
    capture.text += packet.token
    for (const c of packet.token) if (c === '\n') capture.linesMs.push(now)
  },
})
try {
  const ready = await worker.warm()
  const metadata = {
    model: basename(path),
    grammarHash: hash(grammar),
    instructionHash: hash(prompt.trim()),
    threads,
    cached: ready.cached,
    loadMs: clock(),
    setupMs: ready.setupMs,
  }
  console.log(JSON.stringify(metadata))
  for (const { id, request: text } of prompts) {
    start = performance.now()
    const specs = plan(text)
    if (specs) {
      const doneMs = clock()
      console.log(JSON.stringify({ id, route: 'local', doneMs, specs }))
      continue
    }
    capture = {
      id,
      route: 'model',
      status: 'ok',
      firstMs: null,
      linesMs: [],
      text: '',
      validated: [],
      accepted: false,
    }
    try {
      for await (const spec of worker.generate({ text }))
        capture.validated.push([clock(), hash(spec.source)])
      capture.accepted = true
    } catch {
      capture.status = 'interrupted'
    }
    capture.doneMs = clock()
    if (capture.text && !capture.text.endsWith('\n')) capture.linesMs.push(capture.doneMs)
    console.log(JSON.stringify(capture))
    capture = undefined
  }
  if (args.includes('--cancel')) {
    const controller = new AbortController()
    const active = worker.generate({ text: 'I need a snack log', signal: controller.signal })
    const prefix = await active.next()
    assert.equal(prefix.done, false)
    start = performance.now()
    controller.abort()
    await assert.rejects(active.next(), { name: 'AbortError' })
    const result = await Array.fromAsync(
      worker.generate({ text: 'How long until a tank fills with water at a given flow rate?' })
    )
    assert.ok(result.length)
    assert.equal(jobs, 1)
    console.error(
      JSON.stringify({ modelStarts: jobs, afterCancelMs: clock(), source: result.at(-1).source })
    )
  }
} finally {
  worker.close()
}

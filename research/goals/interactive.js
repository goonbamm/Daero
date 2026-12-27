// End-to-end trials on the same twenty free-form requests as v0.3.
// An optional replay mode tests the browser driver with saved model text.
// Never publish or pool replay latencies as live model measurements.
import { chromium } from 'playwright'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { basename } from 'node:path'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { createApp } from '../../server.js'
import { plan } from '../../public/index.js'
import { localModel } from '../../local-model.js'
import { programStream } from '../../program-model.js'
import { jsonl, hash } from '../generation/score.js'
import { checkOpen } from './open.js'
import { passes } from '../generation/probe.js'

const here = (p) => new URL(p, import.meta.url)
const [path, ...args] = process.argv.slice(2)
const offline = path === '--offline'
const replay = args.includes('--replay')
const fresh = args.includes('--fresh')
const everyday = args.includes('--everyday')
if (everyday && fresh) throw Error('Select a single set of prompts')
const direct = args.includes('--full')
if (direct && (replay || offline)) throw new Error('--full needs a live model')
const open = args.includes('--open') || fresh || everyday
const samples = open
  ? await jsonl(here(everyday ? 'everyday.jsonl' : fresh ? 'fresh.jsonl' : 'open.jsonl'))
  : [
      ...(await jsonl(here('../generation/prompts.jsonl'))),
      ...(await jsonl(here('../generation/holdout.jsonl'))),
    ]
const script = (
  await build({
    entryPoints: ['research/goals/drive.js'],
    bundle: true,
    write: false,
    platform: 'browser',
  })
).outputFiles[0].text
const threads = Number(process.env.GENLET_THREADS ?? 2)
let start = performance.now(),
  row,
  server,
  browser
const clock = () => Math.round((performance.now() - start) * 10) / 10
const previous = replay ? new Map((await jsonl(path)).slice(1).map((r) => [r.id, r])) : null
const engine = offline
  ? { warm: async () => ({}), close() {} }
  : replay
    ? {
        warm: async () => ({}),
        close() {},
        generate() {
          row.text = previous.get(row.id).text
          return programStream([row.text])
        },
      }
    : localModel({
        path,
        python: process.env.GENLET_PYTHON,
        threads,
        onEvent(packet) {
          if (packet.token) {
            row.firstToken ??= clock()
            if (packet.formula) row.formula = (row.formula ?? '') + packet.token
            else row.text += packet.token
          }
        },
      })
const worker = {
  async *generate(args) {
    assert.equal(args.previous.length, 0)
    assert.equal(args.text, samples.find((s) => s.id === row.id).request)
    assert.equal(!!args.full, direct)
    row.route = 'model'
    row.text = ''
    row.prefixes = []
    start = performance.now()
    for await (const spec of engine.generate(args)) {
      row.prefixes.push([clock(), hash(spec.source)])
      row.source = spec.source
      yield spec
    }
    row.workerDone = clock()
  },
}
try {
  const ready = await engine.warm()
  const loadMs = clock()
  server = createApp({ worker: offline ? undefined : worker, ai: false }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  const url = 'http://127.0.0.1:' + server.address().port
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
  const fingerprint = async (p) => hash(await readFile(here(p)))
  const metadata = {
    direct,
    editable: true,
    replay,
    open,
    fresh,
    ...(everyday ? { everyday } : {}),
    measures: await fingerprint('../../public/measure-weights.js'),
    browser: browser.version(),
    offline,
    effects: await fingerprint('../../public/effect-weights.js'),
    ...(offline ? {} : { threads, model: basename(path), ...ready, loadMs }),
    classifier: await fingerprint('../../public/goal-weights.js'),
    prompt: await fingerprint('../../examples/model/designer.txt'),
    calculation: await fingerprint('../../examples/model/expression.txt'),
    grammar: await fingerprint('../../examples/model/program.gbnf'),
  }
  console.log(JSON.stringify(metadata))
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript({ content: script })
  for (const sample of samples) {
    // A fresh document prevents in-tab result reuse between trials.
    await page.goto(url)
    await page.waitForSelector(offline ? '#surface .program' : '#worker-note')
    await page.click('#other')
    await page.click('#examples .tracker')
    row = { id: sample.id, route: 'local' }
    row.ui = await page.evaluate(
      ([goal, direct]) => window.exercise(goal, direct),
      [sample, direct]
    )
    if (direct) assert.equal(row.route, 'model')
    assert.deepEqual(errors, [])
    assert.ok(row.ui.done != null)
    assert.equal(row.ui.generated, row.route === 'model')
    if (!row.ui.generated) row.source = plan(sample.request)?.[0]?.source
    else if (!row.workerDone) row.source = null
    row.vm = open ? checkOpen(sample, row.source) : passes(row.id, row.source)
    console.log(JSON.stringify(row))
  }
} finally {
  await browser?.close()
  server?.close()
  server?.closeAllConnections()
  engine.close()
}

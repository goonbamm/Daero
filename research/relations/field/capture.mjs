// One cold submission per item and build. No answer data or grading logic.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { sha, withBrowser } from '../ui/browser.mjs'
import { measure } from '../ui/measure.mjs'

const labels = ['release', 'guarded', 'lab']
const scripts = ['browser.mjs', 'measure.mjs', '../field/capture.mjs']
const settings = { mode: 'submit', width: 390, height: 844 }
const orders = ['012', '120', '201', '021', '210', '102'].map((s) => [...s].map((i) => labels[i]))
const digest = (value) => (value == null ? null : sha(value))
const stringify = (value) => JSON.stringify(value) + '\n'

export function prepare(files, raw) {
  const requests = JSON.parse(raw)
  assert(Array.isArray(requests) && requests.length)
  const byId = new Map()
  for (const item of requests) {
    assert.deepEqual(Object.keys(item).sort(), ['id', 'text'])
    const { id, text } = item
    assert(typeof id === 'string' && id.trim() && id.isWellFormed() && !byId.has(id))
    assert(
      typeof text === 'string' &&
        text.trim() &&
        text.isWellFormed() &&
        text.length <= 2000 &&
        !text.includes('\r')
    )
    byId.set(id, text)
  }
  const shuffled = [...byId.keys()]
    .map((id) => [sha(id), id])
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  const order = shuffled.map(([, id], i) => ({ id, arms: orders[i % orders.length] }))
  const manifest = {
    protocol: 'daero-field-1',
    ...settings,
    count: order.length,
    attempts: order.length * labels.length,
    inputHash: sha(raw),
    scripts: Object.fromEntries(
      scripts.map((s) => [s, sha(readFileSync(new URL('../ui/' + s, import.meta.url)))])
    ),
    html: Object.fromEntries(labels.map((arm, i) => [arm, sha(readFileSync(files[i]))])),
  }
  const plan = JSON.stringify({ ...manifest, order }, null, 2) + '\n'
  const trials = order.flatMap(({ id, arms }, i) =>
    arms.map((arm, j) => ({
      index: i + 1,
      position: j + 1,
      sequence: i * labels.length + j + 1,
      id,
      text: byId.get(id),
      arm,
      htmlHash: manifest.html[arm],
      ...settings,
    }))
  )
  return { plan, manifest: { ...manifest, orderHash: sha(plan) }, trials }
}

export function checkSeal(batch, saved, seal) {
  assert.equal(sha(saved), seal, 'Order differs from the prior SHA-256 seal')
  assert.equal(batch.manifest.orderHash, seal, 'Inputs, scripts, HTML or order changed')
}

function checkObservation(r) {
  assert.equal(r.submitCount, 1)
  assert.deepEqual(r.requests, [['GET', 'document', 'http:']])
  assert.equal(r.statusCode, 200)
  assert.equal(r.query, r.text)
  assert(r.viewportWidth === r.width && r.viewportHeight === r.height)
  assert(Number.isFinite(r.ms) && r.ms >= r.first && r.first >= r.sync && r.sync >= 0)
  assert(
    typeof r.request === 'string' && typeof r.route === 'string' && typeof r.shownRoute === 'string'
  )
  assert(Array.isArray(r.fields) && (r.control === null || r.control?.kind))
  for (const key of ['source', 'tools', 'outline'])
    assert(r[key] === null || typeof r[key] === 'string')
  if (r.declined) assert(!r.source && !r.tools && !r.control && !r.route)
  else {
    assert.equal(r.response, 'committed')
    assert.equal(r.request.trim(), r.text.trim())
    assert(r.source || r.tools)
  }
}

function hashes(row) {
  return Object.fromEntries(
    ['source', 'tools', 'outline', 'request', 'route'].map((k) => [k + 'Hash', digest(row[k])])
  )
}

export function verify(batch, raw, traceHash) {
  assert.equal(sha(raw), traceHash, 'Trace differs from its receipt')
  const lines = raw.toString().split('\n')
  assert.equal(lines.pop(), '', 'Truncated trace')
  const [meta, ...rows] = lines.map(JSON.parse)
  assert.equal(meta.kind, 'metadata')
  for (const [k, v] of Object.entries(batch.manifest)) assert.deepEqual(meta[k], v, k)
  assert.equal(rows.length, batch.trials.length, 'Incomplete trace')
  let failures = 0
  for (const [i, { rowHash, ...row }] of rows.entries()) {
    assert.equal(rowHash, sha(JSON.stringify(row)), 'Row digest mismatch')
    for (const [k, v] of Object.entries({ ...batch.trials[i], ...hashes(row) }))
      assert.equal(row[k], v, k + ' at trial ' + (i + 1))
    assert(Array.isArray(row.errors))
    assert.equal(row.failed, row.errors.length > 0)
    if (row.failed) failures++
    else checkObservation(row)
  }
  return { traceHash, attempts: rows.length, failures }
}

// Keep exception paths and browser stack traces out of the portable log.
function errorCode(error) {
  const s = String(error)
  const code = s.match(
    /Visit timeout|Page crashed|Viewport mismatch|Final input differs from prompt|Blocked \w+|Invalid observation/
  )?.[0]
  return (code ?? 'Browser error') + ' ' + sha(s)
}

async function observe(expected, visit) {
  const row = {
    ...expected,
    failed: false,
    errors: [],
    submitCount: null,
    response: 'error',
    declined: true,
    ms: null,
    request: null,
    route: null,
    shownRoute: null,
    fields: [],
    control: null,
    source: null,
    tools: null,
    outline: null,
  }
  try {
    await visit(row, async (page) => {
      const count = await page.evaluateHandle(() => {
        let n = 0
        document.querySelector('#text').form.addEventListener('submit', () => n++, true)
        return () => n
      })
      await measure(page, row)
      row.submitCount = await count.evaluate((read) => read())
    })
  } catch (e) {
    row.errors.push(String(e))
  }
  if (!row.errors.length) {
    try {
      checkObservation(row)
    } catch {
      row.errors.push('Invalid observation')
    }
  }
  delete row.inspectionError
  row.errors = row.errors.map(errorCode)
  row.failed = row.errors.length > 0
  Object.assign(row, hashes(row))
  return { ...row, rowHash: sha(JSON.stringify(row)) }
}

async function capture(files, batch, trace) {
  const marker = join(dirname(trace), '.capture-' + batch.manifest.orderHash + '.used')
  assert(!existsSync(trace) && !existsSync(marker), 'Trace or local use marker already exists')
  const receipt = createHash('sha256')
  await withBrowser(
    files,
    scripts.slice(1),
    async (runtime, visit) => {
      assert.deepEqual(runtime.scripts, batch.manifest.scripts)
      for (const label of labels) assert.equal(runtime[label].sha256, batch.manifest.html[label])
      const { browser, playwright, node, cpu, started, cssEqual } = runtime
      const meta = stringify({
        kind: 'metadata',
        ...batch.manifest,
        browser,
        playwright,
        node,
        cpu,
        started,
        cssEqual,
      })
      writeFileSync(marker, batch.manifest.orderHash + '\n', { flag: 'wx' })
      writeFileSync(trace, meta, { flag: 'wx', mode: 0o600 })
      receipt.update(meta)
      for (const expected of batch.trials) {
        const line = stringify(await observe(expected, visit))
        appendFileSync(trace, line)
        receipt.update(line)
      }
    },
    labels
  )
  const result = verify(batch, readFileSync(trace), receipt.digest('hex'))
  console.error(result.attempts, 'trials including', result.failures, 'errors')
  console.log(result.traceHash)
}

if (import.meta.main) {
  const [mode, ...args] = process.argv.slice(2)
  assert.equal(args.length, { '--plan': 5, '--run': 7, '--verify': 8 }[mode], 'See CAPTURE.md')
  const files = args.slice(0, 3)
  const [input, order, seal, trace, receipt] = args.slice(3)
  const batch = prepare(files, readFileSync(input))
  if (mode === '--plan') {
    writeFileSync(order, batch.plan, { flag: 'wx', mode: 0o600 })
    console.log(batch.manifest.orderHash)
  } else {
    checkSeal(batch, readFileSync(order), seal)
    if (mode === '--run') await capture(files, batch, trace)
    else console.log(JSON.stringify(verify(batch, readFileSync(trace), receipt)))
  }
}

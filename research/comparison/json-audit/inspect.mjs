// Post hoc replay of the two JSON arms in a single, frozen archive.
// Only the existing source string reaches the host. No model or timing path.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { admit } from '../score.js'
import { judge, reversed } from '../six/judge.mjs'

const file = (name) => new URL(name, import.meta.url)
const read = (name) => readFileSync(file(name), 'utf8')
const data = (name) => JSON.parse(read(name))
const digest = (text) => createHash('sha256').update(text).digest('hex')
const source = '04df73e8709766e912a64fc2b0cc743189d3ce2e1ec905dcc68be07e125406b5'
const base = '../../results/comparison/six/'
const arms = ['jsonRender', 'a2ui']
const numeric = (v) => Number.isFinite(v) || (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v))
const plain = (v) => !!v && typeof v === 'object' && !Array.isArray(v)
const id = (s) => typeof s === 'string' && /^\w+$/.test(s) && !(s in Object.prototype)

function name(path) {
  assert(typeof path === 'string' && path.startsWith('/') && id(path.slice(1)))
  return path.slice(1)
}

// Admit only the passive numeric shapes actually found in the archive. Unknown
// 'avg' is still unregistered. The native renderer decides what happens.
function arithmetic(x, surface, used, depth = 0) {
  assert(depth < 14)
  if (numeric(x)) return
  assert(plain(x))
  const keys = surface ? ['x', 'y', 'z'] : ['a', 'b', 'c', 'd']
  for (const [k, v] of Object.entries(x)) {
    if (k === (surface ? '@path' : '$state')) used.add(name(v))
    else if (k === (surface ? '@call' : '$computed')) {
      assert(['add', 'sub', 'mul', 'div', 'avg'].includes(v))
    } else if (k === 'args') {
      assert(plain(v) && Object.keys(v).every((t) => keys.includes(t) || t === 'unit'))
      arithmetic(v, surface, used, depth + 1)
    } else if (keys.includes(k)) arithmetic(v, surface, used, depth + 1)
    else if (k === 'unit') assert(['분', '시간'].includes(v))
    else if (k === 'post') assert.equal(v, 'add')
    else {
      assert(['$constant', '$add', '@value'].includes(k) && numeric(v))
    }
  }
}

export function diagnostic(arm, raw) {
  assert(arms.includes(arm) && typeof raw === 'string' && raw.length <= 4096)
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch (e) {
    assert(e instanceof SyntaxError)
    return 'invalid-json'
  }
  const surface = arm === 'a2ui'
  const state = surface ? parsed.createSurface.dataModel : parsed.state
  const elements = surface ? parsed.createSurface.components : Object.values(parsed.elements)
  const kind = (e) => (surface ? e.component : e.type)
  const inputs = elements.filter((e) => kind(e) === (surface ? 'TextField' : 'Field'))
  const results = elements.filter((e) =>
    surface ? kind(e) === 'Text' && typeof e.text !== 'string' : kind(e) === 'Result'
  )
  assert.equal(inputs.length, 2)
  assert.equal(results.length, 1)
  assert(plain(state) && Object.keys(state).length <= 3)
  for (const [k, v] of Object.entries(state)) assert(id(k) && numeric(v))
  const fields = new Set(
    inputs.map((e) => name(surface ? e.value['@path'] : e.props.value.$bindState))
  )
  assert.equal(fields.size, 2)
  assert([...fields].every((k) => Object.hasOwn(state, k)))
  const used = new Set(fields)
  const result = surface ? results[0] : results[0].props
  const prop = surface ? 'text' : 'value'
  arithmetic(result[prop], surface, used)
  if (surface && Object.hasOwn(result, 'value')) arithmetic(result.value, surface, used)
  // From here on only this local checker sees the parsed copy.
  const extras = Object.keys(state).filter((k) => !used.has(k))
  for (const k of extras) delete state[k]
  if (extras.length) {
    try {
      admit(arm, JSON.stringify(parsed))
      return 'unused-state'
    } catch {
      // Continue checking the rest of the shape.
    }
  }
  let problem = 'expression'
  if (surface) {
    delete result.value
    const { catalogId } = parsed.createSurface
    if (catalogId !== 'https://example.org/math.json') {
      assert(
        ['https://example.org/budget.json', 'https://example.org/power.json'].includes(catalogId)
      )
      problem = 'catalog'
      parsed.createSurface.catalogId = 'https://example.org/math.json'
    }
  }
  result[prop] = surface ? '1' : 1
  admit(arm, JSON.stringify(parsed))
  return problem
}

export function load() {
  const raw = read(base + 'qwen.jsonl')
  assert.equal(digest(raw), source)
  const lines = raw
    .trim()
    .split('\n')
    .map((s) => JSON.parse(s))
  assert.equal(lines[0].lock, digest(read('../six/lock.json')))
  const files = data('../six/lock.json').files
  for (const name of ['score.js', 'six/judge.mjs', 'six/goals.json', 'pilot7.json']) {
    assert.equal(digest(read('../' + name)), files['research/comparison/' + name])
  }
  const goals = new Map(data('../six/goals.json').map((g) => [g.id, g]))
  const tasks = []
  for (const [i, row] of lines.entries()) {
    const { arm, raw, id, sha256, score } = row
    if (row.event !== 'trial' || !arms.includes(arm)) continue
    assert.equal(digest(raw), sha256)
    assert.equal(row.finish, 'stop')
    assert(row.doneMs > 30000)
    const goal = goals.get(id)
    assert(goal)
    let kind = 'control'
    if (score.reason === 'gate') {
      assert.throws(() => admit(arm, raw))
      assert.equal(row.actionMs, null)
      kind = diagnostic(arm, raw)
    } else {
      admit(arm, raw)
      assert.deepEqual(judge(goal, row.row), score)
    }
    tasks.push({ line: i + 1, row, goal, kind })
  }
  for (const arm of arms) {
    assert.deepEqual(
      tasks.filter((t) => t.row.arm === arm).map((t) => t.goal.id),
      [...goals.keys()]
    )
  }
  assert.equal(tasks.filter((t) => t.kind === 'control').length, 75)
  assert.equal(tasks.length, 96)
  return {
    tasks,
    environment: lines[0].renderer.environment,
    vectors: data('../pilot7.json').vectors,
  }
}

function report(meta, additions) {
  const { tasks, environment } = meta
  const counts = {}
  for (const arm of arms) {
    const chosen = tasks.filter((t) => t.row.arm === arm)
    const passes = chosen.filter((t) => t.row.score.passed).length
    counts[arm] = {
      original: passes,
      controls: chosen.filter((t) => t.kind === 'control').length,
      unusedStateOnly: passes,
      expanded: passes,
      extraPasses: [],
    }
  }
  const rejected = tasks.filter((t) => t.kind !== 'control')
  assert.equal(rejected.length, additions.length)
  const checks = rejected.map(({ line, kind, row, goal }, i) => {
    const { id, arm, sha256, doneMs } = row
    const entry = additions[i]
    const count = counts[arm]
    assert.deepEqual([entry.id, entry.arm], [id, arm])
    const info = { id, arm, line, sha256, doneMs, kind }
    if (kind === 'invalid-json') {
      assert.equal(entry.observation, undefined)
      assert.equal(entry.errors, undefined)
      return { ...info, score: null }
    }
    const { observation, errors } = entry
    assert(plain(observation))
    assert(Number.isInteger(errors) && errors >= 0)
    const score = judge(goal, observation)
    if (score.passed) {
      assert.equal(errors, 0)
      count.extraPasses.push(id)
      count.expanded++
      if (kind === 'unused-state') count.unusedStateOnly++
    }
    return { ...info, observation, errors, score }
  })
  return {
    source,
    bundle: environment.bundle,
    originalEditTimesForRejections: false,
    counts,
    checks,
  }
}

async function observe({ tasks, environment, vectors }) {
  const { build } = await import('esbuild')
  const { chromium } = await import('playwright')
  const code = (
    await build({
      entryPoints: [fileURLToPath(file('../six/probe.js'))],
      bundle: true,
      write: false,
      minify: true,
      format: 'iife',
      globalName: 'bench',
      define: { 'process.env.NODE_ENV': '"production"' },
    })
  ).outputFiles[0].text
  assert.equal(digest(code), environment.bundle)
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
  const extra = []
  try {
    const context = await browser.newContext({
      offline: true,
      locale: 'ko-KR',
      viewport: { width: 1024, height: 768 },
      serviceWorkers: 'block',
    })
    let requests = 0
    await context.route('**/*', (r) => {
      requests++
      return r.abort()
    })
    for (const { row, goal, kind } of tasks) {
      const { arm, id, raw } = row
      if (kind === 'invalid-json') {
        extra.push({ id, arm })
        continue
      }
      const page = await context.newPage()
      let errors = 0
      try {
        page.on('pageerror', () => {
          errors++
        })
        page.on('console', (m) => {
          if (m.type() === 'error') errors++
        })
        await page.exposeFunction('reportFirst', () => true)
        await page.setContent('<!doctype html><html lang="ko"><body><main></main></body></html>')
        await page.addStyleTag({ content: read('../../../public/widgets.css') })
        await page.addScriptTag({ content: code })
        await page.evaluate(() => document.fonts.ready.then(() => true))
        const { index, value } = goal.firstEdit
        const readDom = (reverse = false) =>
          page.evaluate((args) => window.bench.probe(args), {
            arm,
            source: raw,
            vectors,
            edit: { index, value },
            reverse,
          })
        const observation = await readDom()
        if (!observation.error && reversed(goal, observation.labels))
          observation.swapped = await readDom(true)
        assert.equal(requests, 0)
        if (kind === 'control') {
          assert.deepEqual(observation, row.row, id)
          assert.equal(errors, 0)
        } else extra.push({ id, arm, observation, errors })
      } finally {
        await page.close()
      }
    }
  } finally {
    await browser.close()
  }
  return extra
}

if (fileURLToPath(import.meta.url) === process.argv[1]) {
  const flags = process.argv.slice(2)
  const meta = load()
  if (flags.length === 1 && flags[0] === '--browser') {
    console.log(JSON.stringify(report(meta, await observe(meta)), null, 2))
  } else {
    assert.deepEqual(flags, ['--check'])
    const saved = data('observations.json')
    assert.deepEqual(report(meta, saved.checks), saved)
    console.log('Verified the two JSON integrations, 75 controls and 21 original exclusions.')
  }
}

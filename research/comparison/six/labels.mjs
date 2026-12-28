// Post hoc diagnostic only. Reuse the two locked admission functions on
// a copy with literal captions masked. The browser receives the original bytes.
// No time from this replay is used in either benchmark.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { mountable } from '../score.js'
import { judge as twoJudge, reversed } from './judge.mjs'
import { judge as threeJudge, spec } from '../transfer/score.mjs'

const file = (path) => new URL(path, import.meta.url)
const data = (path) => JSON.parse(readFileSync(file(path)))
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
const requireOriginal = (raw, three) => (three ? spec : mountable)('openui', raw)

export function quoted(raw, three = false) {
  if (typeof raw !== 'string' || raw.length > 4096) return null
  // Only literal, single-line, unescaped labels in the first argument.
  // Keep every other character subject to the original calculator gate.
  const labels = []
  const masked = raw.replace(
    /\b(Field|Result)\s*\(\s*"([\p{L}\p{N} .,$()/%?_\-·°㎡㎥℃㎏㎞㎝㎜]{1,160})"(?=\s*,)/gu,
    (value, op) => {
      labels.push(op)
      return value.slice(0, value.indexOf('"')) + '"caption"'
    }
  )
  if (
    labels.join() !== (three ? 'Field,Field,Field,Result' : 'Field,Field,Result') ||
    (raw.match(/"/g) ?? []).length !== labels.length * 2
  )
    return null
  try {
    requireOriginal(masked, three)
    return { arm: 'openui', source: raw }
  } catch {
    return null
  }
}

function mode(arg) {
  assert(['two', 'three'].includes(arg))
  const three = arg === 'three'
  const parent = three ? '../transfer/' : './'
  const dir = '../../results/comparison/' + (three ? 'transfer' : 'six')
  const text = readFileSync(file(dir + (three ? '/three.jsonl' : '/qwen.jsonl')), 'utf8')
  const logs = text
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
  assert(logs.at(-1).complete)
  const goals = data(parent + 'goals.json')
  const format = data(three ? '../transfer/formats.json' : '../pilot7.json')
  const rows = logs.filter((r) => r.event === 'trial')
  const trials = rows.filter((r) => r.arm === 'openui')
  assert.deepEqual(
    trials.map((r) => r.id),
    goals.map((g) => g.id)
  )
  assert.equal(trials.length, three ? 24 : 48)
  const eligible = []
  for (const r of trials) {
    assert.equal(digest(r.raw), r.sha256)
    if (r.finish !== 'stop') continue
    let original
    try {
      original = requireOriginal(r.raw, three)
    } catch {
      original = null
    }
    assert.equal(!original, r.score.reason === 'gate')
    if (!original && quoted(r.raw, three)) eligible.push(r)
  }
  return {
    dir,
    three,
    goals,
    format,
    rows,
    trials,
    eligible,
    source: digest(text),
    environment: logs[0].renderer.environment,
  }
}

function evaluate(meta, observations) {
  const { three, goals, rows, trials, eligible, source, environment } = meta
  const judge = three ? threeJudge : twoJudge
  assert.deepEqual(
    observations.map((r) => r.id),
    eligible.map((r) => r.id)
  )
  const bounds = {}
  for (const arm of new Set(rows.map((r) => r.arm))) {
    const chosen = rows.filter((r) => r.arm === arm)
    assert.equal(chosen.length, goals.length)
    const gates = chosen.filter((r) => r.score.reason === 'gate')
    const passes = chosen.filter((r) => r.score.passed)
    const completed = chosen.filter((r) => r.finish === 'stop')
    const by30 = passes.filter((r) => r.actionMs <= 30000).length
    const before = gates.filter((r) => r.doneMs <= 30000).length
    bounds[arm] = {
      minDoneMs: Math.min(...completed.map((r) => r.doneMs)),
      generationBy30: completed.filter((r) => r.doneMs <= 30000).length,
      passedBy30: by30,
      final: passes.length,
      gates: gates.length,
      gatesGeneratedBy30: before,
      ceilingBy30IfOnlyGateChanges: by30 + before,
      ceilingFinalIfOnlyGateChanges: passes.length + gates.length,
    }
  }
  const diagnostics = observations.map(({ id, row }, i) => {
    const g = goals.find((g) => g.id === id)
    const { sha256, doneMs } = eligible[i]
    return { id, sha256, doneMs, row, score: judge(g, row) }
  })
  const additional = diagnostics.filter((r) => r.score.passed)
  return {
    source,
    bundle: environment.bundle,
    bounds,
    openui: {
      total: trials.length,
      newlyAdmitted: diagnostics.length,
      additionalPasses: additional.map((r) => r.id),
      finalWithQuotedLabels: bounds.openui.final + additional.length,
      timedPassesMeasuredForNewAdmissions: false,
      observations: diagnostics,
    },
  }
}

async function observe({ three, goals, format, trials, eligible, environment }) {
  const { build } = await import('esbuild')
  const { chromium } = await import('playwright')
  const code = (
    await build({
      entryPoints: [fileURLToPath(file(three ? '../transfer/dom.js' : 'probe.js'))],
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
  const observations = []
  try {
    const page = await browser.newPage({
      offline: true,
      locale: 'ko-KR',
      viewport: { width: 1024, height: 768 },
    })
    const issues = []
    page.on('request', (r) => {
      if (/^https?:/.test(r.url())) issues.push('network')
    })
    page.on('pageerror', (e) => issues.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') issues.push(m.text())
    })
    await page.exposeFunction('reportFirst', () => true)
    await page.setContent('<!doctype html><html lang="ko"><body><main></main></body></html>')
    await page.addStyleTag({ content: readFileSync(file('../../../public/widgets.css'), 'utf8') })
    await page.addScriptTag({ content: code })
    await page.evaluate(() => document.fonts.ready.then(() => true))
    // Every originally admitted item serves as a control for this separate driver.
    for (const [i, r] of trials.entries()) {
      if (r.finish !== 'stop') continue
      const extra = eligible.includes(r)
      if (!extra && r.score.reason === 'gate') continue
      const g = goals[i]
      const p = extra ? quoted(r.raw, three) : requireOriginal(r.raw, three)
      assert.equal(p.source, r.raw)
      const { index, value } = g.firstEdit
      const read = async (reverse = false) =>
        page.evaluate(
          ({ three, args }) => (three ? window.bench.run(args) : window.bench.probe(args)),
          {
            three,
            args: {
              ...p,
              vectors: format.vectors,
              singles: format.singles,
              edit: { index, value },
              reverse,
              measured: false,
            },
          }
        )
      const row = await read()
      if (!three && !row.error && reversed(g, row.labels)) row.swapped = await read(true)
      assert.deepEqual(issues, [])
      if (extra) observations.push({ id: r.id, row })
      else assert.deepEqual(row, r.row, r.id)
    }
  } finally {
    await browser.close()
  }
  return observations
}

async function main() {
  const [arg, flag] = process.argv.slice(2)
  assert(!flag || flag === '--browser')
  const meta = mode(arg)
  if (flag) {
    const result = evaluate(meta, await observe(meta))
    console.log(JSON.stringify(result, null, 2))
  } else {
    const saved = data(meta.dir + '/labels.json')
    const checked = evaluate(meta, saved.openui.observations)
    assert.deepEqual(checked, saved)
    console.log(
      arg,
      'verified bounds and OpenUI label observations',
      checked.openui.newlyAdmitted,
      checked.openui.additionalPasses
    )
  }
}
if (fileURLToPath(import.meta.url) === process.argv[1]) await main()

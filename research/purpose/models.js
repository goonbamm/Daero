// Package only measured worker outputs. No audio, recognizer settings,
// scoring rubrics or ideal programs are imported by the product.
import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createMachine } from '../../public/program.js'
import { passes } from '../generation/probe.js'
import { extraCheck } from './extra-check.js'
import { results, median } from './decoder-report.js'
import { arms } from './decoder.js'
import { check, virtual } from './diagnose.js'
import { exercise } from './exercise.js'
import { html } from './viewer.js'

const root = new URL('../results/purpose/', import.meta.url)
const groups = ['extra', 'classic', 'situations']
const editions = [
  ['adaptive08', '0.8B · 요청별 선택'],
  ['adaptive2', '2B · 요청별 선택'],
  ['adaptive4', '4B · 요청별 선택'],
  ['focus08', '0.8B · 문법 제한'],
  ['focus2', '2B · 문법 제한'],
  ['focus4', '4B · 문법 제한'],
  ['bind08', '0.8B · 한 줄 우선'],
  ['bind4', '4B · 한 줄 우선'],
  ['test4', '4B · 항목 먼저 선언'],
]
const situations = [
  ['situations-model08', '0.8B · 요청별 선택'],
  ['situations-model4', '4B · 요청별 선택'],
]
const labels = {
  full: '전체 생성',
  compact: '한 줄 우선',
  adaptive: '요청별 선택',
  focused: '문법 제한',
}
const review = JSON.parse(await readFile(new URL('situations-review.json', root), 'utf8'))
const question = (id) => ({ group: 'unframed', task: id })
function decision(group, id, source) {
  return !check(question(id), source).passed
}

// Re-run each passing probe against a second machine and capture its actual
// commands. Rendering can replay the evidence without bundling the tests.
function demo(group, id, source) {
  const steps = []
  function build(text) {
    const machine = createMachine(text)
    return {
      get view() {
        return machine.view
      },
      set(...args) {
        steps.push(['set', ...args])
        return machine.set(...args)
      },
      press(...args) {
        steps.push(['press', ...args])
        return machine.press(...args)
      },
    }
  }
  if (group === 'classic') assert.ok(passes(id, source, build), id)
  else if (group === 'extra') assert.equal(extraCheck(id, source, build), null, id)
  else {
    const d = virtual(build(source))
    exercise(question(id), d.read(), d.send)
  }
  assert.ok(steps.length, id)
  return steps
}
const picked = (mode, key) =>
  mode === 'adaptive' && key === 'compact'
    ? '요청별 선택'
    : mode == null && key === 'compact'
      ? '항목 먼저 선언'
      : labels[key]

const runs = []
for (const group of groups) {
  const settings = group === 'situations'
  for (const [edition, title] of settings ? situations : editions) {
    const name = edition + (settings ? '' : '-' + group) + '.jsonl'
    const { meta, rows } = await results(new URL(name, root), settings ? decision : undefined)
    assert.equal(meta.group, group)
    const keys = arms(meta)
    const armsForUi = keys.map((key) => ({
      label: picked(meta.mode, key),
      median: median(rows.map((r) => r[key].elapsed)),
    }))
    const cases = rows.map((r) => {
      const items = keys.map((key) => {
        const a = r[key]
        const excluded = settings && review[edition.replace('situations-', '') + '-' + key]?.[r.id]
        const ok = !r.failed[key] && !excluded
        return {
          ok,
          elapsed: a.elapsed,
          first: a.sketch.first ?? a.program.first ?? null,
          control: a.control,
          error: a.error,
          sketch: a.sketch.answer,
          raw: a.program.answer,
          source: a.source,
          steps: ok ? demo(group, r.id, a.source) : [],
          scope: a.sketch.scope,
        }
      })
      return { id: r.id, request: r.request, items }
    })
    runs.push({
      group,
      title,
      model: meta.model,
      file: name,
      warm: meta.warmMs,
      arms: armsForUi,
      cases,
    })
  }
}
const license = await readFile(new URL('../../LICENSE', import.meta.url), 'utf8')
const data = await html({ runs, license }, 'models')
await mkdir('dist', { recursive: true })
await writeFile('dist/Daero-models.html', data)
console.log(
  'dist/Daero-models.html',
  runs.reduce((n, r) => n + r.cases.length, 0),
  'pairs',
  Buffer.byteLength(data),
  'bytes'
)

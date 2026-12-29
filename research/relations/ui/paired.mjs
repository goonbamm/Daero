import assert from 'node:assert/strict'
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { sha, withBrowser } from './browser.mjs'
import { measure } from './measure.mjs'
import { pretty, schedule, summarize, visitsPerGoal } from './report.mjs'

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    repeats: { type: 'string', default: '1' },
    types: { type: 'string', default: '70' },
    screens: { type: 'string' },
  },
})
const [control, candidate, dev, out] = positionals
assert(
  positionals.length === 4 && out.endsWith('.jsonl'),
  'node paired.mjs CONTROL.html CANDIDATE.html DEV.json OUT.jsonl [--repeats 1] [--types 70] [--screens DIR]'
)
const summary = out.slice(0, -6) + '.summary.json'
assert(!existsSync(out) && !existsSync(summary), 'Use new output filenames')
const repeats = Number(values.repeats)
const types = Number(values.types)
assert(Number.isSafeInteger(repeats) && repeats > 0, 'Expected a positive repeat count')
assert(Number.isSafeInteger(types) && types > 0, 'Expected a positive millisecond interval')
const raw = readFileSync(dev)
const goals = JSON.parse(raw)
assert(Array.isArray(goals) && goals.length > 0)
assert.equal(new Set(goals.map((r) => String(r.id))).size, goals.length, 'Duplicate ID')
for (const { id, text } of goals) {
  assert((typeof id === 'string' && id.trim()) || Number.isSafeInteger(id))
  assert(
    typeof text === 'string' && text.trim() && text.length <= 2000 && !text.includes('\r'),
    'Use nonempty prompts with LF newlines within the textarea limit'
  )
}

const scripts = ['paired.mjs', 'measure.mjs', 'report.mjs']
await withBrowser([control, candidate], scripts, async (metadata, visit) => {
  if (values.screens) mkdirSync(values.screens)
  const meta = {
    ...metadata,
    goals: sha(raw),
    count: goals.length,
    repeats,
    types,
    screenshots: Boolean(values.screens),
  }
  writeFileSync(out, JSON.stringify(meta) + '\n', { flag: 'wx' })
  const rows = []
  for (const row of schedule(goals, repeats)) {
    row.ms = null
    row.response = 'error'
    const timeout = 15000 + (row.mode === 'typing' ? row.text.length * (types + 250) : 0)
    await visit(
      row,
      async (page) => {
        await measure(page, row, types)
        if (values.screens && row.repeat === 1) {
          row.screenshot = [row.index, row.width, row.mode, row.arm].join('-') + '.png'
          await page.screenshot({ path: join(values.screens, row.screenshot) })
        }
      },
      timeout
    )
    appendFileSync(out, JSON.stringify(row) + '\n')
    rows.push(row)
    if (rows.length % (visitsPerGoal * repeats) === 0)
      console.error('Measured', row.index, 'of', goals.length)
  }
  const result = summarize(meta, rows)
  writeFileSync(summary, pretty(result), { flag: 'wx' })
  const { timingPassed, errors, pooled } = result
  process.stdout.write(
    pretty({
      summary,
      timingPassed,
      errors: errors.length,
      submit: pooled.submit.delta,
      typing: pooled.typing.delta,
    })
  )
  if (errors.length) process.exitCode = 1
})

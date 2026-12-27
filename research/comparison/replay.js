import { readFile } from 'node:fs/promises'
import { withPage, write, json, file, digest } from './harness.js'
import { mountable, verdict, reversed, supplementary } from './score.js'
import assert from 'node:assert/strict'

const pilot = await json(process.argv.includes('--v7') ? 'pilot7.json' : 'pilot.json')
const examples = process.argv[2] === '--examples'
const rows = examples
  ? Object.entries(pilot.formats).map(([arm, [, raw]]) => ({
      arm,
      goal: 'example',
      finish: 'stop',
      raw,
    }))
  : (await readFile(process.argv[2] ?? file('../results/comparison/pilot.jsonl'), 'utf8'))
      .trim()
      .split('\n')
      .map((s) => JSON.parse(s))
      .filter((r) => r.goal)
assert.ok(rows.length)
await withPage(async (page, errors, environment) => {
  write({ environment })
  for (const { goal: id, arm, raw, finish } of rows) {
    const goal = examples
      ? {
          id: 'example',
          roles: ['오전', '오후'],
          out: '총량',
          expected: pilot.vectors.map(([a, b]) => a + b),
        }
      : pilot.goals.find((g) => g.id === id)
    let record
    if (finish !== 'stop') record = { error: finish ?? 'Incomplete' }
    else {
      try {
        const checked = mountable(arm, raw)
        record = await page.evaluate((args) => window.bench.replay(args), {
          ...checked,
          vectors: pilot.vectors,
        })
      } catch (error) {
        record = { error: error.message.split('\n')[0].slice(0, 160) }
      }
      if (errors.length) record.error = errors.splice(0).join('; ').slice(0, 180)
    }
    const outcome = verdict(goal, record)
    if (!record.error && reversed(goal, record.labels)) {
      try {
        record.swapped = await page.evaluate((args) => window.bench.replay(args), {
          ...mountable(arm, raw),
          reverse: true,
          vectors: pilot.vectors.map(([a, b]) => [b, a]),
        })
      } catch (error) {
        record.swapped = { error: error.message.split('\n')[0].slice(0, 160) }
      }
      if (errors.length) record.swapped.error = errors.splice(0).join('; ').slice(0, 180)
    }
    const extra = supplementary(goal, record)
    write({ arm, goal: id, sha256: digest(raw), ...record, ...outcome, ...extra })
    if (examples) assert.ok(outcome.passed && extra.independent, arm)
  }
})

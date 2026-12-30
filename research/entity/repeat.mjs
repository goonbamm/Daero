// Supplemental check only. Never overwrite the preregistered measurements.
import { mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { loadRun, names, save } from './blind/common.mjs'
const local = (s) => fileURLToPath(new URL(s, import.meta.url))
const root = process.argv[2]
mkdirSync(root)
const runs = []
for (let trial = 0; trial < 5; trial++) {
  for (const set of ['free', 'state']) {
    const dir = join(root, set + trial),
      old = loadRun(local('./results/' + set))
    execFileSync(
      process.execPath,
      [local('./blind/collect.mjs'), local('./results/' + set + '/requests.jsonl'), dir],
      { stdio: 'inherit', env: { ...process.env, DAERO_REFERENCE_DATE: old.referenceDate } }
    )
    const { answers, ms, rows } = loadRun(dir)
    assert.deepEqual(answers, old.answers)
    const result = { set, trial, ms }
    for (const [name, filter] of Object.entries({
      all: () => true,
      offered: (id, k) => answers[id][k].length,
      both: (id) => names.every((k) => answers[id][k].length),
    })) {
      const p95 = (k) => {
        const a = rows
          .filter((r) => filter(r.id, k))
          .flatMap((r) => ms[r.id][k])
          .sort((a, b) => a - b)
        return a[Math.ceil(0.95 * a.length) - 1]
      }
      result[name] = names.map(p95)
    }
    runs.push(result)
    console.log(set, trial, result.all, result.offered, result.both)
  }
}
save(join(root, 'extra.json'), JSON.stringify(runs) + '\n')

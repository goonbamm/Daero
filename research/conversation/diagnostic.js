// Development-only counterfactual on exposed transcripts. Recognition and
// rendering are NOT repeated and may differ in a new live trial.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readRows } from '../fields/study.js'
import { loadModels } from '../fields/weights.js'
import { mismatch, check } from '../fields/check.js'
import { unpack } from '../fields/model.js'
import { align } from '../fields/voice-check.js'
import { propose } from './infer.js'

const [root, ...paths] = process.argv.slice(2)
const entries = readRows(new URL('../fields/goals.jsonl', import.meta.url))
const audio = ['standard', 'drafts'].map((name) =>
  readRows(join(root, 'test-' + name + '.jsonl')).slice(1)
)
const original = loadModels()
for (const path of paths) {
  const ko = path
    .split('+')
    .flatMap((f) => (f === 'first' ? original.ko : [unpack(readFileSync(f))]))
  const models = { ...original, ko }
  const memo = new Map()
  const totals = [0, 0, 0, 0]
  const streams = audio.map(() => [0, 0, 0, 0])
  for (const [i, { id, request, query }] of entries.entries()) {
    function run(text) {
      const key = id + '/' + text
      if (memo.has(key)) return memo.get(key)
      const app = propose(models, text)
      const expected = align(query, app?.query)
      const why = mismatch(expected, app?.query) ?? check(expected, app.source, true).reason
      memo.set(key, { app, why })
      return { app, why }
    }
    const { app, why } = run(request)
    if (!why) totals[Math.floor(i / 10)]++
    else if (process.env.VERBOSE)
      console.log(
        id,
        why,
        app?.summary ?? '-',
        app?.query.where.map((v) => v.column + v.cmp + v.value).join(' | ') ?? '-'
      )
    for (const [arm, records] of audio.entries()) {
      const r = records[i]
      if (r.id !== id) throw Error('Different sequence')
      const end = Math.min(r.ended, r.duration)
      for (const [j, cut] of [0, 250, 2000, Infinity].entries()) {
        const last = r.frames.filter((frame) => frame.at <= end + cut).at(-1)
        if (last && !run(last.text).why) streams[arm][j]++
      }
    }
  }
  console.log(path.split('/').at(-1), totals, streams)
}

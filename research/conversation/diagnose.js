// Descriptive error analysis on the saved evaluation. These comparisons
// use labels after capture. No alternate reading can earn a trial a pass.
import { readFileSync } from 'node:fs'
import { readRows } from '../fields/study.js'
import { mismatch } from '../fields/check.js'
import { align } from '../fields/voice-check.js'
import { designRecords } from 'realtime-genapp/records'

const dir = new URL('../results/conversation/', import.meta.url)
const logs = (k) => readRows(new URL('first-' + k + '.jsonl', dir)).slice(1)
const goals = readRows(new URL('goals.jsonl', import.meta.url))
const report = JSON.parse(readFileSync(new URL('first-report.json', dir), 'utf8'))
const arms = ['standard', 'drafts']
const data = Object.fromEntries([...arms, 'typed'].map((k) => [k, logs(k)]))
const ok = (r) => r.reason === null
const ids = (list, test) => list.filter(test).map((r) => r.id)
const total = report.results
const join = (names) => names.join(' ') || 'none'
const all = total.filter((r) => ok(r.typed))
console.log(
  'Both speech arms after a successful typed trial',
  join(ids(all, (r) => arms.every((k) => ok(r[k]))))
)
console.log(
  'Neither arm after a successful typed trial',
  join(ids(all, (r) => arms.every((k) => !ok(r[k]))))
)
console.log(
  'Successful speech after a failed typed trial',
  join(ids(total, (r) => !ok(r.typed) && arms.some((k) => ok(r[k]))))
)
for (const [j, name] of ['end', '250ms', '2s', 'final'].entries()) {
  const wins = (k) => join(ids(total, (r) => r[k].usable[j] && arms.some((a) => !r[a].usable[j])))
  console.log(name, 'only drafts', wins('drafts'), 'only standard', wins('standard'))
}
for (const k of arms) {
  const recover = []
  const finalMissing = []
  for (const [i, g] of goals.entries()) {
    if (ok(total[i][k])) continue
    const log = data[k][i]
    const match = (s) => {
      if (!s) return false
      const predicted = designRecords(s)?.query
      return mismatch(align(g.query, predicted), predicted) === null
    }
    if (!match(log.frames.at(-1)?.screen.text)) finalMissing.push(g.id)
    const review = log.proposals.filter((p) => p.kind === 'review')
    if (review.some((p) => p.args.slice(0, 2).some((s) => match(s)))) recover.push(g.id)
  }
  console.log(
    k,
    'no exact final text plan',
    finalMissing.length,
    'possible label match among final review pairs',
    join(recover)
  )
}
if (process.argv.includes('--all')) {
  for (const [i, row] of goals.entries()) {
    const trial = total[i]
    console.log(row.id, row.request)
    for (const k of ['typed', ...arms]) {
      const r = data[k][i],
        v = k === 'typed' ? r.screen : r.frames.at(-1)?.screen
      console.log(
        ' ',
        k,
        trial[k].reason || 'ok',
        v?.title || '—',
        k === 'typed' ? '' : v?.text || ''
      )
    }
  }
}

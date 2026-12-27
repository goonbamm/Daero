// Trace replay only. A recorded recognizer event cannot tell us when a
// model would finish, or how concurrent CPU usage would change recognition.
import { readFileSync } from 'node:fs'
import { plan, synthesize } from '../../public/index.js'
import { plausibleEnding } from '../../public/anticipate-stream.js'
import { missingCapability } from '../../public/capabilities.js'

const runs = ['first-retest', 'second-after', 'third-after']
const events = runs.flatMap(
  (set) =>
    JSON.parse(readFileSync(new URL('../results/purpose/' + set + '.json', import.meta.url))).logs
)
const key = (x) => x.trim().normalize()
function preview(row, delay, checkPlanner) {
  const seen = []
  for (const [at, text] of row.events) {
    if (key(text) !== seen.at(-1)?.[1]) seen.push([at, key(text)])
  }
  if (row.error || !row.final || !seen.length) return
  const final = key(row.events.at(-1)[1])
  const end = Math.min(row.duration, row.ended)
  for (const [i, [time, text]] of seen.entries()) {
    if (time >= row.final || !plausibleEnding(text)) continue
    const possible = time + delay
    const deadline = seen[i + 1]?.[0] ?? row.final
    if (possible >= deadline) continue
    if (checkPlanner && (plan(text) || missingCapability(text) || synthesize(text)?.needsExamples))
      continue
    return {
      id: row.id,
      same: final === text && i === seen.length - 1,
      lead: row.final - possible,
      beforeEnd: possible <= end,
    }
  }
}
console.log(
  'Developer-visible transcript simulation, ' + events.length + ' clips. No new inference.'
)
console.log(
  '| Wait · ms | Require local miss | Would start | Exact through final | Exact by audio end | Median head start on final · ms |'
)
console.log('| ---: | --- | ---: | ---: | ---: | ---: |')
for (const delay of [160, 260, 380, 500]) {
  for (const check of [false, true]) {
    const jobs = events.map((row) => preview(row, delay, check)).filter(Boolean)
    const kept = jobs.filter((job) => job.same)
    const leads = kept.map((job) => job.lead).sort((a, b) => a - b)
    const n = leads.length
    const median = n
      ? ((leads[Math.floor((n - 1) / 2)] + leads[Math.floor(n / 2)]) / 2).toFixed(1)
      : '—'
    console.log(
      '| ' +
        [
          delay,
          check ? 'yes' : 'no',
          jobs.length,
          n,
          kept.filter((j) => j.beforeEnd).length,
          median,
        ].join(' | ') +
        ' |'
    )
  }
}

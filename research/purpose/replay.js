// Screen-independent diagnostics. These are counts of logically usable plans,
// not latency. They do not take animation frames, mount times, lookahead,
// server scheduling or a user's partially edited state into account.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { check, development } from './diagnose.js'
import { plan, ready } from '../../public/index.js'
import { lines } from './audit.js'

export function profiles(file, planner = plan, guard = ready) {
  const goals = development()
  const logs = lines(readFileSync(file, 'utf8'))
  if (goals.length !== logs.length) throw Error('Development audio length mismatch')
  return goals.map((g, i) => {
    const r = logs[i]
    if (g.id !== r.id) throw Error('Wrong audio order')
    const passes = (text, interim = false) => {
      const p = planner(text, [], undefined, interim)
      if (!p || (interim && !guard(text, p, []))) return false
      return check(g, p[0]?.source).passed
    }
    const transcript = r.events.at(-1)[1]
    const time = (entries) => {
      const hit = entries.find(([at, text]) => at <= r.duration && passes(text, true))
      return hit ? hit[0] : null
    }
    return {
      id: r.id,
      group: g.group,
      task: g.task,
      request: g.request,
      original: passes(g.request),
      primary: passes(transcript),
      second: passes(r.batch),
      stream: time(r.events),
      tail: time(r.tails),
      transcript,
      batch: r.batch,
    }
  })
}

export function numbers(rows) {
  return [
    rows.length,
    ...['original', 'primary', 'second'].map((k) => rows.filter((r) => r[k]).length),
    rows.filter((r) => r.primary || r.second).length,
    rows.filter((r) => r.stream != null).length,
    rows.filter((r) => r.tail != null || r.stream != null).length,
  ]
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const rows = profiles(process.argv[2])
  console.log('Development diagnostics · headless only')
  for (const r of rows)
    if (process.argv.includes('--all') || !r.primary || !r.second)
      console.log(
        r.id,
        r.task,
        [r.original, r.primary, r.second, r.stream != null, r.tail != null]
          .map((v) => (v ? '✓' : '–'))
          .join(' '),
        r.transcript,
        '//',
        r.batch
      )
  console.log(
    'Domain · n · written · stream final · batch final · either final · prefix · prefix or tail'
  )
  for (const group of new Set(rows.map((r) => r.group)))
    console.log(group, ...numbers(rows.filter((r) => r.group === group)))
  console.log('all', ...numbers(rows))
}

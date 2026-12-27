import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { check, development } from './diagnose.js'
import { plan, designGoal } from '../../public/index.js'
export function examples() {
  const text = readFileSync(new URL('paraphrases.txt', import.meta.url), 'utf8').trim()
  const rows = text.split('\n').filter((l) => l && !l.startsWith('#'))
  const goals = development()
  assert.equal(rows.length, goals.length)
  return goals.map(({ group, task, id }, i) => {
    const [label, ...goal] = rows[i].split(' ')
    assert.equal(label, task)
    return { id, group, task, request: goal.join(' ') }
  })
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const cases = examples()
  let passed = 0
  for (const c of cases) {
    const app = plan(c.request)
    const result = check(c, app?.[0]?.source)
    if (result.passed) passed++
    if (!result.passed || process.argv.includes('--all')) {
      const d = designGoal(c.request)
      console.log(
        c.id,
        c.task,
        result.passed ? '✓' : '×',
        app?.[0]?.type === 'program'
          ? (d?.outline ?? d?.features.join(','))
          : (app?.[0]?.type ?? '-'),
        c.request
      )
    }
  }
  console.log(passed + '/' + cases.length, 'extra development wordings, typed, headless')
}

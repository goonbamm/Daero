import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { audit, voice, summary, validate } from './audit.js'

const args = process.argv.slice(2)
const option = (name) => args.find((s) => s.startsWith('--' + name + '='))?.slice(name.length + 3)
const base = fileURLToPath(new URL('../results/conversation', import.meta.url))
const goals = fileURLToPath(new URL('./goals.jsonl', import.meta.url))
const run = () => {
  const rows = validate(goals)
  console.log('Reference books', rows.length, '· 450 action checks')
  const check = summary(
    voice(
      join(base, 'dev-drafts.jsonl'),
      new URL('../fields/goals.jsonl', import.meta.url),
      'drafts',
      null,
      true
    ).trials
  )
  assert.deepEqual(check.usable, [16, 22, 26, 26])
  assert.equal(check.steps, 281)
  console.log('Exposed voice replay', check.usable)
  if (args.includes('--reference')) return
  const prefix = option('prefix') ?? join(base, 'first')
  const result = audit({
    goals,
    typed: prefix + '-typed.jsonl',
    standard: prefix + '-standard.jsonl',
    drafts: prefix + '-drafts.jsonl',
    audio: option('audio'),
  })
  const path = prefix + '-report.json'
  if (args.includes('--save'))
    writeFileSync(path, JSON.stringify(result, null, 2) + '\n', { flag: 'wx' })
  else if (args.includes('--check'))
    assert.deepEqual(result, JSON.parse(readFileSync(path, 'utf8')))
  console.log('Typed', result.total.typed, '/', result.total.n, result.typed)
  for (const k of ['standard', 'drafts']) console.log(k, result[k])
  console.table(result.total.paired)
  for (const [k, v] of Object.entries(result.strata)) console.log(k, v.typed, v.standard, v.drafts)
  console.log('Targets', result.targets, 'Combined pass', result.passedAll)
}
run()

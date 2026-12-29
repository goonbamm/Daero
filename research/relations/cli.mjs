#!/usr/bin/env node
// Inspect the isolated planner with one utterance. No UI fallback or network.
import { parseArgs } from 'node:util'
import { createPlanner } from './planner.js'

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    rule: { type: 'boolean' },
    json: { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
  },
})
const text = positionals.join(' ').trim()
if (values.help || !text) {
  console.log('node research/relations/cli.mjs [--rule] [--json] "한국어 요청"')
  if (!values.help) process.exitCode = 1
} else {
  const item = createPlanner({ learned: !values.rule })(text)
  if (values.json) console.log(JSON.stringify(item, null, 2))
  else if (item) console.log(item.source)
  else console.error('이 요청에 직접 연결할 설계가 없습니다.')
  if (!item) process.exitCode = 2
}

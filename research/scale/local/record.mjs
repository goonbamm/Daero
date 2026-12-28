// Optional Node entry point. Keep both models loaded across partial transcripts.
// Only a Korean string enters this path. No tasks, references or archive data.
import { createInterface } from 'node:readline'
import { once } from 'node:events'
import { model } from '../factors/load.mjs'
import { local } from './load.mjs'
import { assemble } from '../factors/reader.js'
import { interpret } from './positions.js'

/**
 * Load the two checked artifacts once. Returned drafts have not been graded.
 * A declined request must never leave an old app displayed as its answer.
 */
export function createRecordPlanner() {
  const base = model('plus'),
    positions = local('aligned')
  return function plan(text) {
    const facts = interpret(base, positions, text)
    if (!facts) return { status: 'declined' }
    const program = assemble(facts)
    if (!program) return { status: 'declined' }
    const { unit, scope, condition, threshold, metrics } = facts
    return {
      status: 'draft',
      intent: { unit, scope, condition, threshold, metrics },
      specs: [{ type: 'program', source: program.source }],
    }
  }
}

async function main(args) {
  if (args.length === 1 && ['-h', '--help'].includes(args[0])) {
    console.log('Usage: node research/scale/local/record.mjs [Korean request]')
    console.log('With no arguments, read one request per line and return one JSON object per line.')
    console.log('Drafts can be wrong. A decline contains no app. No data is written to disk.')
    return
  }
  const plan = createRecordPlanner()
  const lines = args.length
    ? [args.join(' ')]
    : createInterface({ input: process.stdin, crlfDelay: Infinity, terminal: false })
  for await (const text of lines) {
    const output = JSON.stringify(plan(text)) + '\n'
    if (!process.stdout.write(output)) await once(process.stdout, 'drain')
  }
}
if (import.meta.main) await main(process.argv.slice(2))

import { readFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { isDeepStrictEqual as equal } from 'node:util'
import { modelMessages, parseRecord } from '../../model.js'
import { valid } from '../../public/schema.js'

const cache = process.argv.includes('--cache')
const model = process.argv[2]
if (!model) throw new Error('Pass the local GGUF path. See research/README.md')
const file = await readFile(new URL('../voice/prompts.jsonl', import.meta.url), 'utf8')
const cases = file
  .trim()
  .split('\n')
  .map((line) => JSON.parse(line))
  .filter((c) => c.target?.length)
const jobs = [{ ...cases[0], id: 'warmup', format: 'json' }]
if (cache) jobs.push({ ...cases[0], id: 'warmup', format: 'compact' })
cases.forEach((example, index) => {
  for (const format of index % 2 === 0 ? ['json', 'compact'] : ['compact', 'json']) {
    jobs.push({ ...example, format })
  }
})

const run = spawn(process.env.PYTHON || 'python3', ['research/model/infer.py', model], {
  stdio: ['pipe', 'pipe', 'inherit'],
})
const completed = new Promise((resolve, reject) => {
  run.once('error', reject)
  run.once('close', (code) =>
    code === 0 ? resolve() : reject(new Error('Inference failed: ' + code))
  )
})
const stream = createInterface({ input: run.stdout })
let count = 0
for (const { text, initial, format } of jobs) {
  run.stdin.write(JSON.stringify({ cache, messages: modelMessages(text, initial, format) }) + '\n')
}
run.stdin.end()
for await (const record of stream) {
  const { lines, ...measurements } = JSON.parse(record)
  const { id, format, target } = jobs[count++]
  if (id === 'warmup') continue
  const specs = []
  let accepted = false
  try {
    for (const [, line] of lines) specs.push(parseRecord(line, format))
    accepted = measurements.finish === 'stop' && valid(specs) && specs.length > 0
  } catch {
    /* reject malformed completions without trying to repair them */
  }
  const exact = accepted && equal(specs, target)
  const firstValidMs = specs.length ? lines[0][0] : null
  // Do not save completions. Report latency of a correct record only on a
  // final exact match so wrong guesses cannot buy a speedup.
  console.log(
    JSON.stringify({
      id,
      format,
      ...measurements,
      accepted,
      exact,
      firstValidMs,
      firstCorrectMs: exact ? firstValidMs : null,
    })
  )
}
await completed
if (count !== jobs.length) throw new Error('Missing model responses')

// Keep only the recording and replacement hypotheses. No program, hint,
// interaction trace, score or expected action is sent to the planner.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { lines, verify, sha } from '../research/purpose/audit.js'
const examples = new URL('../research/purpose/demo.jsonl', import.meta.url)
const release = new URL('../research/results/purpose/demo.json', import.meta.url)
const generated = new URL('../public/utterances.js', import.meta.url)
const check = process.argv[2] === '--check'
const content = readFileSync(examples, 'utf8')
const tasks = lines(content)
const study = JSON.parse(readFileSync(release, 'utf8'))
assert.equal(study.logs.length, tasks.length)
assert.equal(study.corpusHash, sha(content))
assert.equal(study.synthetic, true)
assert.equal(study.purpose, true)
assert.equal(study.worker, false)
const encoded = check
  ? JSON.parse(readFileSync(generated, 'utf8').split('export default ')[1])
  : null
const clips = study.logs.map((r, i) => {
  const g = tasks[i]
  verify(r, g, true)
  assert.equal(r.error, undefined)
  const file = check
    ? Buffer.from(encoded[i].wav.split(',')[1], 'base64')
    : readFileSync(join(process.argv[2], g.id + '-' + g.speaker + '.wav'))
  assert.equal(sha(file), r.audioHash)
  assert.equal(file.toString('ascii', 0, 4), 'RIFF')
  assert.equal(file.toString('ascii', 8, 12), 'WAVE')
  assert.ok(file.byteLength <= 320044)
  assert.equal(file.readUInt16LE(22), 1)
  assert.equal(file.readUInt32LE(24), 16000)
  assert.equal(file.readUInt16LE(34), 16)
  assert.equal(file.toString('ascii', 36, 40), 'data')
  assert.equal(file.readUInt32LE(40), file.byteLength - 44)
  assert.equal(r.duration, Math.round((file.byteLength - 44) / 32))
  return {
    text: g.request,
    name: g.label,
    speechEnd: r.duration,
    events: r.events,
    wav: 'data:audio/wav;base64,' + file.toString('base64'),
  }
})
const output =
  '// Three Supertonic 2 synthetic recordings with Zipformer hypotheses. See scripts/utterances.js.\nexport default ' +
  JSON.stringify(clips) +
  '\n'
if (check)
  assert.ok(
    readFileSync(generated, 'utf8') === output,
    'Audio examples do not match their recorded traces'
  )
else writeFileSync(generated, output)
console.log(
  'Verified',
  clips.length,
  'local audio clips and replacement transcripts,',
  Buffer.byteLength(output),
  'bytes'
)

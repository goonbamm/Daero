import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { byID, lines, sha, read, save } from '../catalog.mjs'
import { jsonl, resultDir } from '../export.mjs'
import { Endpoint } from '../../acoustic/web/endpoint.js'
const [dir, wav] = process.argv.slice(2)
assert.equal(
  sha(read(dir, 'streams.jsonl')),
  JSON.parse(read(resultDir, 'speech-report.json')).sha256.streams
)
const signals = jsonl(dir, 'streams.jsonl').map(({ id, ms, sha256 }) => {
  const buf = readFileSync(join(wav, id + '.wav'))
  assert.equal(buf.toString('ascii', 36, 40), 'data')
  const audio = buf.subarray(44)
  assert.equal(audio.length, ms * 32)
  assert.equal(sha(audio), sha256)
  const endpoint = new Endpoint()
  const pcm = Buffer.alloc(14 * 32000)
  audio.copy(pcm)
  let gate = null
  for (let i = 0; i < pcm.length; i += 2560) {
    if (endpoint.accept(pcm.buffer.slice(pcm.byteOffset + i, pcm.byteOffset + i + 2560))) {
      gate = (i + 2560) / 32
      break
    }
  }
  const stop = gate ?? 14000
  return { id, sha256, ms, stop, trigger: gate ? 'quiet' : 'cap', delta: stop - ms }
})
assert.equal(byID(signals).size, 128)
save(dir, 'limits.jsonl', lines(signals))
console.log(
  'signals',
  signals.length,
  'cap',
  signals.filter((x) => x.trigger === 'cap').length,
  'earlier than end',
  signals.filter((x) => x.delta < 0).length
)

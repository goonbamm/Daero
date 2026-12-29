// Build two paired synthetic fixtures for each of the 64 frozen development goals.
// No microphone input or network requests. Do not publish generated audio.
import { read, save, lines, sha, byID } from '../catalog.mjs'
import frozen from '../results/dev-manifest.json' with { type: 'json' }
import assert from 'node:assert/strict'
const dir = process.argv[2]
const get = (name) => {
  const s = read(dir, name)
  assert.equal(sha(s), frozen.sha256[name])
  return s.trim().split('\n').map(JSON.parse)
}
const requests = byID(get('requests.jsonl'))
const targets = get('targets.jsonl').filter((x) => x.action === 'build')
assert.equal(targets.length, 64)
const fixtures = targets.flatMap(({ id }, i) =>
  ['F5', 'M5'].map((voice, j) => ({
    id: id + '-' + voice,
    text: requests.get(id).text,
    voice,
    seed: 905000 + 2 * i + j,
  }))
)
assert.equal(new Set(fixtures.map((f) => f.id)).size, 128)
save(dir, 'voice.jsonl', lines(fixtures))
console.log(sha(lines(fixtures)))

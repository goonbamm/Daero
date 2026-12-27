// Time an empty cache, then two fresh processes. All three runs use the
// same synthetic prompts. Compare raw responses on both sides of a switch.
import assert from 'node:assert/strict'
import { mkdtemp, readdir, stat } from 'node:fs/promises'
import { join, basename } from 'node:path'
import { tmpdir } from 'node:os'
import { localModel } from '../../local-model.js'
import { hash } from '../generation/score.js'

const [path] = process.argv.slice(2)
const threads = Number(process.env.GENLET_THREADS ?? 2)
const dir = await mkdtemp(join(process.env.GENLET_PREFIX_CACHE ?? tmpdir(), 'genlet-prefix-'))
process.env.GENLET_PREFIX_CACHE = dir
const samples = [
  { text: 'How much fencing will I need for a rectangular animal enclosure?' },
  { text: 'Convert Celsius to Fahrenheit.', full: true },
  { text: 'How much fencing will I need for a rectangular animal enclosure?' },
]
let reference
const start = () => performance.now()
const ms = (since) => Math.round((performance.now() - since) * 10) / 10
for (let run = 0; run < 3; run++) {
  const begin = start()
  let raw
  const worker = localModel({
    path,
    python: process.env.GENLET_PYTHON,
    threads,
    onEvent(packet) {
      if (packet.token) raw += packet.token
    },
  })
  try {
    const ready = await worker.warm()
    const loaded = ms(begin)
    assert.equal(ready.restored, run ? 2 : 0)
    assert.equal(ready.reusedModelId, run > 0)
    assert.equal(ready.gpuLayers, 0)
    const files = async () =>
      Promise.all(
        (await readdir(dir)).sort().map(async (name) => {
          const info = await stat(join(dir, name))
          return { name, size: info.size, time: info.mtimeMs }
        })
      )
    const before = await files()
    assert.equal(before.filter((f) => f.name.endsWith('.kv')).length, 2)
    const attempts = []
    for (const sample of samples) {
      raw = ''
      const at = start()
      const specs = await Array.fromAsync(worker.generate(sample))
      attempts.push({ ...sample, ms: ms(at), raw, hash: hash(specs.at(-1).source) })
    }
    assert.deepEqual(before, await files(), 'No writes after initialization')
    const outputs = attempts.map((a) => [a.raw, a.hash])
    assert.deepEqual(outputs[0], outputs[2])
    if (reference) assert.deepEqual(outputs, reference)
    else reference = outputs
    console.log(
      JSON.stringify({
        model: basename(path),
        threads,
        run,
        loaded,
        ...ready,
        bytes: before.reduce((sum, f) => sum + f.size, 0),
        attempts,
      })
    )
  } finally {
    worker.close()
  }
}
console.error('Private fixed-prefix cache:', dir)

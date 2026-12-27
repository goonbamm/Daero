import { encode } from 'gpt-tokenizer/encoding/o200k_base'
import { withPage, digest, write } from './harness.js'
import { arms, tasks } from './score.js'

const rounds = Number(process.argv[2] ?? 48)
const waitFrames = process.argv.includes('--immediate') ? 0 : 2
if (!Number.isInteger(rounds) || rounds < 1 || rounds > 200) throw Error('Supply 1 to 200 rounds')
let failed = 0
await withPage(async (page, errors, environment) => {
  const sources = await page.evaluate(() => window.bench.sources)
  const cells = arms.flatMap((arm) =>
    tasks.map((task) => {
      const s = sources[arm][task]
      return {
        arm,
        task,
        source: s,
        sha256: digest(s),
        bytes: Buffer.byteLength(s),
        tokens: encode(s).length,
      }
    })
  )
  write({ environment, cells, rounds, waitFrames, tokenizer: 'o200k_base' })
  // A warm-up per pair, then cycle position within each block and rotate tasks.
  for (let round = -1; round < rounds; round++) {
    for (let t = 0; t < tasks.length; t++) {
      const task = tasks[(t + round + tasks.length) % tasks.length]
      for (let a = 0; a < arms.length; a++) {
        const arm = arms[(a + t + round + arms.length) % arms.length]
        const trial = { arm, task, round, waitFrames }
        let result
        try {
          result = await page.evaluate((options) => window.bench.trial(options), trial)
        } catch (error) {
          result = { error: error.message.split('\n')[0].slice(0, 150) }
        }
        if (errors.length) result.error = errors.splice(0).join('; ').slice(0, 180)
        if (result.error) failed++
        write({ ...trial, ...result })
      }
    }
  }
})
if (failed) console.error(failed + ' functional failures recorded')

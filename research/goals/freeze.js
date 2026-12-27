// Save the view reconstructed with the planner used by a voice experiment.
// Run immediately after collecting a trace, before changing the planner.
import { readFile, writeFile } from 'node:fs/promises'
import { hash } from '../generation/score.js'
import { snapshots } from './timeline.js'

for (const name of process.argv.slice(2)) {
  if (!/^[\w-]+$/.test(name)) throw new TypeError('Expected a speech experiment name')
  const root = new URL(
    name.includes('questions-') ? '../results/questions/' : '../results/goals/',
    import.meta.url
  )
  const text = await readFile(new URL(name + '.json', root), 'utf8')
  const { logs, synthetic } = JSON.parse(text)
  if (!synthetic) throw new TypeError('Expected synthetic speech')
  const frames = { input: hash(text), ...snapshots(logs) }
  await writeFile(new URL(name + '-frames.json', root), JSON.stringify(frames, null, 2) + '\n')
  console.log(name, frames.rows.length, 'records', frames.states.length, 'distinct views')
}

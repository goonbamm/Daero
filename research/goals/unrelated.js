// External distribution check. Only aggregate counts are published. CLINC
// labels are for a different task, so acceptance is not automatically error.
import { readFile } from 'node:fs/promises'
import { designGoal } from '../../public/index.js'
const input = JSON.parse(await readFile(process.argv[2], 'utf8'))
const splits = process.argv.includes('--test') ? ['test', 'oos_test'] : ['val', 'oos_val']
for (const key of splits) {
  const examples = input[key]
  const rates = {}
  let n = 0
  for (const [request, intent] of examples) {
    const design = designGoal(request)
    if (!design) continue
    n++
    rates[intent] = (rates[intent] ?? 0) + 1
    if (process.argv.includes('--review')) console.error(intent, request, design.features.join(' '))
  }
  console.log(
    JSON.stringify({
      key,
      n: examples.length,
      generated: n,
      rate: n / examples.length,
      intents: rates,
    })
  )
}

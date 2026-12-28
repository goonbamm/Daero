// Matched control: replace only argument logits, never operator logits, fields or literals.
// No browser fallback or blind evaluation goals participate in this diagnostic.
import { createReadStream, readFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import model from '../../public/wiring-weights.js'
import { createWiringNetwork } from '../../public/wiring-net.js'
import { decodeWiring } from '../../public/wiring.js'
import { compileWiring } from '../../public/wiring-compiler.js'
const run = createWiringNetwork(model)
const dir = process.argv[2]
const priors = new Map()
function index(i, op, k) {
  const key = [i, op, k].join('/')
  if (!priors.has(key)) priors.set(key, Array(16).fill(0))
  return priors.get(key)
}
for await (const line of createInterface({ input: createReadStream(dir + '/targets.jsonl') })) {
  for (const [i, n] of JSON.parse(line).entries())
    for (const [k, j] of n.args.entries()) index(i, n.op, k)[j]++
}
const summary = {}
for (const line of readFileSync(dir + '/dev.jsonl', 'utf8')
  .trim()
  .split('\n')) {
  const [split, text, graph] = JSON.parse(line)
  const counters = (summary[split] ??= {
    n: 0,
    explicitReject: 0,
    compiled: 0,
    exactTop1: 0,
    exactTop4: 0,
    slotPrior: 0,
    reversed: 0,
    fixes: 0,
    regressions: 0,
  })
  const p = run(text)
  if (graph[15].op === 'reject') {
    counters.explicitReject++
    continue
  }
  counters.n++
  const gold = compileWiring(graph)
  if (!gold) throw Error('Uncompilable target')
  const a = decodeWiring(p, 1)
  const b = decodeWiring(p, 4)
  const reverse = decodeWiring(
    {
      ...p,
      args: p.args.map((plane) => plane.map((row) => row.toReversed())),
    },
    1
  )
  const prior = decodeWiring(
    {
      ...p,
      args: p.args.map((plane, k) =>
        plane.map((_, i) => {
          const candidates = p.op[i].map((v, j) =>
            ['append', 'toggle', 'calculate', 'reject'].includes(model.ops[j]) === (i === 15)
              ? v
              : -Infinity
          )
          const op = model.ops[candidates.indexOf(Math.max(...candidates))]
          return index(i, op, k)
        })
      ),
    },
    1
  )
  if (b) counters.compiled++
  if (a?.source === gold) counters.exactTop1++
  if (b?.source === gold) counters.exactTop4++
  if (prior?.source === gold) counters.slotPrior++
  if (reverse?.source === gold) counters.reversed++
  if (a?.source === gold && prior?.source !== gold) counters.fixes++
  if (a?.source !== gold && prior?.source === gold) counters.regressions++
}
console.log(JSON.stringify(summary, null, 2))

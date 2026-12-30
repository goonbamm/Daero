// No training prompts, labels or domain keys are copied into the decoder.
// Extract typed reference layouts. Leave the operator, write mode and
// numeric values to the independent heads.
import { readFileSync } from 'node:fs'
const kinds = [
  'sum mean high low',
  'gSum gMean gHigh gLow',
  'add sub mul div max min',
  'ge gt le lt',
  'and or',
  'ne eq',
  'top bottom',
  'floor ceil round',
].map((line) => line.split(' '))
const layouts = new Set()
for (const line of readFileSync(process.argv[2], 'utf8').trim().split('\n')) {
  const { y } = JSON.parse(line)
  if (y.action !== 'build') continue
  const copy = { ...y }
  delete copy.action
  delete copy.write
  for (let i = 0; i < Number(copy.nodes); i++) {
    const k = 'c' + i
    delete copy[k + '_n']
    const op = copy[k].replace(/\d+$/, '')
    const group = kinds.find((s) => s.includes(op))
    if (group) copy[k] = group.map((v) => v + copy[k].slice(op.length))
  }
  layouts.add(JSON.stringify(copy))
}
console.log('[' + [...layouts].sort().join(',\n') + ']')

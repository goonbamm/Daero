import { createMachine } from '../../../public/program.js'
import { check, decode, encode } from '../codec.js'
import { lower } from '../lower.js'
import { describe, numeric, targets, unpack } from './graph.mjs'

const alternatives = [
  ['upsert', 'append'],
  ['ge', 'gt'],
  ['le', 'lt'],
  ['eq', 'ne'],
  ['top', 'bottom'],
  ['sum', 'mean'],
  ['high', 'low'],
  ['gSum', 'gMean'],
  ['gHigh', 'gLow'],
  ['add', 'sub'],
  ['min', 'max'],
  ['mul', 'div'],
  ['and', 'or'],
]
const bypass = new Set([
  'where',
  'top',
  'bottom',
  'rank',
  'gSum',
  'gMean',
  'gLow',
  'gHigh',
  'sub',
  'add',
  'min',
  'max',
  'mul',
  'div',
  'abs',
  'ceil',
  'floor',
  'round',
])

// Remove one node and reconnect all its consumers to the same predecessor.
// A grouped measure can be read by both the aggregation and its projection.
// Changing only one of the two references would create an invalid scope.
function omit(slots, id, replacement) {
  return slots
    .filter((_, i) => i !== id)
    .map(([op, label, ...args]) => [
      op,
      label,
      ...args.map((arg) => {
        if (numeric(op)) return arg
        if (arg === id) return replacement
        return arg > id ? arg - 1 : arg
      }),
    ])
}

// The caller must run the same predeclared, independent behavior checks on
// every proposed change. A different graph alone never proves necessity.
export function mutations(packet, required) {
  check(required !== undefined, 'choose a required result')
  const rows = unpack(packet)
  const slots = decode(packet)
  const active = new Set(targets(rows, required).flatMap((t) => describe(rows, t).dependencies))
  const changes = []
  function attempt(change, variant) {
    try {
      const changed = encode(packet.title, variant)
      const { source } = lower(changed)
      createMachine(source)
      changes.push({ change, packet: changed, source })
    } catch (e) {
      if (!(e instanceof SyntaxError)) throw e
    }
  }
  for (const slot of [...active].sort((a, b) => a - b)) {
    const [from, ...args] = rows[slot]
    const pair = alternatives.find((p) => p.includes(from))
    if (pair) {
      const to = pair.find((op) => op !== from)
      const variant = structuredClone(slots)
      variant[slot][0] = to
      attempt({ kind: 'operator', slot, from, to }, variant)
    }
    if (from === 'guard') attempt({ kind: 'drop', slot, from }, omit(slots, slot))
    // A swapped duration keeps the same typed controls and clock inputs.
    // Still require a changed observed value, never an invalid write.
    if (from === 'elapsed') {
      const variant = structuredClone(slots)
      variant[slot].splice(2, 2, args[1], args[0])
      attempt({ kind: 'swap', slot, from }, variant)
    }
    if (bypass.has(from)) {
      const to =
        ['min', 'max', 'mul', 'add'].includes(from) && rows[args[0]][0] === 'const'
          ? args[1]
          : args[0]
      attempt({ kind: 'bypass', slot, from, to }, omit(slots, slot, to))
    }
  }
  return changes
}

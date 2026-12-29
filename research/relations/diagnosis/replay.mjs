// Public regression cases. Set values and expected outcomes are fixed.
// Adapt names only. Loading a case never calls an inference engine.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { encode } from '../codec.js'
import { lower } from '../lower.js'
import { execute } from '../field/action.mjs'
import { lines, read, sha } from '../field/mask.mjs'
import { cases } from './represent/check.mjs'
const goals = read(new URL('../field/data/goals.json', import.meta.url))
const records = cases()
const names = ['set', 'press', 'expect']
const dictionary = (x) => !!x && typeof x === 'object' && !Array.isArray(x)
export function list() {
  return records.map(({ id }) => ({ id, text: goals.find((g) => g.id === id).text }))
}
const archive = new Map()
export function sourceOf(id, which = 'manual') {
  const reference = fixture(id)
  if (which === 'manual') return reference.source
  assert(/^(first|[1-4])$/.test(which), 'Pick manual, first, or a candidate number from 1 to 4.')
  if (!archive.size) {
    const bank = lines(new URL('../field/data/review.jsonl.gz', import.meta.url))
    const scores = read(new URL('../field/data/score.json', import.meta.url))
    for (const row of scores.rows) {
      const items = bank.find((t) => t.id === row.id)?.submissions ?? []
      const source = (token) => token && items.find((s) => s.token === token)?.source
      archive.set(row.id, { first: source(row.arms.lab.token), pool: row.pool.map(source) })
    }
  }
  const { first, pool } = archive.get(id)
  const text = which === 'first' ? first : pool[Number(which) - 1]
  assert(text, 'No saved program for this case and choice.')
  return text
}
export function fixture(id) {
  const row = records.find((t) => t.id === id)
  assert(row, 'Unknown case. Run list for the available IDs.')
  const { slots, vm: original, extra: additional, scope } = row
  const source = slots ? lower(encode(id, slots)).source : row.source
  const labels = Object.fromEntries(
    names.map((op) => [
      op,
      [...new Set([...original, ...additional].filter((a) => a[0] === op).map((a) => a[1]))],
    ])
  )
  return { id, goal: goals.find((g) => g.id === id), scope, source, labels, original, additional }
}
export function check(id, source, rename = {}) {
  const ref = fixture(id)
  assert(
    typeof source === 'string' && source.trim() && source.length <= 6144,
    'Supply a Daero program of 1–6144 UTF-16 units.'
  )
  assert(
    dictionary(rename) && Object.keys(rename).every((op) => names.includes(op)),
    'Only set, press and expect can be mapped.'
  )
  const map = (op, name) =>
    Object.hasOwn(rename, op) && Object.hasOwn(rename[op], name) ? rename[op][name] : name
  for (const op of Object.keys(rename)) {
    const known = ref.labels[op]
    assert(dictionary(rename[op]), 'Mappings must be objects.')
    for (const [old, v] of Object.entries(rename[op])) {
      assert(known.includes(old), 'Unknown ' + op + ' label.')
      assert(
        typeof v === 'string' && v.trim() === v && v.length > 0 && v.length <= 48,
        'Invalid new label.'
      )
    }
    assert.equal(
      new Set(known.map((k) => map(op, k))).size,
      known.length,
      'Mappings must be one-to-one.'
    )
  }
  const test = (rows) => {
    const script = rows.map(([op, name, ...rest]) => [op, map(op, name), ...rest])
    const { pass, events, reason } = execute(source, script)
    const failed = events.find((e) => !e.pass)
    return {
      pass,
      reason: reason ?? null,
      checks: events.length,
      firstMismatch: failed
        ? {
            operation: failed.index + 1,
            output: failed.name,
            expected: failed.expected,
            actual: failed.actual,
          }
        : null,
    }
  }
  const original = test(ref.original),
    additional = test(ref.additional)
  return { id, sha256: sha(source), pass: original.pass && additional.pass, original, additional }
}
const usage =
  'Usage: node research/relations/diagnosis/replay.mjs list | show ID | source ID [manual|first|1-4] | test ID program.daero [labels.json]'
if (import.meta.main) {
  try {
    const [cmd, ...args] = process.argv.slice(2)
    const output = (r) => console.log(JSON.stringify(r, null, 2))
    if (cmd === 'list' && !args.length) output(list())
    else if (cmd === 'show' && args.length === 1) output(fixture(args[0]))
    else if (cmd === 'source' && [1, 2].includes(args.length)) console.log(sourceOf(...args))
    else if (cmd === 'test' && [2, 3].includes(args.length)) {
      const [id, path, labels] = args
      const program = readFileSync(path === '-' ? 0 : path, 'utf8').trimEnd()
      const result = check(id, program, labels ? JSON.parse(readFileSync(labels, 'utf8')) : {})
      output(result)
      if (!result.pass) process.exitCode = 1
    } else throw Error(usage)
  } catch (error) {
    console.error(error.message)
    process.exitCode = 2
  }
}

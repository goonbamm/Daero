import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const names = ['release', 'parallel', 'selected', 'unchecked', 'guard']
export const trials = 10
export const sha = (s) => createHash('sha256').update(s).digest('hex')
export const read = (file) => readFileSync(file, 'utf8')
export const lines = (raw) => (raw.trim() ? raw.trim().split('\n').map(JSON.parse) : [])
export const jsonl = (rows) => rows.map((row) => JSON.stringify(row) + '\n').join('')
export const nonempty = (s) => typeof s === 'string' && s.trim().length > 0
export const save = (file, body) => writeFileSync(file, body, { flag: 'wx' })

// Allow an input already in the run directory, but never replace a different input.
export function archive(file, raw) {
  if (existsSync(file)) assert(read(file) === raw, 'Conflicting file ' + file)
  else save(file, raw)
}

export function requests(raw) {
  const rows = lines(raw)
  assert(rows.length, 'No requests')
  for (const row of rows) {
    assert.deepEqual(Object.keys(row).sort(), ['id', 'text'])
    assert(nonempty(row.id) && nonempty(row.text))
  }
  for (const k of ['id', 'text']) {
    assert.equal(new Set(rows.map((r) => r[k])).size, rows.length, 'Duplicate ' + k)
  }
  return rows
}

// Object key order cannot distinguish offers. Array order and source are preserved.
function stable(_, value) {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(
        Object.keys(value)
          .sort()
          .map((k) => [k, value[k]])
      )
    : value
}
export const keyFor = (id, specs) => sha(JSON.stringify([id, specs], stable)).slice(0, 16)

export function mask(rows, answers) {
  const masked = new Map()
  for (const { id, text } of rows) {
    assert.deepEqual(Object.keys(answers[id]).sort(), names.toSorted())
    const seen = new Set()
    for (const method of names) {
      const specs = answers[id][method]
      assert(Array.isArray(specs))
      if (!specs.length) continue
      const canonical = JSON.stringify(specs, stable)
      if (seen.has(canonical)) continue
      seen.add(canonical)
      const key = keyFor(id, specs)
      assert(!masked.has(key), 'Key collision')
      masked.set(key, { key, text, specs: JSON.parse(canonical) })
    }
  }
  return [...masked.keys()].sort().map((key) => masked.get(key))
}

export function loadRun(dir) {
  const raw = read(join(dir, 'requests.jsonl'))
  const capture = read(join(dir, 'capture.json'))
  const data = JSON.parse(capture)
  assert.equal(sha(raw), data.input)
  assert.deepEqual(data.names, names)
  assert.equal(data.trials, trials)
  const rows = requests(raw)
  const ids = rows.map((r) => r.id).sort()
  for (const table of [data.answers, data.ms]) assert.deepEqual(Object.keys(table).sort(), ids)
  const masked = mask(rows, data.answers)
  assert.deepEqual(lines(read(join(dir, 'masked.jsonl'))), masked)
  return { ...data, rows, masked, captureHash: sha(capture) }
}

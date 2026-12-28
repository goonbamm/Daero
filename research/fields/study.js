import { readFileSync } from 'node:fs'
import { corpus, digest, normalized, keyOf } from './corpus.js'
import { files, loadModels } from './weights.js'
import { retrieve } from './retrieve.js'
import { design } from './design.js'
import { check, mismatch } from './check.js'
import { compile } from './compile.js'

// A single input string crosses either inference boundary. Strata and the
// reference are used only for sample selection and subsequent grading.
const labels = (q) => [q.target, ...q.where.map((p) => p.column)].filter(Boolean).map(keyOf)
export function select(train, dev, split) {
  const names = new Set(train.rows.flatMap((r) => labels(r.query)))
  const masks = new Set(train.rows.map((r) => r.mask))
  const seen = new Set([...train.all, ...(dev?.all ?? [])])
  const local = new Set()
  return split.rows.map((row) => {
    const key = normalized(row.question)
    const duplicate = seen.has(key) ? 'earlier' : local.has(key) ? 'local' : null
    local.add(key)
    const columns = labels(row.query)
    const unknown = columns.filter((x) => !names.has(x)).length
    const form = !masks.has(row.mask)
    const info = {
      id: row.id,
      fingerprint: digest(JSON.stringify([row.question, row.query])),
      duplicate,
      form,
      unknown,
      columns: columns.length,
      op: row.query.op,
      depth: row.query.where.length,
    }
    return { row, info }
  })
}
export const hard = (r) => r.form && r.unknown > 0
export const primary = (r) => !r.duplicate
export function sample(rows, split, limit = 100) {
  const rank = (id) => digest('daero-fields-v1/' + split + '/' + id)
  return rows
    .filter(primary)
    .map((r) => [rank(r.id), r.id])
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .slice(0, limit)
    .map((pair) => pair[1])
}
export const methods = ['learned', 'nearest']
export function study(directory, part) {
  if (!['dev', 'test'].includes(part)) throw Error('Expected dev or test')
  const train = corpus(directory, 'train')
  const dev = part === 'test' ? corpus(directory, 'dev') : null
  const split = corpus(directory, part)
  const inputs = select(train, dev, split)
  const models = loadModels()
  const nearest = retrieve(train.rows, models.en[0].dict)
  const engines = { nearest, learned: (sentence) => design(models, sentence) }
  const header = {
    part,
    total: split.size,
    exclusions: split.excluded,
    count: inputs.length,
    raw: split.hash,
    train: train.hash,
    dev: dev?.hash ?? null,
    weights: modelHashes(),
  }
  return { inputs, engines, header }
}

export const hashFile = (file) => digest(readFileSync(new URL(file, import.meta.url)))
export function modelHashes() {
  return Object.fromEntries(
    Object.values(files)
      .flat()
      .map((file) => [file, hashFile(file)])
  )
}

export function grade(row, app) {
  const reason = mismatch(row.query, app?.query)
  if (reason) return { reason, passed: 0 }
  return check(row.query, app.source, false)
}
export function reference(row) {
  return check(row.query, compile(row.query), false)
}
export const success = (r, method = 'learned') => !r[method].reason && r[method].passed > 0
export function quantile(series, level) {
  return series.length
    ? [...series].sort((a, b) => a - b)[Math.ceil(series.length * level) - 1]
    : null
}
export const ms = (value) => Math.round(value * 1000) / 1000
export const readRows = (file) => readFileSync(file, 'utf8').trim().split('\n').map(JSON.parse)

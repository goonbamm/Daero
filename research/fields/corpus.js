// Supervision and eligibility only. No table headers are provided to the
// model. Never interpret or execute a dataset query as code.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { analyze, field, literal, numeric, comparisons, ops } from './tokens.js'

export const digest = (s) => createHash('sha256').update(s).digest('hex')
export const normalized = (s) =>
  s
    .normalize()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
export const keyOf = (s) => normalized(s).replace(/[ -]/g, '')
const archive = {
  train: [56355, '37b1cfb7692dedfe3497341196c2913d739acd210c6b97e667c131f5e7734877'],
  dev: [8421, '6c0f53e5549199facc94b48ff93f0541c28d70d0830b9190a28f93598a261095'],
}
function locate({ text, tokens }, s) {
  const src = text.toLowerCase(),
    target = s.toLowerCase()
  const matches = []
  for (const [i, t] of tokens.entries()) {
    if (!src.startsWith(target, t.start)) continue
    const end = t.start + target.length
    const j = tokens.findIndex((k) => k.end === end)
    if (j >= i) matches.push([i, j])
  }
  return matches.length === 1 ? matches[0] : null
}

// Outer tags are harmless filler. S selects the result column, F a
// predicate field and V a literal. Each V start includes its comparison.
export function annotate(input, query) {
  const { tokens } = input
  const tags = tokens.map(() => 0)
  const spans = []
  const span = (s, start, inside) => {
    const match = locate(input, s)
    if (!match) return false
    const [lo, hi] = match
    if (tags.slice(lo, hi + 1).some(Boolean)) return false
    for (let i = lo; i <= hi; i++) tags[i] = i === lo ? start : inside
    spans.push([lo, hi])
    return true
  }
  if (query.op !== 'count' && !span(query.target, 1, 2)) return null
  for (const { column, cmp, value } of query.where) {
    if (!span(column, 3, 4) || !span(value, 5 + comparisons.indexOf(cmp), 10)) return null
  }
  const mask = tokens.map((t) => t.raw.toLowerCase())
  for (const [lo, hi] of spans.sort(([a], [b]) => b - a)) mask.splice(lo, hi - lo + 1, '#')
  return { tags, mask: mask.join(' ') }
}

const clean = (s) => String(s).normalize().trim().replace(/\s+/gu, ' ')
export function qualify(row) {
  const {
    headers,
    question,
    target: { agg, sel, conds },
  } = row
  const input = analyze(question)
  if (
    !input ||
    !ops[agg] ||
    !headers[sel] ||
    !Array.isArray(conds) ||
    !conds.length ||
    conds.length > 3
  )
    return 'form'
  // The benchmark counts rows. No nullable cells are generated, so
  // COUNT(column) does not require a separate result field.
  const target = agg === 3 ? null : clean(headers[sel])
  const where = conds.map(([k, c, v]) => ({
    column: clean(headers[k]),
    cmp: c <= 2 ? comparisons[c] : null,
    value: clean(v),
  }))
  const columns = [...(target === null ? [] : [target]), ...where.map((c) => c.column)]
  if (!columns.every(field) || new Set(columns.map(keyOf)).size !== columns.length) return 'column'
  if (where.some(({ value, cmp }) => !cmp || !literal(value) || (cmp !== '=' && !numeric(value))))
    return 'value'
  const query = { op: ops[agg], target, where }
  const labels = annotate(input, query)
  if (!labels) return 'unmentionedOrAmbiguous'
  return { id: row.id, table: row.table, question: row.question, input, query, ...labels }
}

export function corpus(folder, part) {
  if (!['train', 'dev', 'test'].includes(part)) throw Error('Expected a named corpus split')
  const raw = readFileSync(join(folder, part + '.jsonl'), 'utf8')
  const hash = digest(raw)
  const data = raw.trimEnd().split('\n')
  if (archive[part] && (data.length !== archive[part][0] || hash !== archive[part][1]))
    throw Error('Different ' + part + ' release')
  const all = new Set(),
    rows = [],
    excluded = {}
  for (const [id, line] of data.entries()) {
    const item = JSON.parse(line)
    if (item.id !== id) throw Error('Missing record')
    all.add(normalized(item.question))
    const parsed = qualify(item)
    if (typeof parsed === 'string') excluded[parsed] = (excluded[parsed] ?? 0) + 1
    else rows.push(parsed)
  }
  return { all, rows, excluded, size: data.length, hash }
}

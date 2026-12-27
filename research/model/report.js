import { readFile } from 'node:fs/promises'
import { median } from '../metrics.js'

const parse = async (path) =>
  (await readFile(path, 'utf8'))
    .trim()
    .split('\n')
    .map((row) => JSON.parse(row))
const examples = (await parse(new URL('../voice/prompts.jsonl', import.meta.url))).filter(
  (row) => row.target?.length
)
const formats = ['json', 'compact']
const files = process.argv.slice(2)
if (!files.length) throw new Error('Pass one or more model result JSONL files')
const round = (value) => (value === null ? null : Math.round(value * 10) / 10)

function validate(rows) {
  if (rows.length !== examples.length * formats.length) throw new Error('Unexpected result count')
  const expected = new Set(examples.flatMap(({ id }) => formats.map((f) => id + '-' + f)))
  const warm = rows[0].cachedTokens > 0
  const positive = (n) => Number.isFinite(n) && n > 0
  for (const r of rows) {
    if (
      !expected.delete(r.id + '-' + r.format) ||
      !positive(r.promptTokens) ||
      !positive(r.doneMs) ||
      (r.cachedTokens !== undefined &&
        (!positive(r.cachedTokens) || r.cachedTokens >= r.promptTokens)) ||
      Boolean(r.cachedTokens) !== warm ||
      (r.firstTextMs !== null && (!positive(r.firstTextMs) || r.firstTextMs > r.doneMs)) ||
      (r.firstValidMs !== null &&
        (!positive(r.firstTextMs) ||
          r.firstValidMs < r.firstTextMs ||
          r.firstValidMs > r.doneMs)) ||
      typeof r.accepted !== 'boolean' ||
      typeof r.exact !== 'boolean' ||
      (r.accepted && (!positive(r.firstValidMs) || r.finish !== 'stop')) ||
      (r.exact && !r.accepted) ||
      r.firstCorrectMs !== (r.exact ? r.firstValidMs : null)
    ) {
      throw new Error('Invalid measurement for ' + r.id)
    }
  }
}
const summary = {}
const groups = []
for (const file of files) {
  const rows = await parse(file)
  validate(rows)
  for (const format of formats) {
    const group = rows.filter((row) => row.format === format)
    const label = (group[0].cachedTokens ? 'cached ' : 'uncached ') + format
    if (summary[label]) throw new Error('Duplicate condition ' + label)
    groups.push({ label, group })
    const mid = (key) => round(median(group.map((r) => r[key])))
    summary[label] = {
      prompts: group.length,
      firstTextMs: mid('firstTextMs'),
      doneMs: mid('doneMs'),
      accepted: group.filter((r) => r.accepted).length,
      exact: group.filter((r) => r.exact).length,
      firstCorrectMs: mid('firstCorrectMs'),
      lengthStops: group.filter((r) => r.finish === 'length').length,
    }
  }
}
console.table(summary)
const common = examples
  .filter(({ id }) => groups.every(({ group }) => group.some((r) => r.id === id && r.exact)))
  .map((r) => r.id)
console.log('Correct in every condition:', common)
if (common.length) {
  console.table(
    Object.fromEntries(
      groups.map(({ label, group }) => [
        label,
        {
          pairs: common.length,
          pairedMedianFirstCorrectMs: round(
            median(group.filter((r) => common.includes(r.id)).map((r) => r.firstCorrectMs))
          ),
        },
      ])
    )
  )
}

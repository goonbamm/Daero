// Only candidates who preserved a real change can earn voice credit.
// The reviewer sees the two actual proposals, without latency or route labels.
import { readFileSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
const [file, output] = process.argv.slice(2)
const [header, ...rows] = readFileSync(file, 'utf8').trim().split('\n').map(JSON.parse)
const keep = rows
  .filter((x) => x.retained250)
  .map((row) => ({ row, code: randomBytes(5).toString('hex') }))
keep.sort((a, b) => a.code.localeCompare(b.code))
const inspect = ({ source, tools, screen, fields }) => ({ source, tools, screen, fields })
const write = (suffix, x) =>
  writeFileSync(output + suffix, JSON.stringify(x, null, 2) + '\n', { flag: 'wx' })
write(
  '.json',
  keep.map(({ code, row: { id, action, final } }) => ({
    code,
    id,
    kind: action.kind,
    target: action.target,
    initial: inspect(action),
    changed: action.after,
    final: inspect(final),
  }))
)
write(
  '.key.json',
  keep.map(({ code, row }) => ({ code, id: row.id, arm: header.arms[row.arm] }))
)

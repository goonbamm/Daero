import fs from 'node:fs'
import assert from 'node:assert/strict'
import { build } from './compiler.mjs'
import { verify } from './verify.mjs'
const rows = fs
  .readFileSync('requests.jsonl', 'utf8')
  .trim()
  .split('\n')
  .map((x) => JSON.parse(x))
const cases = process.argv
  .slice(2)
  .flatMap((file) => JSON.parse(fs.readFileSync(file)))
  .sort((a, b) => a.id - b.id)
assert.deepEqual(
  cases.map((x) => x.id),
  Array.from({ length: 100 }, (_, i) => i + 1)
)
const items = [],
  stats = []
for (const c of cases) {
  const q = rows.find((x) => x.id === c.id)
  const { machine, program } = build(c.src)
  const checks = verify(c)
  assert.ok(
    q && typeof c.passed === 'boolean' && c.note && (!c.passed || checks >= 2),
    String(c.id)
  )
  const { id, src, passed, note } = c
  items.push({ ...q, src, passed, note, title: machine.title })
  stats.push({
    id,
    passed,
    checks,
    lines: src.split('\n').length,
    chars: [...src].length,
    bytes: Buffer.byteLength(src),
    expandedChars: [...program].length,
    program,
  })
}
assert.equal(new Set(items.map((x) => x.src)).size, 100)
const samples = []
for (let i = -2; i < 15; i++) {
  for (let j = 0; j < 100; j++) {
    const x = items[(j * 37 + (i + 2) * 11) % 100]
    const start = performance.now()
    build(x.src)
    const ms = performance.now() - start
    if (i >= 0) samples.push({ id: x.id, ms })
  }
}
const write = (file, x) => fs.writeFileSync(file + '.json', JSON.stringify(x, null, 2) + '\n')
write('items', items)
write('stats', stats)
write('timings', { node: process.version, cpu: (await import('node:os')).cpus()[0].model, samples })
console.log(
  'complete',
  items.filter((x) => x.passed).length,
  'checks',
  stats.reduce((a, b) => a + b.checks, 0)
)

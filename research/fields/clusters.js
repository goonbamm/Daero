// Exploratory intervals after the first evaluation. Several questions
// may refer to the same table. Sample tables, retaining all their rows.
import assert from 'node:assert/strict'
import { createInterface } from 'node:readline'
import { createReadStream, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { hard, primary, success, readRows, quantile, ms } from './study.js'
import { checksum } from './audit.js'

export async function encode(text, data) {
  const [head, ...rows] = readRows(text)
  const file = join(data, 'test.jsonl')
  assert.equal(checksum(file), head.raw)
  const ids = new Set(rows.map((r) => r.id)),
    tables = new Map()
  const codes = []
  for await (const line of createInterface({ input: createReadStream(file) })) {
    const { id, table } = JSON.parse(line)
    if (!ids.has(id)) continue
    assert.equal(rows[codes.length].id, id)
    assert.ok(typeof table === 'string' && table)
    if (!tables.has(table)) tables.set(table, tables.size)
    codes.push(tables.get(table))
  }
  assert.equal(codes.length, rows.length)
  return { text: checksum(text), codes }
}

export function intervals(text, clusters) {
  const [, ...rows] = readRows(text)
  const [meta] = readRows(clusters)
  assert.equal(meta.text, checksum(text))
  assert.equal(meta.codes.length, rows.length)
  const seed = 62170,
    iterations = 2000
  function group(qualify) {
    let state = seed
    const items = new Map()
    for (const [i, x] of rows.entries()) {
      if (!primary(x) || !qualify(x)) continue
      const code = meta.codes[i]
      assert.ok(Number.isSafeInteger(code) && code >= 0)
      if (!items.has(code)) items.set(code, [0, 0, 0])
      const pair = items.get(code)
      pair[0]++
      pair[1] += Number(success(x))
      pair[2] += Number(success(x, 'nearest'))
    }
    const trials = [[], [], []],
      list = [...items.values()]
    for (let k = 0; k < iterations; k++) {
      let count = 0,
        a = 0,
        b = 0
      for (let j = 0; j < list.length; j++) {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0
        const [n, u, v] = list[Math.floor((state * list.length) / 4294967296)]
        count += n
        a += u
        b += v
      }
      trials[0].push(a / count)
      trials[1].push(b / count)
      trials[2].push((a - b) / count)
    }
    const [learned, nearest, delta] = trials.map((v) =>
      [0.025, 0.975].map((q) => ms(100 * quantile(v, q)))
    )
    return { tables: list.length, learned, nearest, delta }
  }
  return { seed, iterations, primary: group(() => true), hard: group(hard) }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [text, data, output] = process.argv.slice(2)
  if (!output)
    throw Error('Usage: node research/fields/clusters.js TEXT.jsonl DATA_DIR CLUSTERS.jsonl')
  const content = await encode(text, data)
  writeFileSync(output, JSON.stringify(content) + '\n', { flag: 'wx' })
  console.log(intervals(text, output))
}

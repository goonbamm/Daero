// Reconstruct only what was emitted. No text parser, ranking code or model.
// Merge identical executable output within one goal, including diagnostic
// candidates. Neither the origin, frequency, order nor chosen rank is shown.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { encode } from '../codec.js'
import { lower } from '../lower.js'
import { createMachine } from '../../../public/program.js'

export const sha = (v) => createHash('sha256').update(v).digest('hex')
export const readText = (path) => {
  const buf = readFileSync(path)
  return (String(path).endsWith('.gz') ? gunzipSync(buf) : buf).toString('utf8')
}
export const read = (path) => JSON.parse(readText(path))
export const lines = (path) => readText(path).trimEnd().split('\n').map(JSON.parse)
export const direct = (r) =>
  r.arm === 'release' ||
  (r.arm === 'lab'
    ? ['Daero · 관계 모델', 'Daero · 타입 규칙'].includes(r.route)
    : r.route === 'Flow Transformer · 결과 확인')
export const emitted = (r) =>
  !r.failed && !r.declined && r.response === 'committed' && (r.source || r.tools)
export function packetOf(r) {
  if (r.arm !== 'lab' || !emitted(r) || !direct(r)) return null
  assert(r.source?.startsWith('app ') && r.outline)
  const slots = r.outline.split('\n').map((l, i) => {
    const [, n, row] = /^(\d+)\s+(.+)$/.exec(l)
    assert.equal(+n, i)
    return JSON.parse(row)
  })
  const packet = encode(r.source.split('\n')[0].slice(4), slots)
  assert.equal(lower(packet).source, r.source)
  return packet
}
const identify = (id, source, tools) =>
  sha(JSON.stringify(['research-goal-mask-v1', id, source, tools])).slice(0, 14)

export function mask(goals, trace, controls) {
  const work = [],
    key = {}
  const index = new Map(controls.rows.map((r) => [r.id, r]))
  assert.equal(index.size, goals.length)
  assert.equal(trace.length, goals.length * 3)
  for (const task of goals) {
    const { id, text } = task
    const lines = trace.filter((x) => x.id === id)
    assert.deepEqual(lines.map((x) => x.arm).sort(), ['guarded', 'lab', 'release'])
    assert(!Object.hasOwn(key, id))
    const aliases = {}
    const submissions = new Map()
    function add(source, tools) {
      const token = identify(id, source, tools)
      if (!submissions.has(token)) {
        let initial = null,
          error = null
        if (source) {
          try {
            initial = createMachine(source).view
          } catch (e) {
            error = e.message
          }
        }
        submissions.set(token, { token, source, tools, initial, error })
      }
      assert.equal(submissions.get(token).source, source)
      assert.equal(submissions.get(token).tools, tools)
      return token
    }
    for (const row of lines) {
      assert.equal(row.text, text)
      const token = emitted(row) ? add(row.source, row.tools) : null
      aliases[row.arm] = { token, direct: !!token && direct(row), failed: row.failed }
    }
    const { picks, candidates, other } = index.get(id)
    for (const arm of ['records', 'flow228', 'flow2m']) {
      const r = other[arm],
        token = r.source ? add(r.source, null) : null
      aliases[arm] = { token, direct: !!token, failed: r.status === 'error' }
    }
    assert(candidates.length <= 4)
    const pool = candidates.map((c) => {
      assert.equal(lower(c.packet).source, c.source)
      return add(c.source, null)
    })
    for (const arm of ['rule', 'suffix', 'linear']) {
      const pick = picks[arm]
      assert(
        pick === null ? !pool.length : Number.isInteger(pick) && pick >= 0 && pick < pool.length
      )
      const token = pool[pick] ?? null
      aliases[arm] = { token, direct: !!token, failed: false }
    }
    const lab = lines.find((x) => x.arm === 'lab')
    const packet = packetOf(lab)
    const chosen = packet ? pool.indexOf(aliases.lab.token) : -1
    key[id] = { aliases, pool, chosen, packet }
    if (submissions.size) {
      work.push({
        ...task,
        submissions: [...submissions.values()].sort((a, b) => a.token.localeCompare(b.token, 'en')),
      })
    }
  }
  return { work, key }
}
if (import.meta.main) {
  const [tasks, trace, ablation, out] = process.argv.slice(2)
  const [meta, ...rows] = lines(trace),
    control = read(ablation)
  assert.equal(meta.inputHash, control.inputHash)
  const { work, key } = mask(read(tasks), rows, control)
  writeFileSync(join(out, 'key.json'), JSON.stringify(key, null, 2) + '\n', { flag: 'wx' })
  writeFileSync(join(out, 'review.jsonl'), work.map((t) => JSON.stringify(t) + '\n').join(''), {
    flag: 'wx',
  })
  console.log({
    questions: work.length,
    submissions: work.reduce((s, t) => s + t.submissions.length, 0),
  })
}

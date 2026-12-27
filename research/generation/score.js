import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { createMachine } from '../../public/index.js'
import { instructions, programStream } from '../../program-model.js'
import { median } from '../metrics.js'
import { passes } from './probe.js'

export async function jsonl(file) {
  return (await readFile(file, 'utf8')).trim().split('\n').map(JSON.parse)
}
export const hash = (s) => createHash('sha256').update(s).digest('hex')
export async function grade(row, options, record = () => {}) {
  const { id, firstMs, doneMs, status, linesMs, text } = row
  assert.ok(['interrupted', 'ok'].includes(status) && typeof text === 'string')
  assert.ok(doneMs >= 0 && (firstMs == null || (firstMs >= 0 && firstMs <= doneMs)))
  const lines = text.match(/[^\n]*\n|[^\n]+$/g) ?? []
  assert.equal(lines.length, linesMs.length)
  for (const [i, x] of linesMs.entries()) {
    assert.ok(x >= firstMs && x <= doneMs && (!i || x >= linesMs[i - 1]))
  }
  let line = 0,
    ready = null,
    useful = null,
    final = null,
    finish = false
  async function* chunks() {
    for (const s of lines) {
      line++
      yield s
    }
    if (status !== 'ok') throw new Error('Incomplete transport')
  }
  try {
    for await (const { source } of programStream(chunks(), options)) {
      record(linesMs[line - 1], source)
      const view = createMachine(source).view
      const ctl = view.some(
        (v) =>
          (v.interactive &&
            v.enabled !== false &&
            (v.kind === 'button' || v.kind === 'draw' || v.value?.length > 0)) ||
          ['num', 'slider', 'choice', 'check', 'text'].includes(v.kind)
      )
      if (ctl && ready === null) ready = linesMs[line - 1]
      if (ctl && useful === null && passes(id, source)) useful = linesMs[line - 1]
      final = source
    }
    finish = true
  } catch {
    // A prefix is visible, but finishing a broken stream rolls it back.
  }
  return {
    id,
    firstMs,
    ready,
    useful,
    doneMs,
    finish,
    pass: finish && passes(id, final),
    interrupted: status !== 'ok',
  }
}

export async function assess(file, prompts, prefix = instructions, options = {}) {
  const [metadata, ...rows] = await jsonl(file)
  assert.equal(metadata.instructionHash, hash(prefix), 'Instruction mismatch')
  assert.ok(metadata.cached > 0 && metadata.threads >= 1 && metadata.loadMs > 0)
  if (prompts)
    assert.deepEqual(
      rows.map((r) => r.id),
      prompts.map((p) => p.id)
    )
  const scores = []
  for (const row of rows) scores.push(await grade(row, options))
  const accepted = scores.filter((r) => r.pass)
  const med = (key, input = scores) => {
    const value = median(input.map((r) => r[key]))
    return value === null ? null : +value.toFixed(1)
  }
  return {
    metadata,
    scores,
    summary: {
      n: scores.length,
      interrupted: scores.filter((r) => r.interrupted).length,
      anyControl: scores.filter((r) => r.ready !== null).length,
      accepted: scores.filter((r) => r.finish).length,
      anyPassingPrefix: scores.filter((r) => r.useful !== null).length,
      passes: accepted.length,
      firstText: med('firstMs'),
      firstControl: med('ready'),
      firstCorrect: med('useful', accepted),
      done: med('doneMs'),
      doneCorrect: med('doneMs', accepted),
    },
  }
}

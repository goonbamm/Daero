// Read the generated query off the captured UI, never by asking the installed
// planner what it would have produced. This lets old standalone builds compete.
import { isDeepStrictEqual } from 'node:util'
import { controls, mismatch, probes } from '../fields/check.js'
import { align } from '../fields/voice-check.js'
import { validQuery } from '../fields/parse.js'

const ops = { 건수: 'count', 조회: 'list', 평균: 'mean', 합계: 'sum', 최솟값: 'min', 최댓값: 'max' }
const signs = { 일치: '=', 초과: '>', 미만: '<', 이상: '>=', 이하: '<=' }
const fmt = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 8 })

export function prepare({ query, request }, screen) {
  if (!validQuery(query)) return { reason: 'invalid reference' }
  if (screen?.text !== request || screen.route === '이전 질문의 결과') return { reason: 'stale' }
  if (!screen.output || !screen.buttons.includes('기록') || !screen.fields.every((f) => f.visible))
    return { reason: 'controls' }
  const [heading, target = null] = (screen.title ?? '').split(' · ')
  if (!Object.hasOwn(ops, heading)) return { reason: 'other app' }
  const where = []
  for (const { label, value } of screen.fields) {
    const [key, ...parts] = (label ?? '').split('_')
    if (Object.hasOwn(signs, key))
      where.push({ column: parts.join(' '), cmp: signs[key], value: String(value) })
  }
  const actual = { op: ops[heading], target, where }
  const aligned = align(query, actual)
  const reason = mismatch(aligned, actual)
  if (reason) return { reason }
  try {
    return { bindings: controls(aligned, screen.fields, true), plan: probes(aligned) }
  } catch {
    return { reason: 'defaults' }
  }
}

export function gradeRecord(question, row) {
  const fail = (reason, passed = 0) => ({ reason, passed, firstEffect: null })
  if (row.errors.length) return fail('runtime')
  const { reason, plan } = prepare(question, row.screen)
  if (reason) return fail(reason)
  if (!row.source?.startsWith('app ' + row.screen.title + '\n')) return fail('source')
  if (row.trace.length !== plan.length) return fail('incomplete')
  for (const [i, { answer, length }] of plan.entries()) {
    const expected = typeof answer === 'number' ? fmt.format(answer) : answer
    if (!isDeepStrictEqual(expected, row.trace[i].answer)) return fail('answer', i)
    if (row.trace[i].length !== length) return fail('history', i)
  }
  return { reason: null, passed: plan.length, firstEffect: row.trace[1].ms }
}

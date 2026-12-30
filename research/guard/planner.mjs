import { accepted, createParallel } from '../parallel/planner.mjs'
import { decide } from '../execute/planner.mjs'
import { interactive } from '../execute/interactive.mjs'
import weights from '../execute/weights.json' with { type: 'json' }
import { signals, names } from '../execute/signals.mjs'
import { render } from '../execute/compile.mjs'
import { encode } from '../relations/codec.js'
import { lower } from '../relations/lower.js'
import { createMachine } from '../../public/program.js'
import { requirements } from './requirements.mjs'
import { inspectPacket } from './verify.mjs'

// Repair is bounded to one proposal. Use the existing compiler for fields,
// arithmetic, reduction and mutations, adding a conjunction before reduction.
// The verifier is separately written and does not compare with a rendered oracle.
export function repair(text, c) {
  const y = {
    key: c.key ? '1' : '0',
    numbers: String(c.numbers),
    flag: c.flag ? '1' : '0',
    write: c.write,
    group: c.group ? '1' : '0',
    map: c.map,
    reduce: c.reduce,
    filter: 'none',
  }
  const labels = names(signals(text), y)
  if (c.operands.length) labels.nums = c.operands
  if (c.groupName) labels.key = c.groupName
  if (c.flag) labels.flag = c.flag + '여부'
  const p = render(y, 0, labels)
  if (!c.flag && !c.bound.length) return p
  const rows = p.slots
  const at = rows.findIndex(([op]) => op === c.write)
  const first = rows.findIndex(
    ([op], i) => i > at && /^(g[A-Z]|sum|mean|count|high|low|list|table|show)/.test(op)
  )
  const slots = rows.slice(0, first)
  const add = (...s) => slots.push(s) - 1
  const value = c.map === 'x' ? slots.findIndex(([op]) => op === 'num') : first - 1
  const clauses = []
  if (c.flag) {
    const index = slots.findIndex(([op]) => op === 'check')
    clauses.push(c.polarity === 'no' ? add('not', '', index) : index)
  }
  for (const { op, n } of c.bound) clauses.push(add(op, '', value, add('const', '', n)))
  const condition = clauses.reduce((i, j) => add(c.logic, '', i, j))
  const where = add('where', '', at, condition)
  const shift = slots.length - first
  for (const [op, label, ...args] of rows.slice(first)) {
    // The edit/delete controls operate on the complete collection.
    const control = op === 'edit' || op === 'remove'
    add(op, label, ...args.map((i) => (i === at && !control ? where : i < first ? i : i + shift)))
  }
  const packet = encode(p.packet.title, slots)
  return { packet, source: lower(packet).source }
}

const localAction =
  /버튼|클릭|누를|눌러|타이머|스톱워치|주사위|랜덤|무작위|추첨|뽑아|뽑기|투표|점수판|카운터|체크리스트|준비물|할일|대기열|팀나누|순서섞|글자수|문자수|할인율|출석부/
function make(verify) {
  const parallel = createParallel()
  const inspect = (text, base = []) => {
    const checks = []
    const answer = (path, specs, contract) => ({ path, specs, contract, checks })
    if (!accepted(text)) return answer('blocked', null, { scope: 'blocked' })
    const contract = requirements(text)
    const fallback = () => answer('parallel', parallel(text, base), contract)
    if (contract.scope === 'external') return answer('external', null, contract)
    if (contract.scope !== 'record' && localAction.test(text.replace(/\s/g, ''))) {
      const specs = interactive(text)
      if (specs) return answer('interactive', specs, { scope: 'interactive' })
    }
    if (contract.scope !== 'record') return fallback()
    function attempt(candidate, makePacket) {
      try {
        const plan = makePacket()
        if (!plan) {
          checks.push({ candidate, issues: ['no-candidate'] })
          return
        }
        const issues = verify ? inspectPacket(plan.packet, contract) : []
        checks.push({ candidate, issues })
        if (issues.length) return
        createMachine(plan.source)
        return answer(
          verify ? candidate : 'unchecked',
          [{ type: 'program', source: plan.source }],
          contract
        )
      } catch (e) {
        if (!(e instanceof SyntaxError || e instanceof RangeError)) throw e
        checks.push({ candidate, issues: ['invalid-program'] })
      }
    }
    const first = attempt('B', () => decide(text, weights))
    if (first) return first
    if (verify) {
      const changed = attempt('repair', () => repair(text, contract))
      if (changed) return changed
      return answer('unverified', null, contract)
    }
    return fallback()
  }
  const planner = (text, base) => inspect(text, base).specs
  planner.inspect = inspect
  planner.guard = parallel.guard
  return planner
}
export const createGuard = () => make(true)
export const createUnchecked = () => make(false)

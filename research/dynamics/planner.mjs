import { createNodes } from '../nodes/planner.mjs'
import { generate } from './network.mjs'
import { accepted } from '../parallel/planner.mjs'
import { createMachine } from '../../public/program.js'
import { valid } from '../../public/schema.js'
function check(x) {
  if (!x) throw new TypeError('graph')
}
function literal(n) {
  check(Number.isSafeInteger(n) && n >= 0 && n <= 1e10)
  return String(n)
}
export function compile(graph) {
  const groups = Map.groupBy(graph, (n) => n.group ?? 0)
  check(groups.size > 0 && groups.size <= 12)
  const title = graph.find((n) => n.op === 'state')?.label
  check(/^[가-힣A-Za-z0-9 ]{1,24}$/.test(title))
  const lines = ['app ' + title + ' 관리']
  for (const [index, part] of [...groups.values()].entries()) {
    const prefix = groups.size === 1 ? '' : '항목' + String.fromCharCode(65 + index)
    const mapped = part.map((n) => ({ ...n, label: prefix + n.label }))
    lines.push(...block(mapped, index))
  }
  const source = lines.join('\n')
  const specs = [{ type: 'program', source }]
  check(valid(specs))
  createMachine(source)
  return specs
}
function block(graph, index) {
  const regs = { main: '_a' + index, aux: '_b' + index },
    states = new Set(),
    lines = [],
    views = [],
    labels = new Set()
  let field
  for (const n of graph) {
    check(
      typeof n.label === 'string' &&
        /^[가-힣A-Za-z0-9 ]{1,24}$/.test(n.label) &&
        !labels.has(n.label)
    )
    labels.add(n.label)
    if (n.op === 'state') {
      check(Object.hasOwn(regs, n.target) && !states.has(n.target))
      states.add(n.target)
      lines.push('state ' + regs[n.target] + ' = ' + literal(n.value ?? 0))
      views.push('show ' + n.label + ' = ' + regs[n.target])
    }
    if (n.op === 'input') {
      check(!field && /^[가-힣A-Z]+$/.test(n.label))
      field = n.label
      lines.push('num ' + field + ' = 1')
    }
  }
  check(states.has('main'))
  for (const n of graph) {
    const { op, target, source, guard, label } = n
    if (['state', 'input'].includes(op)) continue
    check(target === 'both' ? states.size === 2 : states.has(target))
    const t = regs[target]
    if (op === 'room' || op === 'reached') {
      check(t)
      const v = literal(n.value)
      views.push(
        'show ' +
          label +
          ' = ' +
          (op === 'room' ? v + '-' + t : '(' + t + '>=' + v + '?"달성":"진행 중")')
      )
    } else if (op === 'reset') {
      lines.push(
        'button ' +
          label +
          ' => ' +
          (target === 'both' ? [regs.main, regs.aux] : [t]).map((x) => x + '=0').join('; ')
      )
    } else {
      check(['one', 'field', 'cost'].includes(source))
      const amount = source === 'one' ? '1' : source === 'field' ? field : literal(n.value)
      check(amount && ['floor', 'cap', 'none'].includes(guard))
      const cond = source === 'field' ? [field + '>0', 'floor(' + field + ')==' + field] : []
      if (guard === 'floor') cond.push((t || regs.main) + '>=' + amount)
      if (guard === 'cap') {
        check(t)
        cond.push(t + '+' + amount + '<=' + literal(n.value))
      }
      const prefix = 'button ' + label + (cond.length ? ' if ' + cond.join('&&') : '') + ' => '
      if (op === 'transfer') {
        check(target === 'both')
        lines.push(prefix + regs.main + '-=' + amount + '; ' + regs.aux + '+=' + amount)
      } else {
        check(t && ['inc', 'dec'].includes(op))
        lines.push(prefix + t + (op === 'inc' ? '+=' : '-=') + amount)
      }
    }
  }
  return [...lines, ...views]
}
const nums = { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 열: 10 }
const number = (m) => (m ? (nums[m[1]] || Number(m[1])) * ({ 만: 10000, 천: 1000 }[m[2]] || 1) : 0)
export function mentions(text) {
  const s = text.replace(/\s/g, '').replace(/(\d),(?=\d{3})/g, '$1')
  if (
    /별로|마다.*적어|마다.*남지|[가-힣]마다.*누적|[가-힣]마다.*비용|이름|목록|각각|누구|일자|날짜|평균|금리|대기열|사람별|고객별|상품별|품목별|투표|성공률|항목별/.test(
      s
    )
  )
    return
  const cap = number(
    s.match(
      /(?:정원|최대|한도|상한|총|목표|좌석|한정)(?:은|는|이|가|인원은|수는)?(\d+|열)(만|천)?/
    ) ||
      s.match(
        /(\d+)(만|천)?(?:명|석|개|대|원|점)(?:까지만|까지|을넘|를넘|이넘|정원|제한|이상되|이상은)/
      )
  )
  const reward =
    /쿠폰|스탬프|도장|무료|교환/.test(s) &&
    number(s.match(/(\d+|열|다섯)(만|천)?(?:잔|번|장|회|개|점|칸)/))
  const initial = number(
    s.match(/(?:초기|시작|처음|기본)(?:값|재고|잔액)?(?:은|는|에|이|가)?(\d+)(만|천)?/) ||
      s.match(/(\d+)(만|천)?(?:원|명|개)?(?:에서|으로|로)시작/)
  )
  const stock = /재고|입고|출고|창고|비품|재료/.test(s)
  const people = /입장|퇴장|인원|정원|좌석|입실|퇴실|주차|입차|출차|탑승|하차/.test(s)
  const money = /금액|잔액|입금|출금|용돈|지갑|통장|예산|지출|저축/.test(s)
  const transfer = /이체|옮기기|옮길|옮기고/.test(s)
  if (
    !reward &&
    !transfer &&
    !(people && cap) &&
    !(
      (stock || money) &&
      /부족|막아|못하|없으|음수|초과|이하로|모자|이상은|넘지|많이|없게|넘으|금지|한도|거절|떨어지/.test(
        s
      )
    )
  )
    return
  const events = []
  const add = (word, label, value) =>
    events.push({ word, label, ...(value !== undefined ? { value } : {}) })
  const field =
    !reward &&
    (!people || /인원수|여러명|몇명씩|숫자를|인원을입력/.test(s)) &&
    !/하나씩|한개씩|한번에한/.test(s)
  add(
    reward ? '누적' : people ? '인원' : money ? '잔액' : '재고',
    reward ? '스탬프' : people ? '현재 인원' : money ? '잔액' : '재고',
    initial
  )
  if (field) add(money ? '금액' : '수량', money ? '금액' : people ? '인원' : '수량')
  const bound = cap && !reward && !/목표/.test(s)
  if (bound) add('정원', '한도')
  if (!reward || /취소|빼기/.test(s)) add('부족', '보호')
  if (reward || !initial || /입금|충전|입고|추가|보충|입장|입실/.test(s))
    add('입고', reward ? '적립' : people ? '입장' : money ? '입금' : '입고', cap)
  if (!reward || /취소|빼기/.test(s))
    add('출고', reward ? '취소' : people ? '퇴장' : money ? '출금' : '출고')
  if (reward) {
    const costs = [
      ...new Set(
        [...s.matchAll(/(\d+)(?:잔|번|장|회|개|점|칸)/g)]
          .map((m) => +m[1])
          .filter((v) => v >= reward)
      ),
    ]
    for (const cost of costs.length ? costs : [reward])
      add('교환', costs.length > 1 ? cost + '개 교환' : '교환', cost)
  }
  if (bound) add('빈자리', people ? '남은 자리' : '남은 한도', cap)
  if (reward || (cap && !bound)) add('달성', '목표 상태', reward || cap)
  if (transfer) {
    add('보조', '옮긴 양', 0)
    add('이체', '이체')
  }
  if (/초기화|리셋|비우기/.test(s)) add('리셋', '전체 비우기')
  return events
}
export function createDynamics() {
  const old = createNodes()
  function inspect(text, base = []) {
    const cues =
      accepted(text) &&
      text.length <= 256 &&
      text
        .split(/[;；\n]+/)
        .filter((x) => x.trim())
        .map(mentions)
    if (cues && cues.every(Boolean))
      try {
        const graph = cues.flatMap((events, group) =>
          generate(events).map((n) => ({ ...n, group }))
        )
        return { path: 'dynamics', graph, specs: compile(graph) }
      } catch (e) {
        if (!(e instanceof TypeError || e instanceof RangeError)) throw e
      }
    return { path: 'nodes', specs: old(text, base) }
  }
  const p = (t, b) => inspect(t, b).specs
  p.inspect = inspect
  p.guard = old.guard
  return p
}

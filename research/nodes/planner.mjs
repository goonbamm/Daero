import { createEdges } from '../edges/planner.mjs'
import { accepted } from '../parallel/planner.mjs'
import { createMachine } from '../../public/program.js'
import { valid } from '../../public/schema.js'
import { generate } from './network.mjs'
import model from './model.json' with { type: 'json' }

const pairs = [
  ['성공', '실패'],
  ['찬성', '반대'],
  ['정답', '오답'],
  ['명중', '빗나감'],
  ['승리', '패배'],
  ['득점', '실점'],
  ['앞면', '뒷면'],
  ['합격', '불합격'],
  ['넣은', '놓친'],
]
const assert = (x) => {
  if (!x) throw new TypeError('incompatible nodes')
}
export function scan(text) {
  const s = text.replace(/\s/g, '')
  if (/평균|최대|최소|별로|교체|초과|이하|미만|이상|타이머|날짜|자동으로보내/.test(s)) return
  const pair = pairs.find(([x, y]) => s.includes(x) && s.includes(y.slice(0, 2)))
  const match = model.words.map((ws) => ws.find((x) => s.includes(x)))
  if (
    !pair &&
    !(match[5] && (match[6] || match[9])) &&
    !(match[10] || (match[13] && (match[14] || match[11] || match[15] || (match[12] && match[9]))))
  )
    return
  if (!pair && match[11] && match[13] && !match[10]) match[10] = '대기열'
  if (!pair && match[10] && !match[11]) match[11] = '호출'
  if (pair) {
    match[0] = pair[0]
    match[1] = pair[1].slice(0, 2)
    if (/률|율|비중|%/.test(s) && !match[2]) match[2] = '비율'
  }
  if (!pair && match[5] && /돈|원씩|몇개씩/.test(s) && !match[7] && !/\d+원/.test(s))
    match[7] = '금액'
  if (!pair && match[5] && /\d+씩/.test(s) && !s.includes('1씩')) return
  if (!match[10] && !match[13] && /실행취소|되돌|무르|취소/.test(s)) {
    match[12] = match[16] = null
  }
  return { tokens: match.filter(Boolean), pair }
}

export function compile(nodes, pair) {
  const by = Object.fromEntries(nodes.map((n) => [n.id, n]))
  assert(nodes.length === Object.keys(by).length && by.a && by.primary)
  const list = by.a.op === 'list'
  const lines = ['app ' + (list ? '목록 관리' : by.b ? '결과 기록' : '수량 관리')]
  const names = { a: '_a', b: '_b', input: by.input?.op === 'num' ? '수량' : '이름', one: '1' }
  const view = []
  const zero = list ? '[]' : '0'
  const labels = pair || ['성공', '실패']
  assert(pairs.includes(labels) || !pair)
  for (const { id, op, target, source } of nodes) {
    const t = names[target],
      v = names[source]
    if (id === 'input' || id === 'a' || id === 'b') {
      assert(target === 'none' && source === 'none')
      if (id === 'input') {
        assert(['text', 'num'].includes(op))
        lines.push(op + ' ' + names.input + ' = ' + (op === 'num' ? '1' : '""'))
      } else {
        assert(op === 'scalar' || (id === 'a' && op === 'list'))
        lines.push('state ' + names[id] + ' = ' + (op === 'list' ? '[]' : '0'))
      }
      continue
    }
    assert(target === 'a' || ((target === 'b' || target === 'both') && by.b))
    if (op === 'add' || op === 'sub') {
      assert(!list && (source === 'one' || (source === 'input' && by.input?.op === 'num')))
      const label = by.b ? labels[target === 'a' ? 0 : 1] : op === 'add' ? '더하기' : '빼기'
      lines.push(
        'button ' +
          label +
          (source === 'input' ? ' if 수량>=0' : '') +
          ' => ' +
          t +
          (op === 'add' ? '+=' : '-=') +
          v
      )
      continue
    }
    if (op === 'push' || op === 'unique') {
      assert(list && target === 'a' && source === 'input' && by.input?.op === 'text')
      lines.push(
        'button 추가 if trim(이름)!=""&&len(_a)<100' +
          (op === 'unique' ? '&&!includes(_a,trim(이름))' : '') +
          ' => _a=append(_a,trim(이름)); 이름=""'
      )
      continue
    }
    assert(source === 'none')
    if (op === 'clear') {
      assert(target === 'a' || target === 'both')
      lines.push(
        'button 전체 비우기 => _a=' +
          zero +
          (target === 'both' ? '; _b=0' : '') +
          (by.take ? '; _chosen=""' : '')
      )
    } else if (['rate', 'sum', 'gap'].includes(op)) {
      assert(!list && target === 'both')
      view.push(
        'show ' +
          {
            sum: '합계 = _a+_b',
            gap: '차이 = abs(_a-_b)',
            rate: labels[0] + ' 비율(%) = (_a+_b)==0?0:100*_a/(_a+_b)',
          }[op]
      )
    } else {
      assert(target === 'a' && list)
      if (op === 'draw' || op === 'shift') {
        lines.push(
          'state _chosen = ""',
          'button ' +
            (op === 'draw' ? '추첨' : '호출') +
            ' if len(_a)>0 => _chosen=' +
            (op === 'draw' ? 'pick(_a)' : '_a[0]; _a=remove(_a,0)')
        )
        view.push('show 선택 = _chosen')
      } else if (op === 'remove') view.push('list 눌러서 삭제 = _a => _a=remove(_a,i)')
      else if (op === 'first') view.push('show 다음 = len(_a)?_a[0]:""')
      else if (op === 'count') view.push('show 인원 = len(_a)')
      else assert(false)
    }
  }
  if (!list)
    view.unshift(
      ...(by.b
        ? ['show ' + labels[0] + ' 수 = _a', 'show ' + labels[1] + ' 수 = _b']
        : ['show 현재 수량 = _a'])
    )
  else if (!by.delete) view.push('list 목록 = _a')
  const source = [...lines, ...view].join('\n'),
    specs = [{ type: 'program', source }]
  assert(valid(specs))
  createMachine(source)
  return specs
}
export function createNodes() {
  const old = createEdges()
  function inspect(text, base = []) {
    const info = accepted(text) && text.length <= 256 && scan(text)
    if (info)
      try {
        const nodes = generate(info.tokens)
        return { ...info, nodes, path: 'nodes', specs: compile(nodes, info.pair) }
      } catch (err) {
        if (!(err instanceof TypeError || err instanceof RangeError)) throw err
      }
    return { path: 'edges', specs: old(text, base) }
  }
  const p = (t, b) => inspect(t, b).specs
  p.inspect = inspect
  p.guard = old.guard
  return p
}

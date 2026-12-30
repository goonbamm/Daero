import { network } from './network.mjs'
import weights from './weights.json' with { type: 'json' }
import vocab from './vocab.json' with { type: 'json' }
const { lex, particles, ops, binary, actions, comparison } = vocab
const model = network(weights)
// Surface variants unseen by the synthetic generator. Map only to encoder features.
// Values shown to the user always stay spans from the request.
const variants = [
  '더한값 합쳐서 합치고 합산한 합산해서 합해서 합하고 합쳐줘 더하면 더해줘 더한뒤 합산하고 합친값 총합계',
  '빼고서 빼면 빼주고 뺀뒤 빼준다 뺄 차감한 제외하고',
  '곱한뒤 곱해보고 곱하면 곱해주고',
  '나눠주고 나눈뒤 나누면 나눠본 균등하게',
  '평균내 평균내고 평균내서',
  '',
  '',
  '',
  '이상일때 넘거나같으면 이상인 도달할',
  '넘어가면 넘어설 초과할 초과하는 초과시 넘었을 넘을때 넘어가거나',
  '',
  '미만인 낮으면 떨어지면',
  '추가하고 늘려줘 올릴 올려주고 추가하는 증가하는 늘어나고 올라가고 증가하고',
  '감소하고 빼는 내려 낮추고 감소하는 내려가고 줄어들고 줄일',
  '초기화하는 초기화할 초기화해 되돌리는',
  '',
  '',
  '시작해서 시작하고 시작하는 시작해 출발',
  '입력해 입력해두고 적어 입력한 입력하는 입력받고 입력해놓고 입력받아서 넣어 쓰면',
  '누를때 누를때마다 버튼이 누르고',
  '싶어요 싶습니다 해주세요 주세요 뒤 다음 또는 자동으로 걸 보이게 비교 내가 걸로 계속 이상할 때마다 결과를 계산해서 표시해줘 확인하고 알려주는 띄워줘 표시하는 알려주고 알려주는 만들어주세요',
]
const extra = new Map(variants.flatMap((s, i) => s.split(' ').map((w) => [w, i + 3])))
const kind = (w) => (Object.hasOwn(lex, w) ? lex[w] : extra.get(w))
export function tokenize(text) {
  const out = []
  for (const match of text.matchAll(/\d+(?:\.\d+)?|[가-힣a-zA-Z_]+|[.,!?%<>≤≥]/gu)) {
    let w = match[0],
      tail = 0
    if (!kind(w) && /^[가-힣]/.test(w)) {
      const j = particles.findIndex((p) => w.length > p.length && w.endsWith(p))
      if (j >= 0) {
        w = w.slice(0, -particles[j].length)
        tail = j + 1
      }
    }
    const type = /^\d/.test(w) ? 1 : /^[.,!?]$/.test(w) ? 2 : (kind(w) ?? 0)
    out.push({ value: w, offset: match.index, type, tail })
    if (out.length === 96) break
  }
  return out
}
export function graph(words) {
  if (!words.length) return []
  const { tags, scores } = model(words.map((w) => [w.type, w.tail]))
  const nums = [],
    states = [],
    values = [],
    out = []
  for (let i = 0; i < words.length; i++) {
    const op = ops[tags[i]],
      { value, offset, type } = words[i]
    if (op === 'skip') continue
    function best(k, ids, optional = false) {
      let a = -1,
        score = optional ? scores[i][k][0] : -Infinity
      for (const j of ids)
        if (scores[i][k][j + 1] > score) {
          score = scores[i][k][j + 1]
          a = j
        }
      return a
    }
    let a = -1,
      b = -1
    if (op === 'num') {
      if (type !== 1) continue
      nums.push(i)
    } else if (['field', 'init', 'state', 'start'].includes(op)) {
      if (!/^[가-힣a-zA-Z_]+$/.test(value)) continue
      if (op === 'init' || op === 'start') {
        a = best(
          0,
          words.flatMap((w, j) => (j > i && ops[tags[j]] === 'num' && w.type === 1 ? [j] : []))
        )
        if (a < 0) continue
      }
      if (op === 'state' || op === 'start') states.push(i)
    } else if (actions[op]) {
      a = best(0, states)
      if (a < 0) continue
      if (op !== 'reset') b = best(1, nums, true)
    } else {
      a = best(0, values)
      b = best(
        1,
        values.filter((j) => j !== a)
      )
      if (a < 0 || b < 0) continue
    }
    if (!actions[op] && !comparison[op]) values.push(i)
    out.push({ id: i, op, value, offset, inputs: [a, b].filter((j) => j >= 0) })
  }
  // Keep reachable operands. Fold only identical effects on the same state.
  const kept = new Set(),
    seen = new Set()
  for (const n of out.slice().reverse()) {
    if (actions[n.op]) {
      const [a, b] = n.inputs,
        key = [a, n.op, b == null ? '1' : words[b].value].join(':')
      if (seen.has(key)) continue
      seen.add(key)
    } else if (!binary[n.op] && !comparison[n.op] && !kept.has(n.id)) continue
    kept.add(n.id)
    for (const id of n.inputs) kept.add(id)
  }
  return out.filter((n) => kept.has(n.id))
}
export function lower(nodes) {
  const used = new Set(['it', 'i', 'px', 'py', 'col', 'row', 'acc', 'pi', 'if', 'true', 'false']),
    v = [],
    defaults = new Map(),
    lines = [],
    titles = []
  function unique(label) {
    const root = label.slice(0, 24)
    let name = root,
      k = 1
    while (used.has(name)) name = root + ++k
    used.add(name)
    return name
  }
  for (const n of nodes) if (n.op === 'num') v[n.id] = n.value.replace(/^0+(?=\d)/, '')
  for (const { id, op, value, inputs } of nodes) {
    if (op === 'num') continue
    const [a, b] = inputs.map((j) => v[j])
    if (actions[op]) {
      const expr =
        op === 'reset' ? '=' + defaults.get(a) : (op === 'inc' ? '+=' : '-=') + (b ?? '1')
      lines.push('!' + unique(a + actions[op]) + ' =>' + a + expr)
    } else if (comparison[op]) {
      const sign = comparison[op]
      lines.push('~' + a + sign + b + ' => "' + a + ' ' + sign + ' ' + b + ' · 조건 충족"')
    } else if (binary[op]) {
      const [label, expr] = binary[op],
        name = (v[id] = unique(label))
      lines.push(
        ':' + name + '=' + expr.replace(/[AB]/g, (c) => (c === 'A' ? a : b)),
        '>' + name + '=' + name
      )
    } else {
      const name = (v[id] = unique(value))
      titles.push(name)
      defaults.set(name, a ?? '0')
      const state = op === 'state' || op === 'start'
      lines.push((state ? '$' : '?') + name + '=' + (a ?? '0'))
      if (state) lines.push('>' + name + '=' + name)
    }
  }
  return titles.length ? [titles.slice(0, 3).join(' · ').slice(0, 46), ...lines].join('\n') : ''
}
export function predict(text) {
  const nodes = graph(tokenize(text))
  return { text, graph: nodes, src: lower(nodes) }
}

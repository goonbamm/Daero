import { createMachine } from './program.js'
import { readable } from './program-view.js'
import { describeQuery } from './query.js'
import { proposalFor } from './schema.js'
import { el } from './widgets.js'

const number = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 8 })
const value = (v) =>
  typeof v === 'number'
    ? number.format(v)
    : typeof v === 'boolean'
      ? v
        ? '켜짐'
        : '꺼짐'
      : String(v)
const names = (fields) => fields.map((f) => readable(f.label)).join(', ')

function row(parent, label, text) {
  if (text) parent.append(el('dt', '', label), el('dd', '', text))
}

function source(parent, title, text) {
  const detail = el('details')
  const code = el('pre')
  code.append(el('code', '', text))
  detail.append(el('summary', '', title), code)
  parent.append(detail)
}

function configure(spec, inputs, actions, results) {
  const minutes = (n) => (n % 60 === 0 ? n / 60 + '분' : n + '초')
  switch (spec.type) {
    case 'timer':
      row(inputs, '시간', '집중 ' + minutes(spec.seconds) + ' · 휴식 ' + minutes(spec.rest))
      row(actions, '타이머', '집중과 휴식 중 하나를 선택하고 시작하면 남은 시간이 줄어듭니다.')
      row(results, '시간 표시', '남은 분과 초, 시작과 일시정지 버튼')
      break
    case 'split':
      row(
        inputs,
        '총액',
        typeof spec.amount === 'number' ? value(spec.amount) + '원' : spec.amount.sum + ' 합계'
      )
      row(inputs, '인원', spec.people + '명')
      row(actions, '정산', '총액을 인원수로 나눈 다음 남는 금액을 1원씩 배분합니다.')
      row(results, '금액 표시', '한 사람이 낼 금액과 나머지 금액의 분배 방법')
      break
    case 'counter':
      row(inputs, '목표', value(spec.goal))
      row(actions, '카운터', '버튼을 누를 때마다 1씩 더하거나 뺍니다.')
      row(results, '진행률', '현재 횟수와 목표 횟수')
      break
    case 'calculator':
      row(inputs, '계산기', spec.title)
      row(actions, '계산식', spec.formula)
      row(results, '계산 결과', '숫자를 바꾸면 새 값으로 다시 계산합니다.')
      break
    case 'tracker':
      row(inputs, '기록 항목', names(spec.fields))
      row(actions, '기록장', '입력한 값을 한 줄씩 추가하거나 삭제합니다.')
      row(results, '표', spec.title)
      break
    case 'checklist':
      row(inputs, '할 일', spec.items.join(', ') || '빈 목록')
      row(actions, '체크리스트', '항목을 추가하고 완료 여부를 표시합니다.')
      row(results, '목록', '할 일과 완료 표시')
      break
    case 'notes':
      row(inputs, '메모', '내용을 직접 입력합니다.')
      row(actions, '메모장', '입력한 문장을 이 탭에서 편집합니다.')
      row(results, '편집 영역', '메모 내용')
      break
  }
}

const operations = {
  sum: '합계',
  mean: '평균',
  min: '최솟값',
  max: '최댓값',
  count: '기록 수',
  list: '목록',
}

// A where clause belongs to raw observations even when serialized at the
// end of the outline. Explain simple aggregates in actual evaluation order.
function explainOutline(actions, design) {
  const steps = design.outline
    .split(' | ')
    .slice(1)
    .map((s) => s.split(' '))
  if (
    steps.length &&
    steps.every(([op]) => ['where', 'by', 'mean', 'min', 'max', 'sum', 'count'].includes(op))
  ) {
    for (const [op, field, cmp, , ...initial] of steps)
      if (op === 'where') row(actions, '먼저 거르기', [readable(field), cmp, ...initial].join(' '))
    const by = steps.find(([op]) => op === 'by')
    if (by) row(actions, '묶는 기준', by.slice(1).map(readable).join(', '))
    const metrics = steps
      .filter(([op]) => operations[op])
      .map(([op, field]) => (field ? readable(field) + ' ' + operations[op] : operations[op]))
    row(actions, by ? '그룹별 계산' : '계산', metrics.join(', '))
  } else {
    row(actions, '계산 규칙', describeQuery(design).descriptions.join(' '))
  }
}

// Use the checked program's initial state, never the user's live or historical rows.
function program(spec, design, inputs, actions, results) {
  const view = createMachine(spec.source).view
  const fields = view.filter((f) => ['num', 'text', 'check', 'choice', 'slider'].includes(f.kind))
  const buttons = view.filter((f) => f.kind === 'button')
  for (const f of fields) {
    const kind = {
      date: '날짜',
      time: '시각',
      text: '글자',
      num: '숫자',
      check: '체크',
      choice: '선택',
      slider: '범위',
    }[f.format ?? f.kind]
    const initial = f.value === '' ? kind : kind + ' · ' + value(f.value)
    row(inputs, readable(f.label), initial + (design?.examples.includes(f.label) ? ' (예시)' : ''))
  }
  if (design?.query) {
    const { where, op, target } = design.query
    row(
      actions,
      '조회 조건',
      where.map((w) => [w.column, w.cmp, w.value].join(' ')).join(' 그리고 ')
    )
    row(actions, '집계 방식', [target, operations[op]].filter(Boolean).join(' '))
  }
  if (design?.outline) explainOutline(actions, design)
  // Show an actual calculation when the series uses the checked pace rule.
  const pace = spec.source.match(/^show (.+?) = (\S+) > 0 \? ceil\(max\(0,gap\)\/\2\)/m)
  if (pace && design?.features.includes('target')) {
    const rest = view.find((f) => f.kind === 'show' && f.label === pace[1])
    const period = fields.find((f) => f.label === pace[2])
    row(
      actions,
      '목표 계산',
      '누적값을 목표에서 뺀 뒤 남은 기간으로 나눕니다. 소수점 아래는 올립니다.'
    )
    const limit = spec.source.match(/^let gap = round\((\S+)-total,8\)$/m)?.[1]
    const cap = fields.find((f) => f.label === limit)
    if (
      cap &&
      period?.value > 0 &&
      rest &&
      spec.source.includes('let total = round(sum(samples),8)')
    )
      row(
        actions,
        '첫 계산',
        value(cap.value) + ' ÷ ' + value(period.value) + ' → ' + value(rest.value)
      )
  }
  row(actions, '버튼', names(buttons))
  for (const f of view) {
    if (f.kind === 'show') row(results, readable(f.label), value(f.value) || '빈 값')
    if (f.kind === 'meter')
      row(results, readable(f.label), value(Math.round(f.value * 1000) / 10) + '%')
    if (f.kind === 'table') row(results, '표', f.headers.join(' · '))
    if (['chart', 'list', 'grid', 'draw'].includes(f.kind))
      row(
        results,
        { chart: '그래프', list: '목록', grid: '격자', draw: '그림' }[f.kind],
        readable(f.label)
      )
  }
}

export function showProcess(root, specs, request, phase) {
  const steps = el('ol')
  steps.setAttribute('role', 'list')
  const add = (title, content) => {
    const li = el('li')
    li.append(el('h2', '', title), content)
    steps.append(li)
    return li
  }
  const stale = phase === 'waiting' || phase === 'unrecognized'
  const first = add(
    stale ? '이전 요청 문장' : '요청 문장',
    el('p', '', request || '문장을 입력하거나 예시를 골라 주세요.')
  )
  const status = {
    waiting: '더 많은 단서를 기다리는 중입니다. 아래 내용은 이전 앱의 설계입니다.',
    unrecognized: '새 요청을 해석하지 못했습니다. 아래 내용은 이전 앱의 설계입니다.',
    preview: '입력 중인 문장을 바탕으로 만든 초안입니다. 문장이 바뀌면 설계도 달라질 수 있습니다.',
  }[phase]
  if (status) first.append(el('p', 'process-status', status))
  if (specs.length) {
    const design = proposalFor(specs)
    const inputs = el('dl')
    const actions = el('dl')
    const results = el('dl')
    for (const spec of specs) {
      if (spec.type === 'program') program(spec, design, inputs, actions, results)
      else configure(spec, inputs, actions, results)
    }
    if (inputs.childElementCount) add('입력 항목과 초기값', inputs)
    const rules = add(
      '동작과 계산',
      actions.childElementCount ? actions : el('p', '', '실행 코드에서 세부 동작을 확인하세요.')
    )
    if (design?.outline) source(rules, '설계 명세 보기', design.outline)
    const executable = specs.find((s) => s.type === 'program')
    if (executable) source(rules, '실행 코드 보기', executable.source)
    const tools = specs.filter((s) => s.type !== 'program')
    if (tools.length) source(rules, '도구 설정 보기', JSON.stringify(tools, null, 2))
    if (results.childElementCount) add('처음 실행한 화면', results)
  }
  root.replaceChildren(steps)
}

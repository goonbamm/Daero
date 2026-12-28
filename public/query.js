import { compileOutline, measureName } from './outline.js'
import { proposalFor, markProposal } from './schema.js'

// Edits are deliberately restricted to a single read-only projection.
// Every original write, type, precondition, limit and revision key is kept.
// This cannot turn a debit into a deposit or alter how a dose is recorded.
const names = {
  sum: '합계',
  mean: '평균',
  max: '최댓값',
  min: '최솟값',
  delta: '직전과의 차이',
  asc: '오름차순',
  desc: '내림차순',
}
const choice =
  /^(?:지금|아까|방금|기존|같은|이|그)?(?:이?기록|이?목록|자료|표|데이터|결과|이번에|이번엔|이거)?(?:은|는|로|을|를)?(?:이대로|그대로|두고|유지하고|에서)?(?:(평균|합계|총합|최소|최대|오름차순|내림차순)(?:대신|말고))?(평균|합계|총합|최소|최대|최솟값|최댓값|오름차순|내림차순|낮은순|높은순|작은순|큰순|낮은것부터|높은것부터|반대순서|역순)(?:으?로|을|를)?(?:다시)?(?:보여줘|보자|보고싶어|바꿔줘|바꿔|해줘|정렬해줘|정렬|해줄래|볼래|표시해줘|보여|보여줄래)요?$/
const resolve = (s) => {
  if (/평균/.test(s)) return 'mean'
  if (/합계|총합/.test(s)) return 'sum'
  if (/최소|최솟값/.test(s)) return 'min'
  if (/최대|최댓값/.test(s)) return 'max'
  if (/오름|낮은|작은/.test(s)) return 'asc'
  if (/내림|높은|큰/.test(s)) return 'desc'
  return 'reverse'
}
function simpleSteps(design) {
  if (!design?.outline || design.outline.includes('||')) return null
  return design.outline.split(' | ')
}

// Both readings must use the two *same* observations and the same groups.
// No transition is offered on a single field or a mixed pair of reducers.
function ratioStep(steps) {
  for (const step of steps.slice(1)) {
    const m = step.match(
      /^(combine|meanRatio) [\p{L}\p{N}_]+=([\p{L}\p{N}_]+)\/([\p{L}\p{N}_]+)(?:\*100)?$/u
    )
    if (m && steps.includes('sum ' + m[2]) && steps.includes('sum ' + m[3])) return step
  }
  return null
}

export function reviseQuery(text, previous) {
  const design = proposalFor(previous)
  const steps = simpleSteps(design)
  if (!steps || text.length > 90) return null
  const normalized = text.trim().replace(/[\s.?!。]/g, '')
  // A request to order a summary must not replace a reducer. Require
  // one identifiable target and keep every filter and write in place.
  const rank = normalized.match(
    /^(평균|합계|총합|최소|최대|최솟값|최댓값|횟수|건수)(?:이|가|을|를|기준)?(높은순|낮은순|많은순|적은순|큰순|작은순|오름차순|내림차순)(?:으?로)?(?:다시)?(?:보여줘|보고싶어|정렬해줘|바꿔줘|해줘)요?$/
  )
  if (rank && steps.some((s) => s.startsWith('by '))) {
    const op = /횟수|건수/.test(rank[1]) ? 'count' : resolve(rank[1])
    const matches = steps.slice(1).filter((s) => s.split(' ')[0] === op)
    if (matches.length !== 1) return null
    const field = matches[0].split(' ')[1]
    const requiresName =
      field &&
      steps.filter((s) => /^(sum|mean|min|max|delta) /.test(s) && s.split(' ')[1] === field)
        .length > 1
    const key = requiresName ? op + ':' + field : (field ?? op)
    const next = /낮은|적은|작은|오름/.test(rank[2]) ? 'asc' : 'desc'
    const old = steps.findIndex((s, i) => i && /^(asc|desc) /.test(s))
    if (old >= 0 && steps[old].split(' ').length !== 2) return null
    steps[old < 0 ? steps.length : old] = next + ' ' + key
    const features = design.features.filter((k) => k !== 'op:asc' && k !== 'op:desc')
    return revise(design, steps, [...features, 'op:' + next])
  }
  const ratio = ratioStep(steps)
  if (ratio) {
    const individual =
      /^(?:각각|개별|기록별|건별|한건씩|기록마다)(?:로|의)?(?:나눈값의?|비율의?)?평균(?:으로|을)?(?:다시)?(?:보여줘|바꿔줘|보고싶어|볼래|계산해줘)요?$/
    const combined =
      /^(?:전체|모두|다|전부|그룹별로)?(?:다)?(?:합쳐서|합한뒤에?|합계끼리|합산해서)(?:다시)?(?:나눠줘|나눈값을보여줘|보여줘|계산해줘|보고싶어)요?$/
    const next = individual.test(normalized)
      ? 'meanRatio'
      : combined.test(normalized)
        ? 'combine'
        : null
    if (next) return replaceOperation(design, steps, ratio, next)
  }
  const m = choice.exec(normalized)
  if (!m) return null
  const action = resolve(m[2])
  const sort = action === 'reverse' || action === 'asc' || action === 'desc'
  const find = sort ? /^(?:asc|desc) / : /^(?:sum|mean|min|max|delta) /
  const possible = steps.filter((s, i) => i > 0 && find.test(s))
  if (
    possible.length !== 1 ||
    (!sort && steps.some((s) => /^(?:roster|center|signed|remain)\b/.test(s)))
  )
    return null
  const [old] = possible[0].split(' ')
  if (m[1] && resolve(m[1]) !== old) return null
  const next = action === 'reverse' ? (old === 'asc' ? 'desc' : 'asc') : action
  return replaceOperation(design, steps, possible[0], next)
}

function replaceOperation(design, steps, target, next) {
  const [old, ...args] = target.split(' ')
  steps[steps.indexOf(target, 1)] = [next, ...args].join(' ')
  const features = design.features.map((k) => (k === 'op:' + old ? 'op:' + next : k))
  return revise(design, steps, features)
}

function revise(design, steps, features) {
  const outline = steps.join(' | ')
  const title = design.source.split('\n', 1)[0].slice(4)
  const source = compileOutline(outline, title)
  if (!source) return null
  return markProposal(
    [{ type: 'program', source }],
    Object.freeze({
      ...design,
      source,
      outline,
      features: Object.freeze(features),
    })
  )
}

// Only describe the operations in the validated outline. This never reads
// live field contents, quiet edits, or the input transcript.
export function describeQuery(design) {
  const descriptions = []
  const suggestions = []
  const steps = simpleSteps(design)
  if (!steps) return { descriptions, suggestions }
  const locked = steps.some((s) => /^(?:roster|center|signed|remain)\b/.test(s))
  const aggregates = steps.filter((s) => /^(?:sum|mean|min|max|delta) /.test(s))
  const ratio = ratioStep(steps)
  const measure = (key) => (key === 'count' && steps.includes('count') ? '횟수' : measureName(key))
  for (const step of steps.slice(1)) {
    const [op, ...args] = step.split(' ')
    const label = args.join(' · ').replaceAll('_', ' ')
    if (op === 'note') descriptions.push(step.slice(5))
    if (op === 'where') {
      const [field, cmp, , ...value] = args
      descriptions.push(
        field.replaceAll('_', ' ') +
          ' ' +
          cmp +
          ' ' +
          value.join(' ') +
          ' 조건을 만족한 기록만 집계해요. 조건은 나중에 바꿀 수 있어요.'
      )
    }
    if (op === 'by') descriptions.push('묶는 기준은 ' + label + '입니다.')
    if (step === ratio) {
      descriptions.push(
        op === 'combine'
          ? '합계를 먼저 구하고, 같은 그룹의 두 합계를 나눕니다.'
          : '기록마다 나눈 다음 그룹 안에서 각 기록에 같은 비중을 둬요.'
      )
      suggestions.push(op === 'combine' ? '기록별 비율의 평균을 보여 줘' : '합계끼리 나눠 줘')
    }
    if (op === 'unique') descriptions.push(label + ' 값이 모두 같으면 중복 등록을 막아요.')
    if (op === 'signed') descriptions.push(label + ' 항목은 남은 양까지만 사용할 수 있어요.')
    if (op === 'count') descriptions.push('등록된 횟수를 셉니다.')
    if (op === 'earliest' || op === 'latest')
      descriptions.push(
        label + ' 중 가장 ' + (op === 'earliest' ? '이른' : '늦은') + ' 날짜를 찾아요.'
      )
    if (op === 'cover')
      descriptions.push(label + ' 값의 종류를 세고, 등록된 모든 값이 있는 그룹을 표시합니다.')
    if (op === 'center')
      descriptions.push(
        '결제한 금액에서 본인 분담금을 빼요. 양수는 받을 돈, 음수는 더 낼 돈입니다.'
      )
    if (op === 'done') descriptions.push('기록을 누르면 완료하고, 완료한 항목을 누르면 복원해요.')
    if (op === 'remain')
      descriptions.push('금액을 추가할 때마다 합계를 빼고 남은 금액을 보여 줘요.')
    if (['ge', 'le', 'gt', 'lt'].includes(op)) {
      const compare = { lt: '미만', le: '이하', gt: '초과', ge: '이상' }[op]
      descriptions.push(
        (
          measure(args[0]) +
          ' 값이 ' +
          args[1].split('=')[0] +
          ' ' +
          compare +
          '인 행을 보여 줘요.'
        ).replaceAll('_', ' ')
      )
    }
    if (op === 'asc' || op === 'desc') {
      descriptions.push(args.map(measure).join(' · ') + ' 기준으로 ' + names[op] + ' 정렬합니다.')
      suggestions.push(op === 'asc' ? '내림차순으로 바꿔 줘' : '오름차순으로 바꿔 줘')
    }
    if (aggregates.includes(step)) {
      descriptions.push(label + ' 항목은 ' + names[op] + ' 방식으로 계산합니다.')
      if (!locked && aggregates.length === 1)
        suggestions.push(op === 'mean' ? '합계로 바꿔 줘' : '평균으로 바꿔 줘')
      if (
        !locked &&
        !ratio &&
        aggregates.length > 1 &&
        op === 'mean' &&
        aggregates.filter((s) => s.startsWith('mean ')).length === 1 &&
        steps.some((s) => s.startsWith('by ')) &&
        !steps.some((s) => /^(asc|desc) /.test(s))
      )
        suggestions.push('평균이 높은 순으로 보여 줘')
    }
  }
  return { descriptions, suggestions }
}

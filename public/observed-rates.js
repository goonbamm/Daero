// Infer a rate equation from the units of observed facts. Require distinct
// evidence for the rate and its extent. The entity being measured is open.
import { compact } from './spans.js'
import { isName } from './expr.js'

const seconds = { 시간: 3600, 분: 60, 초: 1 }
const periods = {
  시속: '시간',
  분속: '분',
  초속: '초',
  시간당: '시간',
  분당: '분',
  초당: '초',
}
const amountUnit =
  /^(?:개|장|병|잔|컵|캔|봉지|팩|걸음|쪽|권|마리|세트|인분|리터|밀리리터|그램|kg|ml|g|l)$/
const unitTable = new Map()
for (const [family, label, scale, terms] of [
  ['length', 'km', 1000, '키로 킬로 키로미터 킬로미터 km'],
  ['length', 'm', 1, 'm 미터'],
  ['mass', 'kg', 1000, '킬로그램 키로그램 kg'],
  ['mass', 'g', 1, 'g 그램'],
  ['volume', 'L', 1000, '리터 l'],
  ['volume', 'mL', 1, '밀리리터 ml'],
])
  for (const unit of terms.split(' ')) unitTable.set(unit, { family, label, scale })
function measure(unit) {
  if (unitTable.has(unit)) return unitTable.get(unit)
  return amountUnit.test(unit) ? { family: unit, label: unit, scale: 1, discrete: true } : null
}
// A single-syllable counter can be the start of many unrelated nouns.
// "장미" and "장갑" do not agree just because both start with 장.
function separated(s, unit, answer = false) {
  const word = s
    .trimStart()
    .slice(unit.length)
    .match(/^[가-힣a-zA-Z0-9]+/)?.[0]
  if (!word) return true
  const ending =
    /^(?:가|는|을|를|도|에|은|의|씩|쯤|정도|으로|로|이나|나|이|야|이지|인가요?|이야|일지|일까|인지|일까요|가량|까지|이면|라면|인데|이고|가돼|가돼요|일거야)$/
  return ending.test(word) || (!answer && /^(?:씩|으로|라면|이면)/.test(word))
}

// A unit outside the conversion table can be copied if the speaker
// names it independently at the rate and the answer. Require agreement
// including word boundaries. No implicit rounding or exchange rate.
function repeatedUnit(text, rate) {
  if (rate.currency || rate.kind === 'money') return null
  const left = rate.after.trimStart().match(/^[a-zA-Z가-힣]{2,18}/u)?.[0]
  const right = text.match(/몇\s*([a-zA-Z가-힣]{2,22})/u)?.[1]
  if (!left || !right) return null
  for (let n = Math.min(13, left.length, right.length); n >= 2; n--) {
    const term = left.slice(0, n)
    if (term === left && term === right && n > 2 && /[이가은는을를]$/.test(term)) continue
    if (term !== right.slice(0, n) || !isName(term) || n <= rate.unit.length) continue
    if (!/^(?:씩|을|를|은|는|이|가|정도|가량|이나|나)?$/.test(left.slice(n))) continue
    if (
      !/^(?:이나|은|는|을|를|이|가|쯤|정도|야|인가|일까|일지|이야|이지|인지|인가요|까지)?$/.test(
        right.slice(n)
      )
    )
      continue
    if (
      /원$|약|비율|백분|퍼센트|개월|시간|온도|시각|속도|이자|할인|증가|가격|무게|이하|이상/.test(
        term
      )
    )
      return null
    return { family: term, label: term, scale: 1, open: true }
  }
  return null
}
const timeLabel = (s) => (s === '시간' ? 'h' : s)
// Treat the half as part of the spoken interval. Avoid absorbing the
// beginning of words like 반복 or 반대로.
const half = (n) =>
  /^반(?:\s|[?!,.]|에|을|이|씩|당|동안|마다|가량|정도|이나|후|쯤|만|$)/.test(
    n.after.trimStart().slice(n.unit.length).trimStart()
  )
const duration = (n) => n.value + (half(n) ? 0.5 : 0)
const present = (r, name, value) => {
  const label = r.field(name, '#' + value)
  r.given.add(label)
  return label
}

function overTime(c, Relation) {
  const { raw, facts } = c
  if (facts.length < 2 || facts.length > 5 || !/얼마|몇|총|거리|멀리|어느정도/.test(raw))
    return null
  if (
    /얼마나걸|시각|도착|출발|시간차|쉬[고는어]|휴식|정차|왕복|교대|중간|매일|며칠|하루|다른|비교|평균|가속|감속|증가|감소|할인|단가|환산|완료시간|얼마나오래|몇개월|몇일|몇년|몇주일/.test(
      raw
    )
  )
    return null
  const rate = facts.find((n) => n.kind === 'quantity' || repeatedUnit(c.text, n))
  const times = facts.filter((n) => n !== rate && n.kind === 'duration')
  if (
    !rate ||
    times.length !== facts.length - 1 ||
    rate.value <= 0 ||
    times.some((n) => !Object.hasOwn(seconds, n.unit))
  )
    return null
  const input = repeatedUnit(c.text, rate) ?? measure(rate.unit)
  if (!input || (!input.open && /몇시|몇분|몇초/.test(raw))) return null
  if (!input.open && !separated(rate.after, rate.unit)) return null
  const distance = input.family === 'length'
  const prefix = compact(rate.before).match(
    /(시속|분속|초속|시간당|분당|초당)(?:은|는|이|가|대략|약|평균)?$/
  )?.[1]
  // With an observed batch, "three minutes per run" and "for two hours"
  // have the same physical dimension. The postposition determines the role.
  const reference = times.filter(
    (n) =>
      facts.indexOf(n) === facts.indexOf(rate) - 1 &&
      /^(?:반)?(?:만?(?:에(?!서)|마다)|당)/.test(compact(n.after).slice(n.unit.length))
  )
  if (!prefix && reference.length !== 1) return null
  const sample = prefix ? null : reference[0]
  if (sample && sample.value <= 0) return null
  const span = times.filter((n) => n !== sample)
  if (!span.length) return null
  // Join contiguous, descending units only. Two separate durations may
  // describe breaks or different legs, even when they share one rate.
  for (const [i, part] of span.entries()) {
    if (/^(?:반)?(?:당|마다)/.test(compact(part.after).slice(part.unit.length))) return null
    if (!i) continue
    const prev = span[i - 1]
    if (
      seconds[prev.unit] <= seconds[part.unit] ||
      facts.indexOf(prev) + 1 !== facts.indexOf(part) ||
      !part.before.trimEnd().endsWith(prev.unit)
    )
      return null
  }
  const period = sample?.unit ?? periods[prefix]
  if (!distance && prefix?.endsWith('속')) return null
  if (
    /^(키로|킬로)$/.test(rate.unit) &&
    !prefix?.endsWith('속') &&
    !/멀|거리|달리|걸어|자전거|뛰|이동|주행|운전|달려|가면|가는/.test(raw)
  )
    return null
  if (distance && !/거리|멀|얼마|몇(?:키로|킬로|미터|km|m)/.test(raw)) return null
  const asked = raw.match(
    /몇(킬로미터|키로미터|킬로그램|키로그램|킬로|키로|미터|km|ml|m|리터|밀리리터|그램|kg|g|l|개|장|병|잔|컵|캔|봉지|팩|걸음|쪽|권|마리|세트|인분)/
  )?.[1]
  if (!input.open && /몇/.test(raw) && !asked) return null
  if (!input.open && asked && !separated(c.text.slice(c.text.indexOf('몇') + 1), asked, true))
    return null
  const output = asked && !input.open ? measure(asked) : input
  if (output?.family !== input.family) return null
  const r = new Relation(distance ? '이동 거리' : '시간과 수량')
  const a = present(
    r,
    (prefix ?? (distance ? '기준_거리' : '기준_수량')) + '_' + input.label,
    rate.value
  )
  const base = sample ? present(r, '기준_시간_' + timeLabel(period), duration(sample)) : null
  const tick = seconds[span.at(-1).unit]
  const inputs = span.map((s) =>
    present(r, (distance ? '이동_시간_' : '작업_시간_') + timeLabel(s.unit), duration(s))
  )
  const b =
    span.length === 1
      ? inputs[0]
      : '(' +
        inputs
          .map((name, i) => {
            const factor = seconds[span[i].unit] / tick
            return factor === 1 ? name : name + '*' + factor
          })
          .join('+') +
        ')'
  const numerator = tick * input.scale
  const denominator = seconds[period] * output.scale
  const scale =
    numerator === denominator
      ? ''
      : numerator % denominator === 0
        ? '*' + numerator / denominator
        : denominator % numerator === 0
          ? '/' + denominator / numerator
          : '*' + numerator + '/' + denominator
  const product = a + '*' + b + scale + (base ? '/' + base : '')
  const result = input.discrete ? 'floor(' + product + ')' : product
  return r
    .step(
      'require',
      [a, ...inputs]
        .map((k) => k + '>=0')
        .concat(base ? [base + '>0'] : [])
        .join('&&')
    )
    .step('show', (distance ? '거리_' : '총량_') + output.label + '=' + result)
    .step(
      'note',
      distance
        ? '계속 같은 속도로 이동한다고 가정해요.'
        : input.discrete
          ? '같은 속도로 작업하고 완성한 수량만 계산해요.'
          : input.open
            ? '같은 단위로 일정한 속도를 가정해요. 소수 부분도 포함해요.'
            : '계속 같은 속도로 작업한 양입니다.'
    )
}

function yieldFromStock(c, Relation) {
  const { raw, facts } = c
  if (
    !/몇인분|최대.{0,6}인분/.test(raw) ||
    !/남은|남아|남았|보유|가지고|있는양|가진|지금있는/.test(raw)
  )
    return null
  const amounts = facts.filter((n) => !(n.unit === '번' && n.value === 1))
  const unit = amounts.find(
    (n) => n.kind === 'quantity' && amountUnit.test(n.unit) && n.unit !== '인분'
  )
  const count = amounts.find((n) => n.unit === '인분')
  if (
    !unit ||
    !separated(unit.after, unit.unit) ||
    !count ||
    amounts.length !== 2 ||
    unit.value <= 0 ||
    count.value <= 0 ||
    !Number.isInteger(count.value)
  )
    return null
  // If the one stated quantity is stock, we still lack a per-serving
  // requirement. Keep it out of the denominator.
  if (/남은|남아|남았|보유|가진|가지고|지금있는/.test(compact(unit.before).slice(-9))) return null
  if (
    !/당|마다|한번에|한끼에|씩|사용|필요|들어|만들수있|기준|정해|이면|으로|분량|만큼|한[가-힣]{1,3}에/.test(
      raw
    )
  )
    return null
  if (/^(?:이|가|을|를)?(?:남|있|보유|뿐|밖에)/.test(compact(unit.after).slice(unit.unit.length)))
    return null
  const r = new Relation('남은 재료로 만들 수 있는 양')
  const left = r.field('남은_재료량_' + unit.unit, '#0')
  const used = present(r, '한번에_쓰는_양_' + unit.unit, unit.value)
  const per = count.value === 1 ? '1' : present(r, '기준_인분', count.value)
  const formula = left + (per === '1' ? '' : '*' + per) + '/' + used
  return r
    .step('require', left + '>=0&&' + used + '>0' + (per === '1' ? '' : '&&' + per + '>0'))
    .step('show', '최대_인분=floor(' + formula + ')')
    .step(
      'note',
      per === '1'
        ? '남은 양을 입력하세요. 한 번에 한 인분씩 계산해요.'
        : '남은 양을 입력하세요. 같은 비율로 나눠 쓸 수 있다고 가정해요.'
    )
}

export function observedRate(c, Relation) {
  if (
    !c.facts.length ||
    c.has('medicine', 'care') ||
    /복약|복용|약품|약물|의약|투약|진단|처방|주사|가격|비용|요금|금액|사람당|배속|제외|이자|증감|퍼센트|연비|열량|농도|칼로리|온도|(?<![가-힣])비율/.test(
      c.raw
    ) ||
    /%|-\s*[\d]|마이너스/.test(c.text)
  )
    return null
  return overTime(c, Relation) ?? yieldFromStock(c, Relation)
}

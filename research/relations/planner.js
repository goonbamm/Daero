import model from './model/selector.json' with { type: 'json' }
import { loadSelector } from './score.js'
import { readRequest } from './arguments.js'
import { expand, order } from './candidates.js'
import { decode } from './codec.js'
import { lower } from './lower.js'
import { metrics } from './compose.js'

// Calibrated on synthetic full-program outcomes. See results/aligned.
const mix = 0.125
export function interpretation({ facts: f }, e) {
  const notes = []
  const name = f.category || f.keyName || '이름'
  if (e.identity === 'replace') notes.push('같은 이름은 최신 값으로 교체')
  if (f.description) notes.push(f.description)
  if (f.kind === 'date') {
    const inclusive = e.comparison === 'inclusive'
    const where = f.below
      ? inclusive
        ? '기준일 당일까지'
        : '기준일 전날까지'
      : inclusive
        ? '기준일 당일부터'
        : '기준일 다음 날부터'
    notes.push(where + (f.outer === 'count' ? ' · 건수' : ' · 목록'))
    return notes
  }
  if (f.kind === 'duration')
    notes.push(
      e.measure === 'net' ? '분 단위 · 자정 통과 · 휴식 차감' : '분 단위 · 자정 통과 · 휴식 포함'
    )
  const stat = metrics[f.kind === 'tally' ? 'count' : e.reducer]
  const aggregate = (e.partition === 'key' ? name + '별 ' : f.named ? '전체 ' : '') + stat
  if (f.threshold != null) {
    const cmp =
      e.comparison === 'inclusive' ? (f.below ? '이하' : '이상') : f.below ? '미만' : '초과'
    const limit = f.dynamic ? '기준값' : String(f.threshold)
    const test = e.effect === 'cap' ? '상한 ' + limit : limit + ' ' + cmp + '만'
    notes.push(e.attach === 'row' ? '건별 ' + test + ' → ' + aggregate : aggregate + ' → ' + test)
  } else notes.push(aggregate + (f.secondary ? ' · ' + metrics[f.secondary] : ''))
  if (f.ranking) notes.push((e.extreme === 'bottom' ? '최저' : '최고') + ' 동점 포함')
  if (f.outer) notes.push('대상 ' + metrics[f.outer])
  if (f.reference)
    notes.push(
      f.reference.name +
        ' 기준 · ' +
        [f.reference.remaining ? '잔여량' : '', f.reference.progress ? '달성률' : '']
          .filter(Boolean)
          .join(' · ')
    )
  if (f.rate) notes.push('시간으로 환산 후 ' + f.rate + ' 적용')
  return notes
}

function ready(analysis) {
  const s = analysis.normalized
  // A bare "record the amount and ..." may still acquire an aggregate or
  // condition. This check only gates speech partials. Text stays eager.
  if (/(?:말고|대신|아니라|부터|그런데|그리고|이고|하고|기를|구하고)$/.test(s)) return false
  return /합계|평균|총[계액점합량거시]|더해|가장[가-힣]{1,5}값|최[대소댓솟]|누적|합산|기준일|몇건|개수|횟수|초과|이상|이하|미만|넘긴|건수|휴게|동률|동점|한표/.test(
    s
  )
}

// Expansion depends only on typed arguments and priors, never on character
// positions. Preserve at most the last immutable set of candidate programs.
// Re-score on the actual revised utterance, even if the programs still fit.
export function proposals({ cache = true, defer = false } = {}) {
  let key, previous
  return (analysis) => {
    if (!analysis) {
      key = previous = undefined
      return []
    }
    if (!cache) return expand(analysis, true, defer)
    const signature = JSON.stringify([
      analysis.facts,
      analysis.choices.map(({ role, pick, strength }) => [role, pick, strength]),
    ])
    if (signature !== key) {
      previous = expand(analysis, true, defer)
      for (const p of previous) {
        Object.freeze(p.bindings)
        for (const row of p.packet.rows) Object.freeze(row)
        Object.freeze(p.packet.rows)
        Object.freeze(p.packet.labels)
        Object.freeze(p.packet)
      }
      key = signature
    }
    return previous
  }
}

export function createPlanner({
  learned = true,
  reuse = true,
  cache = true,
  defer = true,
  parse = readRequest,
} = {}) {
  const scorer = learned ? loadSelector(model, { reuse }) : null
  const generate = proposals({ cache, defer })
  const compiled = new WeakMap()
  return function infer(text) {
    const analysis = parse(text)
    let pool = generate(analysis)
    if (!pool.length) return null
    let selected = order(pool, analysis, scorer, mix)[0]
    let source = selected.source
    if (defer) {
      // Scores read only the bindings. No losing program needs to be
      // constructed in the common case. Emission still requires validation
      // by the exact same graph checker, compiler and closed interpreter.
      try {
        source = compiled.get(selected.packet)
        if (!source) {
          source = lower(selected.packet).source
          compiled.set(selected.packet, source)
        }
      } catch (e) {
        if (!(e instanceof SyntaxError)) throw e
        pool = expand(analysis, true)
        if (!pool.length) return null
        selected = order(pool, analysis, scorer, mix)[0]
        source = selected.source
      }
    }
    const bindings = selected.bindings
    const slots = decode(selected.packet)
    return {
      source,
      packet: selected.packet,
      slots,
      facts: analysis.facts,
      bindings,
      choices: pool.length,
      rank: (selected.rank ?? 0) + 1,
      notes: interpretation(analysis, bindings),
      speechReady: ready(analysis),
      learned: !!scorer && pool.length > 1,
    }
  }
}
export { unavailable as blocked } from './arguments.js'

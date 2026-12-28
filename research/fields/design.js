// The caller supplies just the sentence and the locally loaded weights.
// Both the interactive desk and the measured path instantiate this VM.
import { createMachine } from '../../public/program.js'
import { analyze } from './tokens.js'
import { score } from './model.js'
import { decode, validQuery } from './parse.js'
import { compile, layout } from './compile.js'
import { completeTarget, numerals } from './korean.js'
import { completeEnglish } from './english.js'

export function combine(models, input) {
  let total
  const add = (a, b) => a.map((v, i) => v + b[i])
  for (const model of models) {
    const logits = score(model, input)
    total = total
      ? {
          tags: total.tags.map((row, i) => add(row, logits.tags[i])),
          operations: add(total.operations, logits.operations),
          sizes: add(total.sizes, logits.sizes),
        }
      : logits
  }
  return total
}

export function language(text) {
  return /[가-힣]{2}/.test(text) ? 'ko' : 'en'
}

// Only single-result queries. Avoid quietly changing "or" into "and"
// or substituting an answer to the nearest task for an unsupported one.
export function inScope(input, ko) {
  if (!input || /[{}\x60\\]|(?:<\s*\/?[a-z]+\s*>)/i.test(input.text)) return false
  const { text, tokens } = input
  if (ko)
    return (
      tokens.length >= 7 &&
      !/(?:평균적으로$|또는|아니면|이거나|각각|정렬|그룹별|순위|표준편차|중앙값|비율|퍼센트|제외|빼고|어느 .*가장|평균.*가장)/.test(
        text
      ) &&
      /(?:평균|최[소저고대]|최[댓솟]값|합계|총합|의 합|전체 |총 |건수|개수|목록|명단|내역|몇 [개명건]|가장 (?:높은|낮은)|더한 값|[은는](?:[?]|$)|[을를] (?:보여|찾아|알고|알려)|보여\s?줘|찾아\s?줘)/.test(
        text
      ) &&
      /(?:[이가은는] |인 |일 때|이면|의 |에 |에서 |만 |보다 |초과|이상|이하|미만|넘는|[><=])/.test(
        text
      )
    )
  return (
    tokens.length >= 4 &&
    !/\b(?:or|excluding|except|median|variance|percentile|standard deviation|group by|order by)\b/i.test(
      text.replace(/\bor equal to\b/gi, '')
    ) &&
    /(?:\?|\b(?:what|who|which|when|where|whose|how|why|name|list|give|find|show|tell|provide|display|return|average|mean|total|maximum|minimum|most|fewest|least|highest|lowest|sum|count|number|with|having|is|was|are|were|for|if)\b)/i.test(
      text
    )
  )
}

// Make explicit inclusive and exclusive numeric comparisons unambiguous.
// Require a single occurrence of the literal and an adjacent operator.
// Do not use a number from a different condition or revise text equality.
function comparison(text, p, ko) {
  if (!/^\d+(?:\.\d+)?$/.test(p.value)) return p
  const matches = Array.from(text.matchAll(/\d+(?:\.\d+)?/g)).filter((m) => m[0] === p.value)
  if (matches.length !== 1) return p
  const at = matches[0].index
  const before = text.slice(0, at).trimEnd()
  const after = text
    .slice(at + p.value.length)
    .replace(/^\s*(?:개|명|건|원|점|일|분|도|회|장|시간|초|kg|mL|%)?\s*(?:을|를)?\s*/i, '')
  let cmp
  if (/>=$|≥$|\b(?:at least|no less than|greater than or equal to)$/i.test(before)) cmp = '>='
  else if (/<=$|≤$|\b(?:at most|no more than|less than or equal to)$/i.test(before)) cmp = '<='
  else if (/>$|\b(?:greater than|more than|over|above|exceeds?)$/i.test(before)) cmp = '>'
  else if (/<$|\b(?:less than|fewer than|under|below)$/i.test(before)) cmp = '<'
  else if (ko) {
    if (/^이상/.test(after)) cmp = '>='
    else if (/^이하/.test(after)) cmp = '<='
    else if (/^(?:초과|넘는|보다\s*(?:큰|높은|많은))/.test(after)) cmp = '>'
    else if (/^(?:미만|보다\s*(?:작은|낮은|적은))/.test(after)) cmp = '<'
  }
  return cmp ? { ...p, cmp } : p
}

export function program(question, query, ko, penalty = 0) {
  if (!validQuery(query)) return null
  const where = query.where.map((c) => comparison(question, c, ko))
  const resolved = { ...query, where }
  const source = compile(resolved, ko)
  if (!source) return null
  try {
    const machine = createMachine(source)
    return { question, query: resolved, source, ko, machine, penalty, ...layout(resolved, ko) }
  } catch {
    return null
  }
}

export function design(models, sentence) {
  if (typeof sentence !== 'string' || sentence.length > 256) return null
  const input = analyze(/[가-힣]/.test(sentence) ? numerals(sentence) : sentence)
  if (!input) return null
  const lang = language(input.text)
  const ko = lang === 'ko'
  if (!inScope(input, ko)) return null
  const ensemble = models[lang]
  if (!ensemble?.length) return null
  const result = decode(input, combine(ensemble, input))
  return finish(input, result, ensemble.length, ko)
}

export function finish(input, result, scale, ko) {
  if (!result) return null
  const penalty = result.penalty / scale
  if (penalty > (ko ? 6 : 10)) return null
  return program(
    input.text,
    ko ? completeTarget(input.text, result) : completeEnglish(input.text, result.query),
    ko,
    penalty
  )
}

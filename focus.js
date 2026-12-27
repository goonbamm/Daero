// Restrict the shape of a short generation only. Labels, operand counts,
// units, values and expressions still come from the model. An explicit
// refusal or a request to use the general language is legal in every shape.
import { tryInline } from './decode-policy.js'
import { wantsEquation } from './equation-model.js'

export function focusOf(text) {
  if (!tryInline(text)) return null
  const words = text.normalize()
  const question = words.replace(/\s+/g, '')
  const matches = (ko, en) => ko.test(question) || en.test(words)
  const date = matches(
    /날짜|언제|마감|기한|며칠전|일자|예정일/,
    /\b(?:dates?|deadline|due|when|calendar|expiry|expires?|yesterday|tomorrow)\b/i
  )
  const history = matches(
    /내역|기록|남기|적어|여태|공통|각각|마다|별로|어느|어떤|누가|어디가|종류별|제일|가장|최[고저]|자주|빈도/,
    /\b(?:who|whose|which|where|last|history|track|record(?:s|ed)?|observations?|log|most|least|every|each|frequen\w*|tallest|biggest|highest|lowest|smallest|largest)\b/i
  )
  const unfinished = matches(
    /아직.{0,16}(?:안|못|않|남|해야|미완)|미처리|미완료|끝내야|남은일|해야할/,
    /\b(?:pending|outstanding|unfinished|unresolved|incomplete|still (?:need|have|to|missing|open|not)|left to (?:do|finish)|not yet)\b/i
  )
  // A rate or a total can mention "each" or "per". Grouping takes
  // priority when we are asked to identify a member across observations.
  const identify = matches(
    /어느|어떤|누구|누가|어디가|곳은|마다|별로|종류별|순위/,
    /\b(?:who|which|where|whose|ranks?|ranked|by group|per group)\b/i
  )
  const aggregate = matches(
    /합계|평균|제일|가장|최[고저대소]|비교|누적|순위|횟수|빈도|자주|공통/,
    /\b(?:mean|average|sum|most|least|total|tallest|shortest|largest|maximum|minimum|greatest|heaviest|lightest|highest|lowest|frequent|counts?|rank|compare|every)\b/i
  )
  if (
    date &&
    matches(
      /마지막|제일최근|최근에|최초|처음|지난번/,
      /\b(?:last|latest|most recent|first|earliest)\b/i
    )
  )
    return 'temporal'
  if (
    unfinished &&
    !date &&
    !aggregate &&
    !matches(
      /기간|금액|비용|합산|얼마|개수|수량|시간/,
      /\b(?:cost|hours?|amount|duration|money|how many|how much|quantity|price|time)\b/i
    )
  )
    return 'pending'
  if (identify && aggregate) return 'grouped'
  if (!date && wantsEquation(words) && !(history && aggregate)) return 'equation'
  // Insufficient type evidence. Leave the entire inline grammar available.
  return null
}

import { wantsEquation } from './equation-model.js'

// Route by what the smaller syntax can express. Never select an app or
// write an answer here. A single formula has one result. A plain journal
// can resolve rows. Neither can express arbitrary state transitions.
export function tryInline(text) {
  if (typeof text !== 'string' || !text.trim() || text.length > 320 || /[{}<>:;=\n]/.test(text))
    return false
  const input = text.normalize()
  if (
    /버튼|클릭|터치|누르|누[른를]|바꾸|바뀌|교환|교체|전환|시작해|금지|막아|제한|못하게|재설정|무작위|랜덤|추첨|돌아가|순서대로|각각보여|두결과|두가지값/.test(
      input.replace(/\s+/g, '')
    ) ||
    /\b(?:buttons?|toggles?|switch(?:es)?|press(?:ing|ed)?|click(?:ing|ed)?|taps?|push(?:es|ing)?|swaps?|rotat(?:e|ing)|block|prevent|disable|unless|whenever|initially|redeem|reset|random|shuffle|queues?|vot(?:e|ing)|show both)\b/i.test(
      input
    )
  )
    return false
  if (wantsEquation(input)) return true
  const observation =
    /기록|내역|까먹|잊어|잊지|누가|누구|무엇|어느|어떤|언제|각자|하나도|공통|모든|전체|마다|별로|종류별|횟수|로그|일지|\b(?:who|which|when|where|whose|history|data|records?|journal|log|track|forget|remember|list|rank|per|by|every)\b/i
  const relation =
    /기록|내역|까먹|잊어|잊지|최근|언제|마지막|최초|제일|가장|같은|공통|모든|평균|합계|최[대소]|최[고저]|횟수|자주|순위|날짜|마감|완료|일지|\b(?:mean|average|sum|total|maximum|minimum|most|least|last|first|highest|lowest|lightest|heaviest|largest|smallest|latest|earliest|tallest|all|every|completed?|pending|track|history|records?|journal|log|remember|forget|count|list|rank)\b/i
  return observation.test(input) && relation.test(input)
}

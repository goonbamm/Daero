// A tiny vocabulary of relations between quantities. All variable names,
// positions and expressions come from the request. No domain units or
// application names are needed.
import { isName } from './expr.js'

export const relationWords =
  /입력하면|입력할\s*때|배만큼|의\s*(?:제곱|절댓값|[0-9]+\s*배|합|곱|차이|평균)|(?:원|사각형|네모|선|점)(?:을|를)?\s*(?:그려|표시)|좌표를\s*저장|캔버스|\b(?:draw|square of|product of|average of|difference of|sum of|twice|divided by|times|plus|minus)\b/i

// Split only a declaration with explicitly requested inputs. A variable is
// one word. A trailing free-form clause must still compile independently.
export function separateInputs(sentence) {
  return sentence
    .replace(/(?:입력하면|입력할\s*때(?:마다)?|입력해서|입력받아서|넣으면)\s*[,，]?\s*/g, ' 입력;')
    .replace(/입력하고\s+/g, ' 입력;')
}
export function requestedNumbers(raw) {
  const ko = raw.match(/^(.+?)(?:을|를)?\s*(?:각각\s*)?(?:숫자로\s*)?입력(?:해|하)?$/u)
  const en = raw.match(/^(?:(?:let me )?(?:enter|input|type)|(?:number )?fields? for)\s+(.+)$/i)
  if (!ko && !en) return null
  const fields = (ko ?? en)[1].split(/\s*(?:와\s+|과\s+|하고\s+|및\s+|\band\b|&)\s*/i)
  if (!fields.every(isName) || fields.length > 8 || new Set(fields).size !== fields.length)
    return null
  return fields
}
const pairs = {
  합: (a, b) => a + ' + ' + b,
  차이: (a, b) => 'abs(' + a + ' - ' + b + ')',
  곱: (a, b) => a + ' * ' + b,
  평균: (a, b) => '(' + a + ' + ' + b + ') / 2',
}
const english = { sum: '합', difference: '차이', product: '곱', average: '평균' }
export function relation(raw) {
  const body = raw
    .trim()
    .replace(
      /\s*(?:(?:으로|로|을|를)?\s*(?:계산|표시|보여|출력)(?:해|하|줘|주|줘요)?|(?:이야|야|입니다|이 돼|가 돼))$/,
      ''
    )
    .trim()
  const ko = body.match(/^(\S+?)(?:과|와|하고)\s+(\S+?)의\s*(합|차이|곱|평균)$/)
  if (ko) return pairs[ko[3]](ko[1], ko[2])
  const en = body.match(/^(?:the )?(sum|difference|product|average) of (\w+) and (\w+)$/i)
  if (en) return pairs[english[en[1].toLowerCase()]](en[2], en[3])
  return body
    .replace(/([\p{L}_][\p{L}\p{N}_]*?)의\s*(\d+(?:\.\d+)?)\s*배/gu, '($1 * $2)')
    .replace(/([\p{L}_][\p{L}\p{N}_]*?)의\s*(\d+(?:\.\d+)?)\s*(?:%|퍼센트)/gu, '($1 * $2 / 100)')
    .replace(/([\p{L}_][\p{L}\p{N}_]*?)의\s*제곱/gu, '($1 * $1)')
    .replace(/([\p{L}_][\p{L}\p{N}_]*?)의\s*절댓값/gu, 'abs($1)')
    .replace(/\bsquare of (\w+)\b/gi, '($1 * $1)')
    .replace(/\btwice (\w+)\b/gi, '($1 * 2)')
    .replace(/\b(\d+(?:\.\d+)?) (?:percent|%) of (\w+)\b/gi, '($2 * $1 / 100)')
}

// These statements emit editable draw data, evaluated by the same bounded
// VM that runs the rest of the program. One canvas uses 0..100 coordinates.
const colors = new Map([
  ['빨간', 'red'],
  ['빨강', 'red'],
  ['빨간색', 'red'],
  ['빨강색', 'red'],
  ['파랑', 'blue'],
  ['파란', 'blue'],
  ['파란색', 'blue'],
  ['초록', 'green'],
  ['초록색', 'green'],
  ['노란', 'gold'],
  ['노란색', 'gold'],
  ['분홍', 'pink'],
  ['분홍색', 'pink'],
  ['보라', 'purple'],
  ['보라색', 'purple'],
  ['주황', 'orange'],
  ['주황색', 'orange'],
  ['하얀', 'white'],
  ['흰', 'white'],
  ['흰색', 'white'],
  ['검정', 'black'],
  ['검은', 'black'],
  ['검은색', 'black'],
  ['청록', 'teal'],
  ['청록색', 'teal'],
  ['회색', 'gray'],
])
function mark(kind, values, paint, calc) {
  const color = paint ? (colors.get(paint) ?? paint.toLowerCase()) : 'blue'
  if (
    !/^(?:blue|red|teal|gray|gold|white|black|pink|green|orange|purple|#[0-9a-f]{6})$/.test(color)
  )
    return
  const formulas = values.map(calc)
  if (formulas.some((s) => !s || s.length > 90 || /[\n"'[\],;]|=>/.test(s))) return
  return '["' + kind + '", ' + formulas.join(', ') + ', "' + color + '"]'
}

export function parseMark(raw, calc) {
  if (raw.length > 240 || !/^(?:그림판|캔버스|가로|중앙|가운데|draw )/i.test(raw)) return
  const ko = raw.match(
    /^(?:그림판에\s*|캔버스에\s*)?(?:가로\s+(.+?)\s+세로\s+(.+?)|중앙|가운데)에\s+(.+?)(?:을|를)?\s*(?:그려|그리|표시해?|찍어)$/
  )
  if (ko) {
    const pos = [ko[1] ?? '50', ko[2] ?? '50']
    const dot = ko[3].match(
      /^(?:반지름(?:이)?\s*(.+?)(?:인|짜리|의)?\s+)?(?:(\S+)\s*)?(?:원|동그라미|점)$/
    )
    if (dot) return mark('dot', [...pos, dot[1] ?? '3'], dot[2], calc)
    const box = ko[3].match(
      /^폭\s*(.+?)\s+높이\s*(.+?)(?:인|짜리|의)?\s+(?:(\S+)\s*)?(?:사각형|네모)$/
    )
    if (box) return mark('box', [...pos, box[1], box[2]], box[3], calc)
  }
  const line = raw.match(
    /^가로\s+(.+?)\s+세로\s+(.+?)에서\s+가로\s+(.+?)\s+세로\s+(.+?)까지\s+(?:(\S+)\s+)?선(?:을)?\s*(?:그려|그리)$/
  )
  if (line) return mark('line', line.slice(1, 5), line[5], calc)
  const en = raw.match(
    /^draw (?:a )?(?:(\w+) )?(?:dot|circle) at (\S+) (?:and |by )?(\S+)(?: (?:with )?radius (.+))?$/i
  )
  if (en) return mark('dot', [en[2], en[3], en[4] ?? '3'], en[1], calc)
  const rect = raw.match(/^draw (?:a )?(?:(\w+) )?box at (\S+) (\S+) width (\S+) height (\S+)$/i)
  if (rect) return mark('box', rect.slice(2, 6), rect[1], calc)
  const seg = raw.match(/^draw (?:a )?(?:(\w+) )?line from (\S+) (\S+) to (\S+) (\S+)$/i)
  if (seg) return mark('line', seg.slice(2, 6), seg[1], calc)
}

export function capturePosition(raw) {
  const ko = raw.match(
    /^(?:그림판|그림|캔버스)(?:을|를)?\s*(?:누르면|클릭하면|누를 때마다)\s*(\S+?)(?:와|과|하고)\s+(\S+?)(?:에\s*(?:누른\s*곳의\s*)?(?:위치|좌표)(?:를)?\s*저장(?:해|하)?|(?:를|을)\s*(?:그\s*)?위치로\s*옮겨)$/
  )
  const en = raw.match(
    /^(?:when I click|click|tap) (?:the )?canvas (?:to )?(?:set|store|update) (\w+) and (\w+)$/i
  )
  const pair = ko ?? en
  if (pair && isName(pair[1]) && isName(pair[2]) && pair[1] !== pair[2]) return [pair[1], pair[2]]
}

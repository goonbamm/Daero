import { number } from '../../public/numbers.js'

// TTS frontend. Use only surface form and a following counter. The solver
// and recognizer do not receive this spelling or the original number list.
const digits = '영일이삼사오육칠팔구'
const native = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉']
const tens = ['', '열', '스물', '서른', '마흔', '쉰', '예순', '일흔', '여든', '아흔']
const counter =
  '개|마리|자루|묶음|상자|그루|송이|권|장|줄|명|사람|대|잔|병|켤레|봉지|바구니|곳|가지|벌|통|칸|판|차례|번째|번|살|시간|달|팩|종류|조각|정거장|발|척|열'
const countNoun = new RegExp('^\\s*(?:' + counter + ')')
function pronounce(n, kind) {
  if (n < 100 && kind) return n === 20 ? '스무' : tens[Math.floor(n / 10)] + native[n % 10]
  return String(n)
    .split('')
    .reverse()
    .map((v, i) =>
      v === '0' ? '' : (v === '1' && i ? '' : digits[Number(v)]) + ' 십백천만'[i].trim()
    )
    .reverse()
    .join('')
}
export function reading(text) {
  return text.replace(/[0-9]+/g, (literal, index) => {
    const tail = text.slice(index + literal.length)
    const use = countNoun.test(tail)
    return pronounce(Number(literal), use) + (use && !/^\s/.test(tail) ? ' ' : '')
  })
}

// A separate ASR text frontend. Recognizers may spell numbers or use
// digits. Restrict ambiguous one-syllable words to a numeric context.
const counted = new RegExp(
  '(?<![가-힣])((?:열|스물|서른|마흔|쉰|예순|일흔|여든|아흔)(?:\\s*(?:[한두세네]|다섯|여섯|일곱|여덟|아홉))?|스무|[두세네]|다섯|여섯|일곱|여덟|아홉)(?=\\s*(?:' +
    counter +
    ')(?:$|[\\s,.?!]|이|을|를|와|과|에|로|으|씩|도|만|의|인|일|입|였|가|는|은|당|보다|나|짜리))',
  'g'
)
const explicitNative =
  /(?<![가-힣])(?:(?:열|스물|서른|마흔|쉰|예순|일흔|여든|아흔)\s*(?:[두세네]|다섯|여섯|일곱|여덟|아홉)|다섯|여섯|일곱|여덟|아홉)/g
const sino = /(?<![가-힣])([일이삼사오육칠팔구십백천만]{1,10})/g
const bound = new RegExp(
  '^(?:$|[\\s.,!?:]|으?로|[가이은는을를와과에의씩배]|입|인|이라|이었|보다|일때|만큼|번|원|리터|분|초|미터|센티|킬로|년|월|일|층|등|점|문제|세?제곱|작은|큰|' +
    counter +
    ')'
)
function cardinal(m, index, input) {
  for (let length = m.length; length; length--) {
    const part = m.slice(0, length)
    const next = input.slice(index + length)
    const n = number(part)
    if (n < 1 || n > 99999 || pronounce(n, false) !== part) continue
    // 백이 됩니다 and 백이 개 distinguish a subject marker from a digit.
    if (/[십백천만]이$/.test(part) && /^(?:\s*[되됩된됐]|라면|라고|었다|었습)/.test(next)) continue
    if (part.length === 1) {
      if (!bound.test(next)) continue
      // Korean particles and common nouns can share a digit spelling.
      if (
        /^(?:오이|사이|사과|이번|구분|일정|이름|삼각|오를(?:거|것)|일어|사실|일부)/.test(
          input.slice(index)
        )
      )
        continue
      if ((part === '이' || part === '사') && /^\s/.test(next)) continue
      if (part === '일' && /[0-9)）㎝]\s*$/.test(input.slice(0, index))) continue
      if (part === '삼' && /^과일/.test(next)) continue
      if (part === '만' && !/^\s*원/.test(next)) continue
      if (
        part === '일' &&
        /^을/.test(next) &&
        /한|할|하는/.test(input.slice(Math.max(0, index - 6), index))
      )
        continue
    }
    return String(n) + m.slice(length)
  }
  return m
}
export function transcript(text) {
  return text
    .normalize()
    .replace(/(?<=[0-9]),(?=[0-9]{3}(?:\D|$))/g, '')
    .replace(counted, (m) => String(number(m)))
    .replace(explicitNative, (m) => String(number(m)))
    .replace(sino, (m, word, index, input) => cardinal(m, index, input))
}

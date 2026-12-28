import { numeral, number } from '../../public/numbers.js'
import { field } from './tokens.js'

// Narrowly scoped normalization for spoken thresholds. Outside comparison
// phrases words such as "이름" and "일산" must remain names.
const followed =
  '(?=\\s*(?:개|명|건|원|점|일|분|도|회|장|시간|초)?\\s*(?:을|를)?\\s*(?:이상|이하|미만|초과|넘는|보다))'
const threshold = new RegExp('(^|\\s)(' + numeral.source + ')' + followed, 'gu')
export function numerals(text) {
  // Common sound-alike endings from Korean recognition. Limit changes
  // to a word followed by an aggregate question, outside copied names.
  text = text
    .replace(/(\S)에 (?=평균 |최대 |최소 |최고 |최저 |총 )/g, '$1의 ')
    .replace(/ (?:합개|합게)(?=(?:[가은는]|를|가요)?(?:$|[? .]))/g, ' 합계')
  return text.replace(threshold, (raw, space, value) => {
    if (/^[0-9]/.test(value)) return raw
    const n = number(value)
    return Number.isSafeInteger(n) && n >= 0 && n < 100000000 ? space + n : raw
  })
}

// A role may end inside a word. Finish copying its noun, stopping before
// a common particle. Never expand past a space into the next phrase.
export function completeTarget(text, { query, targetStart }) {
  const { target } = query
  if (!target || targetStart < 0) return query
  const tail = text.slice(targetStart + target.length).match(/^[가-힣]+/)?.[0]
  if (!tail) {
    const stem = target.slice(0, -1)
    // The final particle may be audible before the rest of a polite request.
    if (
      targetStart + target.length === text.length &&
      field(stem) &&
      stem.length >= 2 &&
      /[가-힣][을를]$/.test(target) &&
      ((stem.charCodeAt(stem.length - 1) - 0xac00) % 28 ? '을' : '를') === target.at(-1)
    )
      return { ...query, target: stem }
    return query
  }
  const extra = tail.replace(
    /(?:인가요|이야|인지|이에요|예요|이라는|에서|으로|이에|은|는|이|가|의|을|를|만|도|에)$/,
    ''
  )
  if (!extra || !field(target + extra)) return query
  return { ...query, target: target + extra }
}

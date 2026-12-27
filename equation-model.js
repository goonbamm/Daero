import { isName } from './public/expr.js'
import { titleOf, quantities } from './public/ground.js'
import { isProgram } from './public/program.js'

// This is a decode-mode choice only. No formulas are selected here.
// Keep stateful requests, program edits and requests for explicitly editable
// given values on the full language route.
export function wantsEquation(text) {
  if (typeof text !== 'string' || text.length > 320 || /[{}<>:\n=]/.test(text)) return false
  if (
    /(?:연결|송금|전화|날씨|예약|검색|찾아|현재가|버튼|그래프|목록|기록|내역|입력칸|입력창|입력하면|추가|누르|시작해|그려|반복|추첨|무작위|하나씩|매번|가져와|어제|메시지|알려줄 때|실시간|기억해|기기)|\b(?:live|current|actual|today|weather|nearby|search|random|news|prices today|track|log|remind|monitor|record|history|database|chart|table of|vote|button|click|tap|press|on each|every time|editable|change|enter|show both|compare|list|timer|email|send|gps|online|alert)\b/i.test(
      text
    )
  )
    return false
  return /(?:필요한 양|양을 알고|얼마|몇 |몇개|몇분|며칠|몇달|몇 명|부피|크기|넓이|길이|면적|거리|반지름|둘레|높이|걸릴까|계산|무게|평균|수량|요금|비용|확률|각도|속도)|\b(?:how (?:much|many|long|heavy|often|fast|big|high|large|far|deep|tall|wide|old|short|steep)|amount of|volume|estimate|cost|distance|area|calculate|circumference|calculator|dimension|capacity|length|percent|slope|convert|what size|number of|average|ratio|percentage)\b/i.test(
    text
  )
}

function consistent(numbers, literals, text) {
  // The VM supplies editable variables for missing facts. Constants must
  // either be small coefficients, unit conversions or numbers in this turn.
  const allowed = new Set([0, 1, 2, 3, 4, 0.5, 3.14, 3.14159])
  if (/year|annual|월|년/i.test(text)) for (const n of [12, 52, 365]) allowed.add(n)
  if (/hours?|minutes?|seconds?|시간|초|분/i.test(text)) for (const n of [60, 3600]) allowed.add(n)
  if (/days?|week|일|주/i.test(text)) for (const n of [7, 24]) allowed.add(n)
  if (/화씨|섭씨|celsius|fahrenheit|temperature/i.test(text))
    for (const n of [5, 9, 32, 1.8]) allowed.add(n)
  if (/km|cm|ml|met(?:er|re)|percent|%|미터|킬로|퍼센트|백분/i.test(text))
    for (const n of [10, 100, 1000]) allowed.add(n)
  const near = (a, b) => Math.abs(a - b) < 1e-9
  for (const { value, kind } of numbers) {
    const candidates =
      kind === 'percent' ? [value, value / 100, 1 - value / 100, 1 + value / 100] : [value]
    if (!literals.some((n) => candidates.some((k) => near(k, n)))) return false
    for (const k of candidates) allowed.add(k)
  }
  return literals.every((n) => [...allowed].some((k) => near(n, k)))
}

// Treat model text as hostile. This is strictly an expression over numbers,
// editable scalar variables and a few pure functions. The VM parses, checks
// and executes the resulting program. Free identifiers define the controls.
export function equationProgram(text, raw) {
  if (typeof raw !== 'string' || !raw.trim() || raw.length > 200 || /[\n\r]/.test(raw.trim()))
    return null
  const expr = raw.trim()
  if (!/^[ a-zA-Z0-9_(),.+*/-]+$/.test(expr) || !/[+*/-]|(?:sqrt|abs|ceil|floor)\(/.test(expr))
    return null
  const variables = new Set()
  for (const m of expr.matchAll(/[a-zA-Z_][a-zA-Z0-9_]*/g)) {
    const [key] = m
    if (key === 'pi') continue
    if (/^\s*\(/.test(expr.slice(m.index + key.length))) {
      if (!['floor', 'ceil', 'abs', 'sqrt', 'min', 'max'].includes(key)) return null
      continue
    }
    if (
      !isName(key) ||
      !/^[a-zA-Z][a-zA-Z_]*$/.test(key) ||
      key.endsWith('_') ||
      key.includes('__')
    )
      return null
    variables.add(key)
  }
  if (!variables.size || variables.size > 6) return null
  try {
    const literals = (expr.match(/\d+(?:\.\d+)?|\.\d+/g) ?? []).map(Number)
    if (!consistent(quantities(text), literals, text)) return null
    const ko = /[가-힣]/.test(text)
    const body = [
      'app ' + titleOf(text),
      'section ' +
        (ko
          ? '추정한 계산식 · 같은 단위로 예시 값을 바꿔 주세요'
          : 'Estimated formula · edit the sample inputs'),
    ]
    // A user can inspect the exact generated expression in the rule editor.
    for (const name of variables) body.push('num ' + name + ' = 1')
    const denominators = [...expr.matchAll(/\/\s*([A-Za-z_]+)/g)]
      .map((m) => m[1])
      .filter((k) => variables.has(k))
    const safe = [...new Set(denominators)].map((k) => k + '!=0').join(' && ')
    body.push(
      'show ' + (ko ? '결과' : 'Result') + ' = ' + (safe ? safe + ' ? (' + expr + ') : "—"' : expr)
    )
    if (safe)
      body.push(
        'alert !(' +
          safe +
          ') => "' +
          (ko ? '분모에 0을 사용할 수 없어요' : 'Check the divisor') +
          '"'
      )
    const source = body.join('\n')
    return isProgram(source) ? { type: 'program', source } : null
  } catch {
    return null
  }
}

import { createMachine } from '../../public/program.js'

// Split declarations only at top level; separators inside quoted strings,
// tuples and argument lists stay part of the expression.
function fields(text) {
  const out = []
  let begin = 0,
    depth = 0,
    quote = ''
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quote) {
      if (c === '\\') i++
      else if (c === quote) quote = ''
    } else if (c === '"' || c === "'") quote = c
    else if (c === '[' || c === '(') depth++
    else if (c === ']' || c === ')') depth--
    else if (c === ',' && !depth) {
      out.push(text.slice(begin, i).trim())
      begin = i + 1
    }
  }
  if (depth || quote) throw Error('괄호 또는 따옴표가 닫히지 않았습니다')
  out.push(text.slice(begin).trim())
  return out
}
const defaults = {
  n: ['num', '0'],
  s: ['text', '""'],
  b: ['check', 'false'],
  d: ['date', '""'],
  t: ['time', '""'],
  p: ['paragraph', '""'],
  c: ['choice'],
  r: ['slider'],
}
function lower(line) {
  const a = line[0],
    body = line.slice(1).trim()
  if (a === '?' || a === '$' || a === ':')
    return fields(body).map((x) => {
      const m = x.match(/^([^\s=:]+)(?::([a-z]))?(?:\s*=\s*(.+))?$/)
      if (!m) throw Error('잘못된 선언 ' + x)
      const [, id, type, init] = m
      if (a !== '?') {
        if (type || (a === ':' && !init)) throw Error('상태 또는 파생식 확인')
        return (a === '$' ? 'state ' : 'let ') + id + ' = ' + (init ?? '[]')
      }
      const kind =
        type ??
        (/^["']/.test(init)
          ? 's'
          : /^(true|false)$/.test(init)
            ? 'b'
            : init?.startsWith('[')
              ? 'c'
              : 'n')
      if (!Object.hasOwn(defaults, kind)) throw Error('입력 타입 확인')
      const [op, fallback] = defaults[kind]
      if (!init && !fallback) throw Error('초기값 필요')
      const value =
        kind === 'r' ? fields(init.replace(/^\[|\]$/g, '')).join(',') : (init ?? fallback)
      return op + ' ' + id + ' = ' + value
    })
  if (a === '|') {
    const m = body.match(/^([^|]+)\|([^|]+)\|(.+)$/)
    if (!m) throw Error('표 제목과 열 확인')
    return ['table ' + m[1] + ' = ' + JSON.stringify(m[2].trim().split(/\s+/)) + ',' + m[3]]
  }
  const commands = {
    '!': 'button',
    '>': 'show',
    '@': 'list',
    '%': 'meter',
    '^': 'chart',
    '~': 'alert',
    '#': 'section',
    '&': 'fn',
  }
  return [commands[a] ? commands[a] + ' ' + body : line]
}
export function lowerProgram(source) {
  if (typeof source !== 'string' || source.length > 6144) throw Error('최대 길이 6144')
  const [title, ...lines] = source.trim().split(/\r?\n/)
  const code = [title.startsWith('app ') ? title : 'app ' + title.trim()],
    locations = [1]
  for (const [i, s] of lines.entries()) {
    const line = s.trim()
    if (!line || line.startsWith('//')) continue
    try {
      for (const x of lower(line)) {
        code.push(x)
        locations.push(i + 2)
      }
    } catch (e) {
      throw new SyntaxError(i + 2 + '행 ' + e.message)
    }
  }
  return { program: code.join('\n'), locations }
}
export function build(source) {
  const { program, locations } = lowerProgram(source)
  try {
    return { program, machine: createMachine(program) }
  } catch (e) {
    const n = Number(e.message.match(/line (\d+)/)?.[1])
    throw new SyntaxError(
      (n ? locations[n - 1] + '행 ' + program.split('\n')[n - 1] + ' · ' : '') + e.message
    )
  }
}
export function compile(source) {
  return build(source).program
}

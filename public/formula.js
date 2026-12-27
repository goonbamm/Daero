// A bounded arithmetic grammar. Labels are text, never variable lookups or code.
// Sum -> Product ((+|-) Product)*, Product -> Term ((*|/) Term)*
// Term -> '(' Sum ')' | [Label] Decimal [Unit]
const operators = {
  '+': (a, b) => a + b,
  '-': (a, b) => a - b,
  '*': (a, b) => a * b,
  '/': (a, b) => (b === 0 ? NaN : a / b),
}

export function parseFormula(source) {
  if (typeof source !== 'string' || !source || source.length > 240) return null
  const text = source.trim().replaceAll('×', '*').replaceAll('÷', '/').replaceAll('−', '-')
  const fields = []
  const program = []
  let pos = 0
  let operands = 0

  function peek() {
    while (pos < text.length && /\s/.test(text[pos])) pos++
    return text[pos]
  }

  function term(depth) {
    if (depth > 6) return false
    if (peek() === '(') {
      pos++
      if (!sum(depth + 1) || peek() !== ')') return false
      pos++
      return true
    }

    // Named numbers become inputs. Standalone numbers are constants.
    const match =
      /^(?:([\p{L}][\p{L} ]{0,23}?)\s*)?(\d{1,10}(?:\.\d{1,6})?)\s*(%|[\p{L}]{1,8})?/u.exec(
        text.slice(pos)
      )
    if (!match || ++operands > 12) return false
    const [, name, token, unit = ''] = match
    pos += match[0].length
    const value = Number(token)
    if (name) {
      const label = name.trim()
      if (fields.length >= 8 || fields.some((f) => f.label === label)) return false
      program.push({ index: fields.length, percent: unit === '%' })
      fields.push({ label, value, unit })
    } else {
      if (unit && unit !== '%') return false
      program.push({ value: unit === '%' ? value / 100 : value })
    }
    return true
  }

  function chain(next, symbols, depth) {
    if (!next(depth)) return false
    while (pos < text.length && symbols.includes(peek())) {
      const op = text[pos++]
      if (!next(depth)) return false
      program.push(op)
    }
    return true
  }

  function product(depth) {
    return chain(term, '*/', depth)
  }
  function sum(depth) {
    return chain(product, '+-', depth)
  }
  if (!sum(0) || peek() !== undefined || !fields.length || operands < 2) return null

  function evaluate(values) {
    if (!Array.isArray(values) || values.length !== fields.length) return null
    const stack = []
    for (const item of program) {
      if (typeof item === 'string') {
        const b = stack.pop()
        const a = stack.pop()
        const value = operators[item](a, b)
        if (!Number.isFinite(value)) return null
        stack.push(value)
      } else if ('value' in item) {
        stack.push(item.value)
      } else {
        const n = values[item.index]
        if (!Number.isFinite(n) || Math.abs(n) > 1e10) return null
        stack.push(item.percent ? n / 100 : n)
      }
    }
    return stack[0]
  }
  return { fields, evaluate }
}

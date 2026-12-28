import { isProgram, programLimit, createMachine } from './program.js'

// A model may spend most of a short request spelling out the editor UI.
// This optional dialect infers that boilerplate one complete line at a time.
// Desugaring produces ordinary, inspectable programs, with the same checks.
function expandBrief(s, first) {
  const pair = s.match(/^([\p{L}_][\p{L}\p{N}_]*)\s*=(?![=>])\s*(.+)$/u)
  if (!pair) return s
  const [, key, value] = pair
  const start = first ? 'app ' + key.replaceAll('_', ' ').trim() + '\n' : ''
  const assign = key + ' = ' + value
  if (/^-?\d+(?:\.\d+)?$/.test(value)) return start + 'num ' + assign
  if (/^(?:true|false)$/.test(value)) return start + 'check ' + assign
  if (/^"(?:[^"\\]|\\.)*"$/.test(value)) return start + 'text ' + assign
  let array = /^repeat\(.+\)$/.test(value)
  if (value.startsWith('[')) {
    try {
      array = Array.isArray(JSON.parse(value))
    } catch {}
  }
  if (array) return start + 'state ' + assign + '\nlist ' + key + ' = ' + key
  return start + 'let ' + assign + '\nshow ' + key + ' = ' + key
}

// A pure permutation needs the values from before the event. Sequential
// evaluation would overwrite a source. Lower just the closed permutations
// emitted by the goal decoder, never general assignments or authored code.
function simultaneous(line, prior, index) {
  const [head, changes, ...rest] = line.split('=>')
  if (!line.startsWith('button ') || !changes || rest.length || !changes.includes(';')) return line
  const pairs = changes
    .trim()
    .replace(/;$/, '')
    .split(';')
    .map((s) => s.trim().match(/^([\p{L}_][\p{L}_\p{N}]*)\s*=\s*([\p{L}_][\p{L}_\p{N}]*)$/u))
  if (pairs.length < 2 || pairs.length >= 16 || pairs.includes(null)) return line
  const names = pairs.map((m) => m[1])
  const old = '_snapshot' + index
  if (
    prior.includes(old) ||
    new Set(names).size !== pairs.length ||
    new Set(pairs.map((m) => m[2])).size !== pairs.length
  )
    return line
  if (pairs.some(([, a, b]) => a === b || !names.includes(b))) return line
  const moves = pairs.map(([, a, b]) => a + '=' + old + '[' + names.indexOf(b) + ']')
  const code =
    'state ' +
    old +
    ' = []\n' +
    head +
    '=> ' +
    old +
    '=[' +
    names.join(',') +
    ']; ' +
    moves.join('; ')
  return isProgram(prior + '\n' + code) ? code : line
}

// When the model produces only buttons and hidden state, show the actual
// state that the user will be changing. Avoid guessing at missing rules.
function reveal(source, view) {
  if (!view.every((v) => ['button', 'section'].includes(v.kind))) return source
  const m = createMachine(source)
  for (const [, key] of source.matchAll(/^state (\S+)\s*=/gm)) {
    if (key.startsWith('_')) continue
    const kind = Array.isArray(m.read(key)) ? 'list ' : 'show '
    const candidate = source + '\n' + kind + key + ' = ' + key
    if (isProgram(candidate)) source = candidate
  }
  return source
}

// Provider tokens are untrusted. Expose only complete prefixes which pass
// syntax, scope, evaluation and rendering limits. Never stream raw text to
// the DOM. End-of-transport and a valid, interactive final program are required.
export async function* programStream(tokens, { brief = false, assist = false } = {}) {
  let pending = '',
    source = '',
    published = '',
    count = 0
  function line(raw) {
    let s = raw.trim()
    if (!s || /^```(?:daero|genlet|text)?$/i.test(s)) return
    if (++count > 80 || s.length > 1024) throw new SyntaxError('Program too long')
    if (brief) s = expandBrief(s, !source)
    if (assist) s = simultaneous(s, source, count)
    if (!source && !s.startsWith('app ')) throw new SyntaxError('Expected app')
    source += (source ? '\n' : '') + s
    if (source.length > programLimit) throw new SyntaxError('Program too long')
    if (isProgram(source)) {
      published = source
      return { type: 'program', source }
    }
    // Some valid prefixes consist entirely of hidden declarations.
    if (published || !/^(?:state |let |section |app )/.test(s))
      throw new SyntaxError('Invalid program prefix')
  }
  for await (const token of tokens) {
    if (typeof token !== 'string' || token.length > 16384) throw new SyntaxError('Bad chunk')
    const parts = (pending + token).split('\n')
    pending = parts.pop()
    if (pending.length > 1024) throw new SyntaxError('Line too long')
    for (const raw of parts) {
      const next = line(raw)
      if (next) yield next
    }
  }
  if (pending.trim()) {
    const next = line(pending)
    if (next) yield next
  }
  if (!published || published !== source) throw new SyntaxError('No program')
  const view = createMachine(source).view
  if (
    !view.some(
      (v) => v.interactive || ['num', 'text', 'slider', 'choice', 'check'].includes(v.kind)
    )
  )
    throw new SyntaxError('No interaction')
  if (assist) {
    const visible = reveal(source, view)
    if (visible !== source) yield { type: 'program', source: visible }
  }
}

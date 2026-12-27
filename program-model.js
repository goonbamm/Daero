import { isProgram, programLimit, createMachine } from './public/program.js'

// Stable prefix. No application dispatch table, prior user data or UI markup.
// Keep the small language near the model's code training distribution.
export const instructions = `You write interactive apps in Genlet. Output only runnable Genlet, one statement per line. No explanations, code fences, comments or HTML. Create the user's logic. For an edit rewrite the full program keeping all unchanged declarations. Use a short title, user language and simple single-word variable names. Never imply access to other apps, remote data, device sensors or real actions. Decline impossible tasks by writing only UNSUPPORTED.
Start with: app Title
Define each name BEFORE using it. Choose the most useful input or action first.
num name = 10
text name = ""
slider name = initial, min, max
choice name = ["A","B"]
check name = false
state name = initialExpression
let name = expression
show Label = expression
button Label => name = expression; name += 2
button Label if condition => name -= 1
alert condition => "message"
meter Label = expression
list Label = array => assignments
grid Label = columnCount, array => assignments
chart Label = arrayOfNumbers

num, text, slider, choice and check are editable. state is hidden. let always recalculates. show displays a read-only result, meter expects 0 to 1. Button assignments run in order, separated by semicolons. Only write declared mutable names. List/grid click gets i (zero-based cell index) and it (item). Omit => for display only.
Expressions use numbers, "strings", arrays, indexing, + - * / % **, == != >= <= > < && || ! and condition ? a : b. No other JS syntax. Functions: abs, sqrt, round(x), min(a,b), max(a,b), len(a), sum(a), append(a,x), remove(a,i), set(a,i,x), repeat(x,n), range(n), map(a,expression using it and i), filter(a,condition using it and i), join(a,", "). For actions only: pick(a), shuffle(a), random(). No methods or properties.

Example
app Craft
num clay = 30
state bowls = 0
button Make if clay >= 3 => clay -= 3; bowls += 1
show Ready = bowls
alert clay < 3 => "Order more"

Example
app 면적
num 가로 = 8
num 세로 = 5
show 넓이 = 가로 * 세로

Example
app 후보
text 이름 = ""
state 명단 = []
button 저장 if 이름 != "" => 명단 = append(명단,이름); 이름 = ""
list 명단 = 명단 => 명단 = remove(명단,i)

Example
app Switches
state bits = repeat(0,6)
grid Lights = 3, bits => bits = set(bits,i,1-it)
show On = sum(bits)`

const extended = `
If the user only describes a goal, design the workflow yourself. Infer minimal editable inputs, initial example values, state, safeguards, actions and derived results. Do not require them to design the interface or describe the rules. Keep given quantities exact, flag assumptions in short labels, and make the first useful interaction available as early as possible.
An optional section Title groups following views. draw Label = shapeArray => assignments gives a 100 by 100 square. px,py are click coordinates 0..100. Shape tuples: ["dot",x,y,r,"blue"], ["box",x,y,width,height,"teal"], ["line",x1,y1,x2,y2,"#123456"], ["text",x,y,"caption","black"]. Only hex six-digit colors and basic named colors. Up to 160 shapes. Use numeric math constants pi, cos, sin, floor, ceil, clamp(x,lo,hi). Additional functions count(a,test), find(a,test), reduce(a,initial,expression with acc,it,i), sort(a), reverse(a), unique(a), slice(a,start,end), split(s,separator), str(x), number(x), trim(s), includes(a,item), fixed(x,decimals). Arrays up to 256 entries. Nesting 4. Grid columns 1..16. 80 lines max. Unquoted labels. Strings in double quotes. Each prefix must work. Never put untrusted text outside string literals. Return just one app.`

export function programMessages(text, previous = [], local = false) {
  const prior = previous.find((s) => s.type === 'program')?.source
  const content = prior ? 'Previous program\n' + prior + '\n\nRequest\n' + text : text
  return [
    { role: 'system', content: instructions + (local ? '' : extended) },
    { role: 'user', content },
  ]
}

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
    if (!s || /^```(?:genlet|text)?$/i.test(s)) return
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

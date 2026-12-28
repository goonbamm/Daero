// Korean request -> constrained, typed program -> Daero VM.
// Identifiers and values are copied from the input, never evaluated as code.
import { createNetwork } from './transformer-net.js'
import data from './transformer-weights.js'
import { compileIR } from './transformer-compiler.js'
import { valid, markProposal, proposalFor } from './schema.js'
import { createMachine } from './program.js'
import { mentionsMedication, missingCapability } from './capabilities.js'

const network = createNetwork(data)
const index = (values) => new Map(values.map((v, i) => [v, i]))
const unigram = index(data.chars),
  bigram = index(data.bis),
  token = index(data.tokens)
const types = { T: 'text', N: 'num', D: 'date', H: 'time' }
const numeric = ['SUM', 'MEAN', 'MIN', 'MAX', 'DELTA', 'CHART', 'GE', 'LE', 'LIMIT', 'TARGET']
const literals = ['GE', 'LE', 'LIMIT', 'TARGET']
const indexed = [...numeric, 'ASC', 'DESC', 'DISTINCT', 'UNIQUE', 'GROUP', 'REF']
const binary = ['ADD', 'SUB', 'MUL', 'DIV']
const unary = ['ABS', 'ROUND', 'CEIL', 'FLOOR']
const declarations = data.tokens.filter((k) => types[k] || k.startsWith('N:'))
const numDeclarations = declarations.filter((k) => k.startsWith('N'))
const numericString = (x) => /^\d/.test(x)
const ids = (values) =>
  values.map((t) => (typeof t === 'number' ? data.tokens.length + t : token.get(t)))

export function encodeRequest(text) {
  const words =
    text
      .normalize()
      .toLowerCase()
      .replace(/(?<=\d),(?=\d{3}(?:\D|$))/g, '')
      .match(/\d+(?:\.\d+)?|[가-힣a-z]/g) ?? []
  const x = words.map((t) => (numericString(t) ? '#' : t))
  return {
    words,
    chars: x.map((k) => unigram.get(k) ?? 1),
    bis: x.map((k, i) => bigram.get(k + (x[i + 1] ?? '$')) ?? 1),
  }
}

// Mask field types, references, numeric literals, stack arity and end-of-program.
// No question or program example is searched at inference time.
function parse(words, step) {
  const fields = [],
    ops = [],
    tokens = [],
    scores = []
  const letters = [],
    numbers = []
  for (let i = 0; i < words.length; i++) (numericString(words[i]) ? numbers : letters).push(i)
  let last = token.get('BOS')
  function next(allowed) {
    if (tokens.length >= 32 || !allowed.length) throw Error('Incomplete program')
    const logits = step(last)
    let choice,
      best = -Infinity
    for (const id of ids(allowed))
      if (logits[id] > best) {
        choice = id
        best = logits[id]
      }
    if (choice == null) throw Error('Invalid vocabulary')
    let mass = 0
    for (let i = 0; i < logits.length; i++) mass += Math.exp(logits[i] - best)
    scores.push(1 / mass)
    const pointer = choice >= data.tokens.length
    const value = pointer ? choice - data.tokens.length : data.tokens[choice]
    tokens.push(value)
    last = pointer ? token.get('COPY') : choice
    return value
  }
  const mode = next(['END', 'LOG', 'CALC', 'COUNTER'])
  if (mode === 'END') throw Error('No supported program')
  const used = (name) => ops.some((k) => k.op === name)
  let stack = 0
  for (;;) {
    const options = []
    if (!ops.length && fields.length < (mode === 'LOG' ? 4 : 2))
      options.push(...(mode === 'LOG' ? declarations : numDeclarations))
    if (mode === 'LOG' && fields.length) {
      options.push('END')
      const candidates = [
        'COUNT',
        'DONE',
        'UNIQUE',
        'DISTINCT',
        'PICK',
        'FIRST',
        'SHUFFLE',
        'ASC',
        'DESC',
        'GROUP',
      ]
      if (fields.some((x) => x.kind === 'num')) candidates.push(...numeric)
      for (const op of candidates) {
        if (used(op) || (!numbers.length && literals.includes(op))) continue
        if (['ASC', 'DESC', 'SHUFFLE'].includes(op) && ['ASC', 'DESC', 'SHUFFLE'].some(used))
          continue
        options.push(op)
      }
    } else if (mode === 'COUNTER' && fields.length) options.push('END')
    else if (mode === 'CALC' && fields.length) {
      if (stack === 0 && used('SHOW')) options.push('END')
      if (stack < 6) options.push('REF', 'ONE', 'HUNDRED')
      if (stack === 1) options.push('SHOW')
      if (stack >= 1) options.push(...unary)
      if (stack >= 2) options.push(...binary)
    }
    const t = next(options)
    if (t === 'END') break
    if (declarations.includes(t)) {
      const [kind, fixed] = t.split(':')
      let name = fixed
      if (!name) {
        const start = next(letters)
        const end = next(letters.filter((j) => j >= start && j - start < 12))
        name = words.slice(start, end + 1).join('')
        if (!/^[가-힣a-z]+$/.test(name)) throw Error('Unsafe field')
      }
      fields.push({ kind: types[kind], name })
      continue
    }
    const part = { op: t }
    if (indexed.includes(t)) {
      const refs = fields.flatMap((f, i) =>
        numeric.includes(t) && f.kind !== 'num' ? [] : ['I' + i]
      )
      part.index = Number(next(refs).slice(1))
    }
    if (literals.includes(t)) part.value = Number(words[next(numbers)])
    if (t === 'ONE' || t === 'HUNDRED') {
      part.op = 'CONST'
      part.value = t === 'ONE' ? 1 : 100
    }
    if (mode === 'CALC') {
      if (t === 'REF' || part.op === 'CONST') stack++
      else if (binary.includes(t) || t === 'SHOW') stack--
    }
    ops.push(part)
  }
  return {
    ir: { mode, fields, ops },
    tokens,
    minimum: Math.min(...scores),
    score: Math.exp(scores.reduce((a, b) => a + Math.log(b), 0) / scores.length),
  }
}
export function infer(text) {
  if (typeof text !== 'string' || text.length > 220 || !/[가-힣]/.test(text)) return null
  const { words, chars, bis } = encodeRequest(text)
  if (words.length < 2 || words.length > 80) return null
  try {
    const result = parse(words, network(chars, bis))
    const source = compileIR(result.ir)
    if (!source || !valid([{ type: 'program', source }]) || !createMachine(source).view.length)
      return null
    return { ...result, source }
  } catch {
    return null
  }
}

export function propose(text) {
  if (
    typeof text !== 'string' ||
    text.length > 220 ||
    missingCapability(text) ||
    mentionsMedication(text) ||
    /비밀번호|카드번호|처방|송금|결제|진단|[{}<>;=]|\n/.test(text)
  )
    return null
  const result = infer(text)
  if (!result || result.minimum < 0.1 || result.score < 0.7) return null
  const { source, ir, score } = result
  return markProposal(
    [{ type: 'program', source }],
    Object.freeze({
      source,
      score,
      minimum: result.minimum,
      caption: source.split('\n')[0].slice(4),
      isolated: true,
      examples: [],
      features: ['transformer'],
      interpretation: ['실험용 Transformer가 제안한 앱입니다. 항목과 계산을 확인하세요.'],
      ir,
    })
  )
}

// Only active in the opt-in standalone build. A preview and its commit share
// one immutable plan, never edited values. Discard the memo on each new turn.
export function withTransformer(book) {
  // Charge cold tensor setup to startup. Discard the result, including its program.
  infer('금액 기록하고 평균 보고 싶어')
  let recipes = false
  const drafts = new WeakMap()
  function attempt(text, previous, interim) {
    if (
      recipes ||
      typeof text !== 'string' ||
      /타이머|스톱워치|알람|알림|수정해|바꿔|삭제해|대신|취소해|추가해|지워|말고|[+*=]/.test(text)
    )
      return null
    const slot = previous && Object.isFrozen(previous) ? previous : null
    if (!interim && slot) {
      const prior = drafts.get(slot)
      drafts.delete(slot)
      if (prior?.text === text) return prior.prediction
    }
    const prediction = propose(text)
    if (interim && slot) drafts.set(slot, { text, prediction })
    return prediction
  }
  function run(text, previous, interim) {
    const result = attempt(text, previous, interim)
    const meta = proposalFor(result)
    if (
      meta &&
      meta.score >= 0.9 &&
      meta.minimum >= 0.35 &&
      (meta.ir.mode !== 'LOG' || meta.ir.ops.length > 0)
    )
      return result
    const prior = (interim ? book.interimPlanner : book.planner)(text, previous)
    return prior ?? result
  }
  return {
    ...book,
    planner: (text, previous) => run(text, previous, false),
    interimPlanner: (text, previous) => run(text, previous, true),
    disableForRecipes: (bool) => {
      recipes = bool
    },
  }
}

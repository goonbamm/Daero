// Research-only loader. Nothing in the browser imports an ID or a gold label.
// The source also contains Python solutions. We never parse or execute those.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const blobs = {
  train: 'be400482da3c53d61c1601ed701efba7d8e2efda',
  test: 'de4cefa486ff0bed6c89612e0e31d476c248c1a8',
}
const code = new Map([
  ['[OP_ADD]', '+'],
  ['[OP_SUB]', '-'],
  ['[OP_MUL]', '*'],
  ['[OP_DIV]', '/'],
])
export const hash = (s) => createHash('sha256').update(s).digest('hex')
export const skeleton = (s) =>
  s
    .normalize()
    .toLowerCase()
    .replace(/[0-9]+/g, '#')
    .replace(/[^\p{L}#]/gu, '')

// Keep the arithmetic exact for the admission decision. These pairs need not
// be reduced, since each operand is used once and there are at most six.
function apply(a, b, op) {
  const [x, u] = a,
    [y, v] = b
  if (op === '+') return [x * v + y * u, u * v]
  if (op === '-') return [x * v - y * u, u * v]
  if (op === '*') return [x * y, u * v]
  if (op === '/' && y !== 0n) return [x * v, u * y]
  return null
}

export function admit(id, sample) {
  const request = sample.question_ko
  const solution = sample.solution_abst_ko
  const answer = String(sample.answer_ko)
  if (
    typeof request !== 'string' ||
    typeof solution !== 'string' ||
    request.length > 155 ||
    !/[가-힣]/.test(request) ||
    /[0-9][.,][0-9]|[-−]\s*[0-9]|%|[\p{Cc}\p{Zl}\p{Zp}]/u.test(request) ||
    !/^-?[0-9]+(?:\.[0-9]+)?$/.test(answer)
  )
    return null
  const literals = request.match(/[0-9]+/g) ?? []
  const n = literals.length
  if (
    n < 2 ||
    n > 6 ||
    new Set(literals).size !== n ||
    literals.some((v) => !/^[1-9][0-9]{0,4}$/.test(v))
  )
    return null
  const program = [],
    stack = []
  const tokens = solution.trim().split(/\s+/)
  if (tokens.length !== 2 * n - 1) return null
  for (const t of tokens) {
    const op = code.get(t)
    if (op) {
      if (stack.length < 2) return null
      const b = stack.pop(),
        a = stack.pop()
      const result = apply(a, b, op)
      if (!result) return null
      program.push(op)
      stack.push(result)
    } else {
      const j = literals.indexOf(t)
      if (j < 0 || program.includes(j)) return null
      program.push(j)
      stack.push([BigInt(t), 1n])
    }
  }
  if (stack.length !== 1) return null
  const [[num, den]] = stack
  const scale = (answer.split('.')[1] ?? '').length
  if (num * 10n ** BigInt(scale) !== BigInt(answer.replace('.', '')) * den) return null
  return {
    id,
    request,
    values: literals.map(Number),
    program,
    answer,
    category: sample.category,
    mask: skeleton(request),
  }
}
export function readData(directory, group) {
  if (!Object.hasOwn(blobs, group)) throw new Error('Expected train or test')
  const raw = readFileSync(join(directory, group + '.json'))
  const git = createHash('sha1')
    .update('blob ' + raw.length + '\0')
    .update(raw)
    .digest('hex')
  if (git !== blobs[group]) throw new Error('Unexpected DMath file. See research/math/PLAN.md.')
  const pairs = Object.entries(JSON.parse(raw))
  const rows = pairs.map(([id, t]) => admit(id, t)).filter(Boolean)
  const known = new Set(pairs.map(([, t]) => skeleton(t.question_ko)))
  return { size: pairs.length, known, rows, digest: hash(raw) }
}
// Group identical numeral-masked questions together even when several
// variants appear in different parts of the file.
export const development = (row) =>
  parseInt(hash('daero-dev:' + row.mask).slice(0, 8), 16) % 5 === 0
export function split(directory, all = false) {
  const { rows, known, size, digest } = readData(directory, 'train')
  return {
    train: all ? rows : rows.filter((r) => !development(r)),
    dev: all ? [] : rows.filter(development),
    known,
    size,
    digest,
  }
}

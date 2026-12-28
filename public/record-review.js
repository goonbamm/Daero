// Only whole recognition hypotheses can win. The ordinary final transcript
// is still processed even if an edited preview was temporarily retained.
import { changedSpokenFact } from './outline-review.js'

export const book = (design) => design?.features?.includes('learned:records') === true
const clean = (text) => text.replace(/[\s.,!?。]/g, '')
const correction = /(?:아니|다시|말고|대신|수정|바꿔|제외|않|취소|추가|빼고|또는)/
const lostBoundary = (before, after) =>
  /[0-9]/.test(before) &&
  [...before.matchAll(/[0-9]+(?:\.[0-9]+)?/g)].some(
    (x) => !after.match(/[0-9]+(?:\.[0-9]+)?/g)?.includes(x[0])
  )

const near = (a, b) => {
  const plain = clean(a),
    next = clean(b)
  if (!plain || !next || correction.test(plain + next)) return false
  // A new candidate may update an ending or a spelling. It may not be
  // a much shorter sentence or an unrelated phrase from another turn.
  const n = Math.min(4, plain.length, next.length)
  return (
    next.length >= plain.length - 2 && plain.slice(0, n) === next.slice(0, n) && !lostBoundary(a, b)
  )
}

export function previewBook(primary, partial, candidate, current, edited) {
  if (!book(candidate) || candidate.score < 0.5 || !near(primary, partial)) return false
  if (edited && current?.source !== candidate.source) return false
  if (!book(current)) return true
  if (candidate.query.where.length < current.query.where.length) return false
  return !clippedName(candidate, current)
}

function clippedName(candidate, current) {
  if (!book(current) || !book(candidate)) return false
  const a = current.query,
    b = candidate.query
  if (a.op !== b.op || !a.target || b.target?.length !== a.target.length + 1) return false
  return (
    b.target.startsWith(a.target) &&
    /[을를이가은는의]$/.test(b.target) &&
    JSON.stringify(a.where) === JSON.stringify(b.where)
  )
}

export function preferBook(first, second, primary, alternative, visible, edited) {
  if (!book(alternative) || !near(first, second) || changedSpokenFact(first, second)) return false
  if (edited && visible?.source !== alternative.source) return false
  if (!book(primary))
    return alternative.score >= 0.75 && (!primary || visible?.source === alternative.source)
  const a = primary.query,
    b = alternative.query
  if (primary.source === alternative.source || a.where.length !== b.where.length) return false
  const terms = (q) => q.where.map((p) => [clean(p.column), p.cmp, clean(p.value)])
  if (JSON.stringify(terms(a)) !== JSON.stringify(terms(b))) return false
  // Prefer a corroborated two-syllable spelling over two detached
  // syllables only if the two whole transcripts agree after spacing.
  if (
    a.op === b.op &&
    a.target === b.target &&
    clean(first) === clean(second) &&
    a.where.some(
      (c, i) => /^[가-힣] [가-힣]$/.test(c.value) && b.where[i].value === clean(c.value)
    ) &&
    a.where.every(
      (c, i) =>
        c.value === b.where[i].value ||
        (/^[가-힣] [가-힣]$/.test(c.value) && b.where[i].value === clean(c.value))
    )
  )
    return true
  if (clippedName(primary, alternative)) return true
  if (clippedName(alternative, primary)) return false
  const summary = /(?:합계|총합|평균|최대|최소|최저|최고|가장|제일|건수|개수|몇\s*[건개명])/
  if (a.op === 'list' && b.op !== 'list' && summary.test(second) && !summary.test(first))
    return alternative.score >= 0.75 && (!b.target || clean(a.target).includes(clean(b.target)))
  return (
    a.op === b.op &&
    alternative.score >= 0.75 &&
    (primary.score < 0.35 ||
      (visible?.source === alternative.source && primary.score < alternative.score))
  )
}

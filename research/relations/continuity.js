import { writeKey } from '../../public/program.js'

// Only request-local, out-of-band state. Neither prompt nor identity is part
// of the executable, the download or the relation model's lexical features.
const ownership = new WeakMap()
const claims = new WeakMap()
export function ownerOf(proposal) {
  return ownership.get(proposal) ?? proposal
}
function words(text) {
  return text
    .normalize('NFC')
    .toLowerCase()
    .trim()
    .replace(/[.!?。]+$/gu, '')
    .replace(/\s+/gu, '')
}
export function describe(proposal, text) {
  const full = words(text)
  const neutral = full.replace(
    /(?:합계|평균|최댓?값|최솟?값|총합|건수)(?:은|는|이|가|을|를)?/g,
    '#'
  )
  claims.set(proposal, { full, neutral, write: writeKey(proposal.source, true) })
  return proposal
}
export function exact(proposal, text) {
  return !!proposal?.relation && claims.get(proposal)?.full === words(text)
}
export function continuation(a, b) {
  const x = claims.get(a),
    y = claims.get(b)
  if (!x || !y || x.write !== y.write) return false
  if (x.full === y.full || x.neutral === y.neutral) return true
  // Permit a transcript to finish. A different leading subject or write
  // schema always starts a separate scope. Never merge on the title alone.
  return x.full.length >= 4 && y.full.startsWith(x.full)
}

// The renderer uses turn.id as its owner boundary for inferred drafts.
// Give separate subjects opaque ids even when the old renderer receives
// byte-identical source in a single input turn. Exact resubmission has the
// original proposal identity. The regular committed base remains untouched.
export function createScope() {
  let session,
    entries = []
  return (turn, design) => {
    if (session !== turn.id) {
      session = turn.id
      entries = []
    }
    if (!design?.relation) return turn
    let entry = entries.findLast((e) => continuation(e.design, design))
    if (!entry) {
      entry = { id: {}, design }
      entries.push(entry)
      if (entries.length > 8) entries.shift()
    } else {
      if (!ownership.has(design)) ownership.set(design, ownerOf(entry.design))
      entry.design = design
    }
    return { ...turn, id: entry.id }
  }
}

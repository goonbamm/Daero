// Staged beside bridge.js in the disposable copy only. This protocol covers
// one submit with no concurrent edit, no recipe and a fresh starter session.
import { proposalFor, markProposal } from '../../../public/schema.js'

export function trial(source, infer, blocked, proposal, exact) {
  let worker, answer, take, fail, url, enabled, prepared
  const stats = { started: false, ready: false, used: false, trouble: null }
  function start(prime) {
    const boot = performance.now()
    url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
    worker = new Worker(url)
    stats.started = true
    answer = new Promise((resolve, reject) => {
      take = resolve
      fail = reject
    })
    // A dedicated worker failure is an observation, never a silent fallback.
    answer.catch(() => {})
    worker.onerror = (err) => {
      stats.trouble = err.message || 'startup'
      fail(Error(stats.trouble))
    }
    worker.onmessage = ({ data }) => {
      if (data.kind === 'ready') {
        stats.ready = true
        stats.readyMs = performance.now() - boot
        stats.primeMs = data.took
      } else if (data.kind === 'answer') {
        stats.workMs = data.took
        take(markProposal(data.answer, data.goal))
      }
    }
    if (prime) worker.postMessage({ kind: 'prepare' })
    stats.createMs = performance.now() - boot
  }

  globalThis.beginTrial = (arm) => {
    enabled = arm !== 'cold'
    if (arm === 'early') start(true)
  }
  globalThis.endTrial = () => {
    worker?.terminate()
    if (url) URL.revokeObjectURL(url)
    return stats
  }

  async function prepare(text, base) {
    stats.readyAtRequest = stats.ready
    let result = null
    if (!blocked(text)) {
      result = exact(proposalFor(base), text) ? base : proposal(infer(text), text)
      if (!result) {
        stats.used = true
        const startAt = performance.now()
        if (!worker) start(false)
        worker.postMessage({ kind: 'plan', text, base, previous: proposalFor(base) })
        result = await answer
        stats.waitMs = performance.now() - startAt
      }
    }
    prepared = { text, base, result }
  }
  return {
    submit(text, base, done) {
      if (!enabled) return done()
      globalThis.finished = prepare(text, base).then(done)
    },
    take(text, base, preview) {
      if (preview || prepared?.text !== text || prepared.base !== base)
        throw Error('Expected a single matching commit')
      stats.consumed = true
      const { result } = prepared
      prepared = undefined
      return result
    },
    active: () => enabled,
  }
}

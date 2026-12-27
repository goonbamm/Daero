import { plan, ready } from './plan.js'
import { valid, markProposal, proposalFor } from './schema.js'

function immutable(object) {
  if (object === null || typeof object !== 'object') return object
  for (const v of Object.values(object)) immutable(v)
  return Object.freeze(object)
}

function copy(specs) {
  if (!valid(specs)) throw new TypeError('Invalid app definition')
  return markProposal(immutable(structuredClone(specs)), proposalFor(specs))
}

const policies = ['eager', 'confirmed', 'guarded', 'final']

// One turn consumes replacement hypotheses, not deltas. A turn always reads
// from the last commit, even when the user has interacted with its preview.
// Application data lives in the renderer and never in the prompt snapshot.
export function createSession({
  initial = [],
  planner = plan,
  interimPlanner = planner === plan ? (text, base) => plan(text, base, undefined, true) : planner,
  policy = 'guarded',
  guard = ready,
  onChange = () => {},
} = {}) {
  if (!policies.includes(policy)) throw new TypeError('Unknown preview policy')
  let committed = copy(initial)
  let id = 0
  let active = null
  let state = Object.freeze({
    id,
    phase: 'committed',
    visible: committed,
    committed,
    design: proposalFor(committed),
    changed: false,
  })

  function emit(phase, visible) {
    const changed = JSON.stringify(state.visible) !== JSON.stringify(visible)
    state = Object.freeze({ id, phase, visible, committed, changed, design: proposalFor(visible) })
    const result = state
    onChange(result)
    return result
  }

  function begin(options = {}) {
    const mode = options.policy ?? policy
    if (!policies.includes(mode)) throw new TypeError('Unknown preview policy')
    active?.cancel()
    id++
    const base = committed
    let last = null
    let lastText = null
    let accepted = false

    function close(phase, visible) {
      active = null
      if (phase === 'committed') committed = visible
      return emit(phase, visible)
    }

    function consume(input, final) {
      if (active !== turn) return null
      if (typeof input !== 'string') throw new TypeError('Expected a complete transcript')
      if (!final && mode === 'final') return emit('waiting', base)
      const candidate = (final ? planner : interimPlanner)(input, base)
      const next = candidate === null ? null : copy(candidate)
      if (final) return next ? close('committed', next) : close('unrecognized', base)
      const key = JSON.stringify(next)
      const normalized = input.trim().normalize()
      if (normalized !== lastText || key !== last) {
        accepted =
          Boolean(next) &&
          (mode === 'eager' ||
            (mode === 'confirmed' && key === last) ||
            (mode === 'guarded' && guard(input, next, base)))
        last = key
        lastText = normalized
      }
      return accepted ? emit('preview', next) : emit('waiting', base)
    }

    const turn = Object.freeze({
      id,
      get active() {
        return active === turn
      },
      preview(text) {
        return consume(text, false)
      },
      commit(text) {
        return consume(text, true)
      },
      // For a model stream: stage each validated, cumulative prefix. Only
      // finish after the transport's explicit end marker. Cancel on failure.
      stage(specs) {
        if (active !== turn) return null
        return emit('preview', copy(specs))
      },
      finish(specs) {
        if (active !== turn) return null
        return close('committed', copy(specs))
      },
      cancel() {
        if (active !== turn) return null
        return close('cancelled', base)
      },
    })
    active = turn
    return turn
  }

  return Object.freeze({
    begin,
    get state() {
      return state
    },
    get active() {
      return active
    },
    replace(specs) {
      const next = copy(specs)
      return begin().finish(next)
    },
    cancel() {
      return active?.cancel() ?? null
    },
  })
}

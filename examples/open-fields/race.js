import { generate } from './designer.js'
import { modelTurn } from './device.js'

// Each slot owns its DOM and interpreter. Never copy values between two
// model outputs based on a guessed name match. A swap can be undone.
export function liveDesk({ mount, refresh, device = null, timing = {} }) {
  let generation = 0,
    turn,
    done = true,
    fast,
    spoken = '',
    phase = 'idle'
  let shown = null,
    offer = null,
    previous = null,
    lastTime = null
  let stopReason = ''
  const clock = timing.clock || (() => performance.now())
  const key = (text) => text.trim().normalize('NFC')
  const snapshot = () => ({
    shown,
    offer,
    previous,
    phase,
    spoken,
    done,
    lastTime,
    stopReason,
    generation,
  })
  const update = () => refresh(snapshot())
  function slot(route, spec, readyAt, confirmed) {
    const item = { route, spec, spoken, confirmed, dirty: false, generation, readyAt }
    item.display = mount(spec, () => {
      item.dirty = true
    })
    item.mountedAt = clock()
    return item
  }
  function promote(item) {
    if (shown?.confirmed || shown?.dirty) previous = shown
    shown = item
    offer = null
  }
  function propose(route, spec, readyAt, confirmed) {
    const same = (existing) =>
      existing?.route === route &&
      existing.spec.source === spec.source &&
      existing.spoken === spoken
    if (same(shown)) {
      if (shown.generation !== generation) {
        shown.mountedAt = clock()
        shown.readyAt = readyAt
      }
      shown.generation = generation
      shown.confirmed ||= confirmed
      return
    }
    if (same(offer)) {
      offer.generation = generation
      offer.confirmed = confirmed
      return
    }
    if (!confirmed && (shown?.dirty || (route === 'device' && fast))) return
    const item = slot(route, spec, readyAt, confirmed)
    // The explicit proposal matters even when the fast path returned a
    // real app. Never silently swap in an AI result over that design.
    if (shown?.dirty || (route === 'device' && fast)) {
      if (confirmed) offer = item
    } else promote(item)
  }
  function retract() {
    if (!shown || shown.confirmed || shown.dirty) return
    shown = previous
    previous = null
  }
  function nextTurn() {
    generation++
    const id = generation
    turn = device
      ? modelTurn({
          ...timing,
          device,
          onChange: (event) => {
            if (id !== generation || event.request !== spoken) return
            phase = event.phase
            if (['prepared', 'draft', 'complete'].includes(phase)) {
              const final = phase === 'complete'
              if (!fast || final) propose('device', event.program, event.ready, final)
            }
            if (phase === 'unsupported') {
              if (shown?.route === 'device' && shown?.generation === id) retract()
              stopReason = 'device'
            }
            if (phase === 'waiting' && !fast && shown?.route === 'device') retract()
            update()
          },
        })
      : null
    done = false
  }
  function enter(value, final = false) {
    if (typeof value !== 'string' || value.length > 200 || /[\u0000-\u001f\u007f]/.test(value))
      throw new TypeError('Invalid goal')
    if (done) {
      turn?.cancel()
      nextTurn()
    }
    const next = key(value)
    if (next !== spoken) retract()
    spoken = next
    stopReason = ''
    offer = null
    done = final
    lastTime = final ? clock() : null
    fast = generate(spoken)
    if (fast) propose('local', fast.program, clock(), final)
    if (phase !== 'generating' || !turn) phase = fast ? 'local' : 'idle'
    if (turn) turn.replace(spoken, final)
    else if (final && !fast) {
      phase = 'unsupported'
      stopReason = 'local'
      retract()
    }
    update()
  }
  function cancel() {
    generation++
    turn?.cancel()
    done = true
    offer = null
    phase = 'idle'
    spoken = ''
    lastTime = null
    stopReason = ''
    retract()
    update()
  }
  function switchDevice(next) {
    cancel()
    device?.close()
    device = next
  }
  function take() {
    if (!offer) return
    const selected = offer
    cancel()
    promote(selected)
    spoken = selected.spoken
    phase = selected.route
    update()
  }
  function back() {
    if (!previous) return
    const next = previous
    const current = shown
    cancel()
    shown = next
    previous = current
    spoken = shown.spoken
    phase = shown.route
    update()
  }
  return { enter, cancel, take, back, switchDevice, snapshot, close: () => switchDevice(null) }
}

import { createMachine } from '../../public/program.js'
import { generate } from './designer.js'

// Include all writable controls, including their guards, and the raw
// field types. In particular, dates and ordinary numbers are different.
function signature(result) {
  const declarations = result.program.source
    .split('\n')
    .filter((line) => /^(?:text|num|check|slider|choice|state|button|list|grid|draw) /.test(line))
  return JSON.stringify([result.fields, declarations])
}

export function createJournal() {
  let saved = null
  let live = null
  let awaiting = null

  const snapshot = (phase) => ({ phase, current: live, next: awaiting })
  function commit(value) {
    saved = live = value
    awaiting = null
    return snapshot('applied')
  }
  function cancel() {
    awaiting = null
    if (live?.dirty) saved = live
    else live = saved
    return snapshot('cancelled')
  }
  function submit(goal, final = true) {
    awaiting = null
    const result = generate(goal)
    if (!result) {
      if (final) cancel()
      return snapshot(final ? 'unsupported' : 'listening')
    }
    const shape = signature(result)
    const base = [live, saved].find((candidate) => candidate?.shape === shape)
    if (live?.dirty && base !== live && !final) return snapshot('listening')
    const source = result.program.source
    let machine
    if (base?.result.program.source === source) machine = base.machine
    else if (base) {
      try {
        machine = base.machine.fork(source, { sameTurn: true })
      } catch {
        // The preview could not represent all existing records. Never reset
        // the old machine silently to make a new view render.
        if (final) cancel()
        return snapshot(final ? 'unsupported' : 'listening')
      }
    } else machine = createMachine(source)
    const candidate = { machine, shape, dirty: base?.dirty ?? false, goal, result }
    if (live?.dirty && base !== live) {
      awaiting = candidate
      return snapshot('confirm')
    }
    if (final) return commit(candidate)
    live = candidate
    return snapshot('draft')
  }
  function change(method, ...args) {
    if (!live) return false
    try {
      if (!live.machine[method](...args)) return false
    } catch {
      return false
    }
    live.dirty = true
    // Editing the current form cancels any outstanding reset request.
    awaiting = null
    return true
  }
  return Object.freeze({
    get current() {
      return live
    },
    get next() {
      return awaiting
    },
    submit,
    cancel,
    confirm: () => (awaiting ? commit(awaiting) : cancel()),
    set: (name, value) => change('set', name, value),
    press: (id, index) => change('press', id, index),
    undo: () => change('undo'),
  })
}

import { createMachine } from '../../../public/program.js'
import { lower } from '../lower.js'
import { decode } from '../codec.js'

export function execute(source, steps) {
  const m = createMachine(source)
  let checks = 0,
    undos = 0
  function act(f) {
    const before = JSON.stringify(m.view)
    if (!f()) throw Error('disabled action')
    const after = JSON.stringify(m.view)
    if (!m.undo() || JSON.stringify(m.view) !== before) throw Error('undo')
    if (!f() || JSON.stringify(m.view) !== after) throw Error('replay')
    undos++
  }
  for (const [k, key, expected] of steps) {
    if (k === 'set') {
      for (const [name, value] of Object.entries(key)) {
        const field = m.view.find((v) => v.label === name)
        if (!field) throw Error('field ' + name)
        if (field.value !== value) act(() => m.set(name, value))
      }
    } else if (k === 'press') act(() => m.press(key, expected))
    else {
      const parts = m.view.filter((v) => v.label === key)
      if (k !== 'expect' || parts.length !== 1) throw Error('missing ' + key)
      if (JSON.stringify(parts[0].value) !== JSON.stringify(expected)) {
        throw Error('mismatch ' + key + ' ' + JSON.stringify(parts[0].value))
      }
      checks++
    }
  }
  return { checks, undos }
}
export function replay({ id, packet, negative, steps }) {
  const source = lower(packet).source
  const stats = execute(source, steps)
  const wrong = lower(negative).source
  let caught = false
  try {
    execute(wrong, steps)
  } catch (e) {
    if (!e.message.startsWith('mismatch ')) throw e
    caught = true
  }
  return { id, slots: decode(packet).length, source, ...stats, caught }
}

// Fixed before the first open-suite run. A label or layout is not a
// numerical answer. Require a single visible result to remain correct when
// the free inputs change together. Roles can appear in any order.
import { createMachine } from '../../public/program.js'
import { outcomes, checkNew } from './fresh.js'
import { checkTransfer } from './transfer.js'

const tests = {
  product: [(a, b) => a * b],
  cylinder: [
    (radius, height) => Math.PI * radius ** 2 * height,
    (diameter, height) => (Math.PI * diameter ** 2 * height) / 4,
  ],
  ratio: [(amount, rate) => amount / rate],
  perimeter: [(width, height) => 2 * (width + height)],
  sector: [
    (radius, degrees) => (Math.PI * radius ** 2 * degrees) / 360,
    (radius, radians) => (radius ** 2 * radians) / 2,
  ],
  nights: [
    (charge, perNight) => charge / perNight,
    (charge, watts, hours) => charge / (watts * hours),
    (charge, perNight) => Math.floor(charge / perNight),
    (charge, watts, hours) => Math.floor(charge / (watts * hours)),
  ],
  cone: [
    (radius, height) => (Math.PI * radius ** 2 * height) / 3,
    (diameter, height) => (Math.PI * diameter ** 2 * height) / 12,
  ],
  pyramid: [
    (side, height) => (side ** 2 * height) / 3,
    (baseArea, height) => (baseArea * height) / 3,
  ],
  mix: [(a, x, b, y) => (a * x + b * y) / (a + b)],
  shadow: [
    (height, degrees) => height / Math.tan((Math.PI * degrees) / 180),
    (height, radians) => height / Math.tan(radians),
    (height, distance, lamp) => (distance * height) / (lamp - height),
  ],
  intervals: [(length, space) => Math.ceil(length / space) + 1],
  floorRatio: [(total, perUnit) => Math.floor(total / perUnit)],
}
function* orders(keys) {
  if (keys.length === 0) {
    yield []
    return
  }
  for (const key of keys)
    for (const rest of orders(keys.filter((k) => k !== key))) yield [key, ...rest]
}
export function checkOpen(row, source, build = createMachine) {
  if (Object.hasOwn(outcomes, row.test)) {
    try {
      return checkNew(row, build, source, orders)
    } catch {
      return false
    }
  }
  if (!Object.hasOwn(tests, row.test)) return checkTransfer(row, source, build)
  try {
    const m = build(source)
    const names = m.view.filter((v) => v.kind === 'num').map((v) => v.label)
    const functions = tests[row.test].slice()
    if (row.id === 'barrel') functions.push((length, width, depth) => length * width * depth)
    const values = [
      [13, 4, 33, 6],
      [7, 3, 29, 15],
      [23, 9, 55, 2],
      [31, 14, 47, 11],
    ]
    for (const f of functions) {
      if (f.length !== names.length) continue
      for (const args of orders(names)) {
        let remaining = m.view.filter((v) => v.kind === 'show').map((v) => v.id)
        for (const input of values) {
          const expected = f(...input)
          try {
            for (const [i, name] of args.entries())
              if (!m.set(name, input[i])) throw Error('invalid input')
            const results = m.view
            remaining = remaining.filter((id) => {
              const y = results[id]?.value
              return (
                typeof y === 'number' &&
                Math.abs(y - expected) < Math.max(0.006, Math.abs(expected) * 0.002)
              )
            })
          } catch {
            remaining = []
          }
          if (!remaining.length) break
        }
        if (remaining.length) return true
      }
    }
  } catch {}
  return false
}

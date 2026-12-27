// Fixed before the final run. This is a small authored challenge, not a
// random sample of users. Allow several conventional modelling choices.
// Paving assumes square slabs and either no reuse or perfect reuse of cuts.
// Payout includes both people. A fixed fare is deducted once.
export const outcomes = {
  drainRound: [
    (r, h, f) => (Math.PI * r * r * h) / f,
    (d, h, f) => (Math.PI * d * d * h) / (4 * f),
  ],
  perimeterCost: [(a, b, p) => 2 * (a + b) * p],
  coneMass: [
    (r, h, density) => (Math.PI * r * r * h * density) / 3,
    (d, h, density) => (Math.PI * d * d * h * density) / 12,
  ],
  batchEnergy: [
    (items, output, power) => (items / output) * power,
    (items, duration, power) => items * duration * power,
    (items, perItem) => items * perItem,
  ],
  semicircle: [(radius) => Math.PI * radius, (diameter) => (Math.PI * diameter) / 2],
  tiles: [
    (width, height, side) => Math.ceil(width / side) * Math.ceil(height / side),
    (width, height, side) => Math.ceil((width * height) / (side * side)),
  ],
  payback: [
    (cost, rent) => cost / rent,
    (cost, rent) => Math.ceil(cost / rent),
    (cost, rent, upkeep) => cost / (rent - upkeep),
    (cost, rent, upkeep) => Math.ceil(cost / (rent - upkeep)),
  ],
  load: [(limit, a, b, c) => limit - a - b - c],
  lunches: [(cash, fare, price) => Math.floor((cash - fare) / price)],
  weighted: [(pool, a, b) => (pool * a) / (a + b)],
  // Four extra quantitative contracts for everyday.jsonl. Speeds and
  // dimensions share units. Treat a discount as percentage points.
  approach: [(distance, a, b) => distance / (a + b)],
  cutout: [(w, h, x, y) => w * h - x * y],
  original: [(price, percent) => price / (1 - percent / 100)],
  returnSpeed: [(a, b) => (2 * a * b) / (a + b)],
}

// One invariant output across four changed inputs, plus any stated initial
// quantity. For the tip pool require its complement too. The driver checks
// control behaviour. It cannot establish whether the labels are sensible.
export function checkNew(row, build, source, orders) {
  const m = build(source)
  const fields = m.view.filter((v) => v.kind === 'num')
  const names = fields.map((v) => v.label)
  if (row.given && !fields.some((f) => f.value === row.given)) return false
  for (const f of outcomes[row.test]) {
    if (names.length !== f.length) continue
    for (const args of orders(names)) {
      const outputs = m.view.filter((v) => v.kind === 'show').map((v) => v.id)
      let choices = outputs.slice(),
        other = outputs.slice()
      for (const input of [
        [97, 18, 7, 4],
        [79, 22, 3, 6],
        [121, 17, 8, 2],
        [56, 5, 2, 7],
      ]) {
        const expected = f(...input)
        try {
          for (const [i, name] of args.entries())
            if (!m.set(name, input[i])) throw Error('invalid input')
          const results = m.view
          const close = (id, y) =>
            typeof results[id]?.value === 'number' &&
            Math.abs(results[id].value - y) < Math.max(0.006, Math.abs(y) * 0.002)
          choices = choices.filter((id) => close(id, expected))
          if (row.test === 'weighted') other = other.filter((id) => close(id, input[0] - expected))
        } catch {
          choices = []
        }
        if (!choices.length || !other.length) break
      }
      if (choices.length && other.length) return true
    }
  }
  return false
}

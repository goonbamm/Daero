// A separate trial. Enter the same observations the first time the two
// requested controls appear, even when the direction is unknown. Keep
// observing these exact rows without resetting the app after each revision.
import { fromDOM, fromVM } from './probe.js'

const norm = (s) => s.toLowerCase().replace(/[ _]/g, '')
const pairs = [
  ['A', 12],
  ['B', 15],
  ['A', 20],
]
const absent = { observed: false, entered: false, ranked: false }

function check(goal, client, records, output, final) {
  const shape = client.shape()
  const key = shape.find(([label, t]) => t === 'text' && norm(label) === norm(goal.keys[0]))
  const field = shape.find(([label, t]) => t === 'num' && norm(label) === norm(goal.measures[0][1]))
  if (shape.length !== 2 || !key || !field) return absent
  const entered = records() === 0
  if (entered) {
    for (const [k, value] of pairs) {
      if (!client.set(key[0], k) || !client.set(field[0], value) || !client.record()) return absent
    }
  }
  function read(afterDeletion) {
    const { headers, rows } = client.table()
    const expected = afterDeletion
      ? [
          ['A', 1, 12],
          ['B', 1, 15],
        ]
      : [
          ['A', 2, 16],
          ['B', 1, 15],
        ]
    if (
      !headers ||
      norm(headers[0]) !== norm(key[0]) ||
      !norm(headers[2]).includes(norm(field[0])) ||
      records() !== (afterDeletion ? 2 : 3) ||
      rows.length !== 2 ||
      !expected.every((e) => rows.some((r) => e.every((v, j) => r[j] === v)))
    )
      return absent
    const winner = expected[Number((goal.rank === 'low') !== afterDeletion)]
    // The bidirectional interim display cannot pass a directional test.
    const [group, value] = output()
    const ranked = rows[0][0] === winner[0] && group === winner[0] && value === String(winner[2])
    return { observed: true, entered, ranked }
  }
  const current = read(false)
  if (!final || !current.observed) return current
  if (!client.remove(2)) return absent
  const deleted = read(true)
  if (!client.undo()) return absent
  const restored = read(false)
  if (!deleted.observed || !restored.observed) return absent
  return { ...current, ranked: current.ranked && deleted.ranked && restored.ranked }
}

export function observeDOM(goal, root, final) {
  if (!root) return absent
  try {
    return check(
      goal,
      fromDOM(root),
      () => root.querySelectorAll('.pg-list button').length,
      () => [...root.querySelectorAll('output')].map((v) => v.value),
      final
    )
  } catch {
    return absent
  }
}
export function observeVM(goal, m) {
  if (!m) return absent
  try {
    return check(
      goal,
      fromVM(m),
      () => m.view.find((v) => v.kind === 'list').value.length,
      () => m.view.filter((v) => v.kind === 'show').map((v) => String(v.value)),
      true
    )
  } catch {
    return absent
  }
}

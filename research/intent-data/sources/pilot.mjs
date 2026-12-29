// Each branch produces a single required display. The writer only sees the
// plain-language contract. The Python oracles do not import this module.
const total = ['gSum', '$', 0, 1]
const cap = ['const', 10000]
const latest = ['upsert', ['table', '$', 0, 1]]
const byKey = ['append', ['table', total, 0, 1]]
export default {
  D01: [byKey, latest],
  D02: [['append', ['table', ['gHigh', '$', 0, 1], 0, 1]], latest],
  D03: [['append', ['show', ['sum', '$', 1]]], byKey],
  D04: ['ge', 'gt'].map((op) => [
    'append',
    ['show', ['count', ['where', '$', [op, 0, ['const', 20]]]]],
  ]),
  D05: [
    ['append', ['table', ['gSum', '$', 0, ['min', 1, cap]], 0, ['min', 1, cap]]],
    ['append', ['table', total, 0, ['min', 1, cap]]],
  ],
  D06: ['and', 'or'].map((op) => ['upsert', ['list', ['where', '$', [op, 1, 2]], 0]]),
  D07: [byKey, ['append', ['table', total, 0, ['sub', 1, ['mean', total, 1]]]]],
  D08: ['bottom', 'top'].map((op) => ['upsert', ['list', [op, '$', 1], 0]]),
}

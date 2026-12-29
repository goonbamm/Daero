import assert from 'node:assert/strict'
import { tests } from './steps.mjs'
const fmt = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 8 })
export const visible = (v) => (typeof v === 'number' ? fmt.format(v) : String(v))
export function binding(token, reason, focus) {
  const vm = [],
    ui = [],
    coverage = []
  const out = { token, reason, vm, ui, coverage }
  if (focus) out.focus = focus
  let refs = []
  const note = (...c) => refs.push(ui.push(c) - 1)
  const obj = {
    out,
    vm,
    ui,
    coverage,
    set(name, value) {
      vm.push(['set', name, value])
      ui.push(['fill', '[data-variable=' + JSON.stringify(name) + ']', value])
    },
    press(name, index, where) {
      if (index == null) vm.push(['press', name])
      else vm.push(['press', name, index])
      ui.push(['click', where ?? { button: name }])
    },
    expect(name, value, options, selector, visibleValue) {
      const array = Array.isArray(value)
      const t = array && Array.isArray(value[0])
      vm.push(options ? ['expect', name, value, options] : ['expect', name, value])
      const el =
        selector ?? (t ? '.pg-table tbody' : array ? '.pg-list:has(> div.pg-cell)' : 'output')
      note(
        array ? 'lines' : 'text',
        el,
        visibleValue ?? (array ? value.flat().map(visible) : visible(value))
      )
    },
    note,
    checkpoint() {
      assert(refs.length > 0)
      coverage.push(refs)
      refs = []
    },
  }
  return obj
}
export function translate(
  id,
  token,
  {
    reason,
    fields,
    save,
    label,
    ref,
    column,
    selector,
    options,
    display,
    mapping,
    prepare,
    entry,
    program,
  }
) {
  const b = binding(token, reason, column == null ? { label } : { label, column })
  if (prepare) prepare(b)
  for (const step of program ?? tests[id]) {
    for (const { rows, expect } of step) {
      for (const row of rows) {
        if (ref && row.length === 1) {
          b.set(ref, row[0])
          continue
        }
        if (entry) {
          entry(b, row)
          continue
        }
        const values = mapping ? mapping(row) : row
        assert.equal(values.length, fields.length)
        fields.forEach((k, i) => b.set(k, values[i]))
        if (save) b.press(save)
      }
      b.expect(
        label,
        expect,
        options ?? (Array.isArray(expect) ? { unordered: true } : null),
        selector,
        display?.(expect)
      )
    }
    b.checkpoint()
  }
  return b.out
}

import { createMachine } from '../../public/program.js'

export function controls(ko) {
  return ko
    ? {
        add: '기록',
        select: '전체 기록',
        save: '수정 저장',
        remove: '선택한 기록 삭제',
        cancel: '수정 취소',
      }
    : { add: 'Add', select: 'Records', save: 'Save', remove: 'Remove', cancel: 'Cancel' }
}

// A snapshot can only flow to a new question through exactly the same
// ordered, typed columns. A label reused for a different role cannot match.
function signature(app) {
  return JSON.stringify([app.ko, !!app.query.target, app.columns.map((x) => [x.key, x.kind])])
}

export function journal() {
  const saved = new Map()
  return {
    open(next) {
      const current = saved.get(next.question)
      if (current) return current
      const same = signature(next)
      for (const previous of Array.from(saved.values()).reverse()) {
        if (signature(previous) !== same) continue
        const data = previous.machine.read('_rows')
        if (!data.length) break
        const copy = previous.machine.fork(next.source, {
          sameTurn: previous.summary !== next.summary,
        })
        if (copy.read('_rows') !== data) break
        if (copy.read('_edit') >= 0) copy.press(controls(next.ko).cancel)
        return { ...next, machine: copy, copied: true }
      }
      return next
    },
    save(app) {
      if (app.preview) return
      app.copied = false
      saved.delete(app.question)
      saved.set(app.question, app)
    },
    list() {
      return [...saved.values()].reverse()
    },
  }
}

// Sample rows are illustrative only. They live on a fresh machine and
// never enter a user's notebook, a subsequent proposal, or an export.
export function preview(app) {
  const machine = createMachine(app.source)
  const { add } = controls(app.ko)
  for (const [i, target] of [18, 9, 26, 15].entries()) {
    const other = i === 2
    if (app.query.target) {
      const item = app.columns[0]
      const demo = (app.ko ? '예시 ' : 'Sample ') + (i + 1)
      machine.set(item.key, item.kind === 'num' ? target : demo)
    }
    for (const [j, test] of app.filters.entries()) {
      const { key, initial, cmp } = test
      const excluded = other && j === 0
      let value = initial
      if (cmp === '=') {
        if (excluded) {
          const alt = initial === '다른 예시' || !app.ko ? 'Example B' : '다른 예시'
          value =
            typeof initial === 'number'
              ? initial + 1
              : String(initial).toLowerCase() === alt.toLowerCase()
                ? 'A'
                : alt
        }
      } else value += (cmp[0] === '>' ? 1 : -1) * (excluded ? -2 : i + 1)
      machine.set(key, value)
    }
    if (!machine.press(add)) throw Error('Cannot add illustrative row')
  }
  const first = machine.read('_rows')[0]
  app.columns.forEach((column, i) => machine.set(column.key, first[i]))
  return { ...app, machine, copied: false, preview: app }
}

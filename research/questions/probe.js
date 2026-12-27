// The oracle sees the test task and public controls only. The app gets
// the utterance. Check normalized captions, changed aggregates, ranking
// and (for multiple axes) two keys differing in just one component.
const normalize = (s) => s.toLowerCase().replace(/[ _]/g, '')
const aggregate = (op, xs) => {
  const sum = xs.reduce((a, b) => a + b, 0)
  switch (op) {
    case 'net':
    case 'sum':
      return sum
    case 'min':
      return Math.min(...xs)
    case 'max':
      return Math.max(...xs)
    case 'mean':
      return sum / xs.length
    case 'rate':
      return (100 * sum) / xs.length
    case 'count':
      return xs.length
  }
  throw Error('Unknown metric')
}

export function verify(goal, client) {
  try {
    const keys = goal.keys.map(normalize)
    const measures = goal.measures.map(([op, v]) => [op, normalize(v)])
    const fields = new Map()
    for (const [op, v] of measures) {
      if (op === 'net') {
        fields.set('revenue', 'num')
        fields.set('materialcost', 'num')
      } else if (op !== 'count') fields.set(v, op === 'rate' ? 'check' : 'num')
    }
    const names = [...fields.keys()]
    const shape = client.shape()
    if (
      shape.length !== keys.length + fields.size ||
      !keys.every((k) => shape.some(([name, kind]) => kind === 'text' && k === normalize(name))) ||
      ![...fields].every(([k, t]) =>
        shape.some(([name, kind]) => kind === t && k === normalize(name))
      )
    )
      return false
    const inputs = [...keys, ...names].map((k) => shape.find(([name]) => normalize(name) === k)[0])
    const records = []
    function valid() {
      const { headers, rows, leader } = client.table()
      if (!headers) return false
      const targets = keys.map((k) => headers.findIndex((h) => normalize(h) === k))
      if (targets.some((j) => j < 0)) return false
      const groups = new Map()
      for (const { tuple, samples } of records) {
        const k = JSON.stringify(tuple)
        if (!groups.has(k)) groups.set(k, [])
        groups.get(k).push(samples)
      }
      if (groups.size !== rows.length) return false
      const expect = [...groups].map(([k, list]) => ({
        tuple: JSON.parse(k),
        numbers: measures.map(([op, v]) =>
          aggregate(
            op,
            list.map((item) =>
              op === 'net' ? item.get('revenue') - item.get('materialcost') : item.get(v)
            )
          )
        ),
      }))
      const matches = (row, item) => targets.every((j, n) => row[j] === item.tuple[n])
      const columns = new Set(targets)
      for (const [i, [, v]] of measures.entries()) {
        const c = headers.findIndex(
          (h, j) =>
            !columns.has(j) &&
            normalize(h).includes(v) &&
            expect.every((item) => {
              const row = rows.find((r) => matches(r, item))
              return row && typeof row[j] === 'number' && Math.abs(row[j] - item.numbers[i]) < 1e-6
            })
        )
        if (c < 0) return false
        columns.add(c)
      }
      if (goal.rank) {
        const best = Math[goal.rank === 'high' ? 'max' : 'min'](...expect.map((m) => m.numbers[0]))
        const winning = expect.filter((m) => m.numbers[0] === best)
        if (
          !winning.some((item) => matches(rows[0], item)) ||
          !winning.every((item) => leader.includes(item.tuple.join(' / ')))
        )
          return false
      }
      return true
    }
    for (let i = 0; i < 3 + keys.length; i++) {
      const tuple = keys.map((_, k) =>
        (i === 1 && k === 0) || (i >= 3 && i - 2 === k) ? 'B' + k : 'A' + k
      )
      const samples = new Map(
        names.map((name, j) => [
          name,
          fields.get(name) === 'check'
            ? [1, 0, 0, 1, 0, 1][i]
            : [4, 9, 22, 7, 31, 6][i] * (j + 1) + j,
        ])
      )
      const data = [...tuple, ...samples.values()]
      if (!inputs.every((name, j) => client.set(name, data[j]))) return false
      if (!client.record()) return false
      records.push({ tuple, samples })
      if (!valid()) return false
    }
    // Deletion must recompute. Also require an undo which restores the result.
    const last = records.pop()
    if (!client.remove(records.length) || !valid()) return false
    records.push(last)
    return client.undo() && valid()
  } catch {
    return false
  }
}

export function fromVM(m) {
  const view = (kind) => m.view.find((v) => v.kind === kind)
  return {
    shape: () =>
      m.view.filter((v) => ['num', 'text', 'check'].includes(v.kind)).map((v) => [v.label, v.kind]),
    set: (name, x) => m.set(name, m.view.find((v) => v.label === name).kind === 'check' ? !!x : x),
    record: () => m.press(view('button').id),
    remove: (i) => m.press(view('list').id, i),
    undo: () => m.undo(),
    table: () => ({
      headers: view('table').headers,
      rows: view('table').value,
      leader: String(view('show')?.value),
    }),
  }
}

export function fromDOM(root) {
  const all = (selector) => [...root.querySelectorAll(selector)]
  const fields = () => all('.pg-input input')
  const click = (el) => {
    if (!el || el.disabled) return false
    el.click()
    return true
  }
  return {
    shape: () =>
      fields().map((f) => [
        f.ariaLabel,
        { number: 'num', checkbox: 'check', text: 'text' }[f.type],
      ]),
    set: (name, x) => {
      const f = fields().find((f) => f.ariaLabel === name)
      if (f.type === 'checkbox') f.checked = !!x
      else f.value = x
      f.dispatchEvent(new Event('input', { bubbles: true }))
      return !f.hasAttribute('aria-invalid')
    },
    record: () => click(root.querySelector('.pg-actions button')),
    remove: (i) => click(all('.pg-list button')[i]),
    undo: () => click(root.querySelector('.pg-back')),
    table: () => ({
      headers: all('table th').map((x) => x.textContent),
      rows: all('table tbody tr').map((tr) =>
        [...tr.cells].map((c) =>
          c.classList.contains('pg-numeric')
            ? Number(c.textContent.replaceAll(',', ''))
            : c.textContent
        )
      ),
      leader: all('output')
        .map((x) => x.value)
        .join(' '),
    }),
  }
}

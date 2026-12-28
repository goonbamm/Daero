// Shared DOM-only interaction probe. Passed by value into offline Chromium.
export function checkInputs({ arm, g, exported, example }) {
  const base = exported
    ? document
    : document.querySelector('#' + arm + ' .preview').firstElementChild.shadowRoot
  const q = (s) => base.querySelector(s)
  const list = (s) => [...base.querySelectorAll(s)]
  const fail = (reason) => {
    throw Error(g.id + ' ' + arm + ' ' + reason)
  }
  const field = (name) => list('input').find((x) => x.dataset.variable === name)
  const label = field('이름') ?? field('분류')
  const add = list('button').find((b) => b.textContent.trim() === '추가')
  const input = field(g.unit)
  if (!input || !add || !input.getClientRects().length || !add.getClientRects().length)
    fail('missing field or action')
  const t = g.threshold
  const threshold = list('input[type=number]').filter((x) => x !== input && x.valueAsNumber === t)
  if (t !== null && threshold.length !== 1) fail('missing cutoff')
  const set = (el, val) => {
    if (!el) fail('expected an input')
    el.value = String(val)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    if (el.getAttribute('aria-invalid') === 'true') fail('input refused')
  }
  const number = (x) => {
    const v = Number(x.replaceAll(',', ''))
    if (!Number.isFinite(v) || !x.trim()) fail('invalid number')
    return v
  }
  const read = () => {
    if (g.scope === 'all') {
      return list('output')
        .filter((x) => x.getClientRects().length)
        .filter((x) => x.getAttribute('aria-label') !== '수정할 행')
        .map((el) => [el.getAttribute('aria-label'), number(el.value)])
    }
    const table = q('table.pg-table')
    if (!table || !table.getClientRects().length) fail('missing table')
    return {
      header: [...table.tHead.rows[0].cells].map((x) => x.textContent),
      body: [...table.tBodies[0].rows]
        .filter((row) => !row.querySelector('.pg-blank'))
        .map((r) => [...r.cells].map((v, i) => (i ? number(v.textContent) : v.textContent))),
    }
  }
  if (example) {
    const labels = {
      합계: 'sum',
      평균: 'mean',
      최댓값: 'max',
      최솟값: 'min',
      최대: 'max',
      최소: 'min',
      건수: 'count',
    }
    const view = read()
    const ordered = (header, row) =>
      g.metrics.map((key) => row[header.findIndex((h) => labels[h] === key)])
    if (g.scope === 'all')
      return ordered(
        view.map(([k]) => k),
        view.map(([, v]) => v)
      )
    return view.body
      .map(([k, ...xs]) => [k, ...ordered(view.header.slice(1), xs)])
      .sort(([a], [b]) => a.localeCompare(b, 'ko'))
  }
  const values =
    t === null ? [3, 2, 15, 6, 1, 4, 18, 23] : [t, t - 2, t + 6, t + 2, t - 1, t + 4, t, t + 6]
  const snapshots = []
  for (const [i, value] of values.entries()) {
    if (g.scope === 'group') set(label, i % 2 ? '나' : '가')
    set(input, value)
    if (add.disabled) fail('add disabled')
    add.click()
    if ([1, 3, 7].includes(i)) snapshots.push(read())
  }
  if (t !== null) {
    set(threshold[0], t + 3)
    snapshots.push(read())
  }
  return {
    id: g.id,
    arm,
    values,
    snapshots,
    cutoff: t === null ? null : t + 3,
    outputs: list('output').map((x) => x.getAttribute('aria-label')),
    tables: list('table.pg-table caption').map((x) => x.textContent),
    buttons: list('button.primary').map((x) => x.textContent.trim()),
  }
}

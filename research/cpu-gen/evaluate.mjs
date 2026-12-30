import fs from 'node:fs'
import assert from 'node:assert/strict'
import { build } from '../compact/compiler.mjs'
const median = (xs) => {
  const a = xs.slice().sort((a, b) => a - b)
  return (a[Math.floor((a.length - 1) / 2)] + a[Math.floor(a.length / 2)]) / 2
}
function trial(src, id) {
  const m = build(src).machine
  const fields = (k) => m.view.filter((v) => v.kind === k)
  const numeric = fields('num').map((x) => x.label)
  const actions = fields('button').map((x) => x.label)
  const set = (keys, xs) => {
    assert.equal(keys.length, xs.length, 'input count')
    keys.forEach((k, i) => assert(m.set(k, xs[i]), 'input rejected'))
  }
  function has(x) {
    return m.view.some(
      (v) =>
        ['show', 'table', 'meter'].includes(v.kind) &&
        (Number(v.value) === x ||
          new RegExp('(^|[^0-9.])' + String(x).replace('.', '\\.') + '([^0-9.]|$)').test(
            String(v.value).replaceAll(',', '')
          ))
    )
  }
  const expect = (...xs) => xs.forEach((x) => assert(has(x), 'expected visible ' + x))
  const alert = () => fields('alert').some((x) => x.enabled)
  const click = (k, n = 1) => {
    while (n--) assert(m.press(k), 'action unavailable')
  }
  if (id === -1) {
    for (const [a, b] of [
      [3, 5],
      [8, 6],
      [0, 4],
    ]) {
      set(numeric, [a, b])
      expect((a * b) / 2)
    }
  } else if (id === -2) {
    assert(actions.length, 'missing increment')
    expect(0)
    for (const x of [3, 6, 9]) {
      click(actions[0])
      expect(x)
    }
  } else if (id === -3) {
    for (const [a, b, c] of [
      [130, 20, 5],
      [7, 1, 9],
      [0, 7, 3],
    ]) {
      set(numeric, [a, b, c])
      expect(a + b - c)
    }
  } else if (id === 17) {
    assert(actions.length >= 3, 'needs two scoring buttons and reset')
    const [a, b, reset] = actions
    for (let i = 0; i < 10; i++) {
      click(a)
      click(b)
    }
    click(a)
    expect(11, 10)
    click(a)
    expect(12, 10)
    assert(!m.press(b), 'score after win')
    click(reset)
    expect(0)
    click(a, 7)
    click(b, 11)
    expect(7, 11)
    assert(!m.press(a), 'score after win')
    click(reset)
    expect(0)
  } else if (id === 3) {
    set(numeric, [9, 500, 60])
    expect(50, 450)
    assert(!alert())
    set(numeric, [4, 750, 100])
    expect(150, 600, 500)
    assert(
      alert() || m.view.some((x) => x.kind === 'show' && String(x.value).includes('부족')),
      'missing warning'
    )
  } else if (id === 7) {
    const times = fields('time').map((x) => x.label)
    set(times, ['22:40', '01:20'])
    set(numeric, [15, 3000])
    expect(2, 25, 12000)
    set(times, ['09:10', '10:00'])
    set(numeric, [25, 5000])
    expect(0, 25)
  } else if (id === 18) {
    set(numeric, [40, 30, 21, 3, 700])
    expect(4.2, 4.5, 6300)
    set(numeric, [30, 20, 10, 2.5, 800])
    expect(1, 2.5, 4000)
  } else throw Error('unknown case')
}
const summary = {}
for (const file of process.argv.slice(2)) {
  const [meta, ...rows] = fs
    .readFileSync(file, 'utf8')
    .trim()
    .split('\n')
    .filter(Boolean)
    .map(JSON.parse)
  if (!rows.length) continue
  for (const x of rows) {
    const src = x.src.trim().replace(/^\x60\x60\x60[^\n]*\n([\s\S]*)\n\x60\x60\x60$/, '$1')
    x.compiled = false
    x.passed = false
    try {
      const start = performance.now()
      const { machine } = build(src)
      x.vmMs = performance.now() - start
      x.compiled = !!machine.view.length
      trial(src, x.id)
      x.passed = true
    } catch (e) {
      x.issue = e.message.split('\n')[0].slice(0, 150)
    }
    console.log(file, x.id, x.compiled, x.passed, x.seconds.toFixed(2), x.issue || '')
  }
  const stats = {
    n: rows.length,
    compiled: rows.filter((x) => x.compiled).length,
    passed: rows.filter((x) => x.passed).length,
    medianFirst: median(rows.map((x) => x.ttft)),
    medianSeconds: median(rows.map((x) => x.seconds)),
    medianTokens: median(rows.map((x) => x.tokens)),
    limit: rows.filter((x) => x.finish === 'length').length,
  }
  summary[file] = { meta, stats, rows }
}
fs.writeFileSync('report.json', JSON.stringify(summary, null, 2))

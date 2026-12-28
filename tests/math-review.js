// Check the public ZIP's only file against the original receipts. No server,
// synthetic audio, microphone, model weights or network access in Chromium.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import axe from 'axe-core'
import { compute } from '../research/math/check.js'
const receipts = async (type) =>
  (await readFile('research/results/math/dmath-' + type + '.jsonl', 'utf8'))
    .trim()
    .split('\n')
    .slice(1)
    .map(JSON.parse)
const rows = (await receipts('typed')).filter((r) => r.group === 'primary')
const voice = await receipts('voice')
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
try {
  const ctx = await browser.newContext({ offline: true, locale: 'ko-KR', reducedMotion: 'reduce' })
  const p = await ctx.newPage(),
    errors = []
  p.setDefaultTimeout(5000)
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url())
  })
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 175))
  })
  await p.setContent(await readFile('dist/Daero-math-results.html', 'utf8'))
  await p.addScriptTag({ content: axe.source })
  const check = async () =>
    assert.deepEqual(
      await p.evaluate(async () => {
        const report = await axe.run()
        return report.violations
          .filter((v) => ['serious', 'critical'].includes(v.impact))
          .map((v) => [v.id, v.nodes.slice(0, 3).map((n) => n.target)])
      }),
      []
    )
  const sizes = async () => {
    for (const width of [320, 390, 768, 1280]) {
      await p.setViewportSize({ width, height: 820 })
      const bad = await p.evaluate(() => [
        document.documentElement.scrollWidth,
        ...Array.from(document.querySelectorAll('input,button,select'), (e) => {
          const { x, right, width } = e.getBoundingClientRect()
          return width && (x < -1 || right > innerWidth + 1) ? e.id : null
        }).filter(Boolean),
      ])
      assert.ok(bad.length === 1 && bad[0] <= width + 1, JSON.stringify({ width, bad }))
    }
  }
  const click = (id) => p.locator('#' + id).click()
  const get = (id) => p.locator('#' + id).textContent()
  const filter = async (key) => p.selectOption('#filter', key)
  assert.equal(await get('legacy-score'), '0 / 254')
  assert.equal(await get('nearest-score'), '104 / 254')
  assert.equal(await get('learned-score'), '199 / 254')
  await sizes()
  await check()
  await click('prev')
  assert.equal(await get('position'), '254 / 254')
  await click('next')
  assert.equal(await get('position'), '1 / 254')
  await click('help-open')
  await p.locator('#method[open]').waitFor()
  await sizes()
  await check()
  await p.keyboard.press('Escape')
  // Exercise every example with altered values. Calculations come from the
  // separate checker, never from the page or the visualized expression.
  const observations = await p.evaluate(() => {
    const $ = (id) => document.getElementById(id)
    const read = () => ['ref', 'near', 'pred'].map((id) => $(id + '-number').textContent)
    const list = []
    for (const option of $('case').options) {
      option.selected = true
      $('case').dispatchEvent(new Event('change'))
      const inputs = [...document.querySelectorAll('#sentence input')]
      const values = () => inputs.map((e) => e.valueAsNumber)
      const row = {
        id: option.value,
        values: values(),
        initial: read(),
        marks: ['near', 'pred'].map((id) => $(id + '-mark').textContent),
      }
      inputs.forEach((e, i) => {
        e.valueAsNumber += 3 + 5 * i
        e.dispatchEvent(new Event('input'))
      })
      row.edited = read()
      $('restore').click()
      row.reset = values()
      list.push(row)
    }
    return list
  })
  assert.equal(observations.length, rows.length)
  const format = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 8 })
  const num = (v) =>
    !Number.isFinite(v)
      ? '—'
      : v !== 0 && Math.abs(v) < 1e-8
        ? v.toExponential(4)
        : format.format(v)
  rows.forEach((r, i) => {
    const results = (vs) =>
      [r.program, r.arms.nearest.program, r.arms.learned[0]].map((program) =>
        num(compute(program, vs))
      )
    assert.deepEqual(observations[i], {
      id: r.id,
      values: r.values,
      initial: results(r.values),
      marks: ['nearest', 'learned'].map((key) => (r.check[key].reason ? '실패' : '통과')),
      edited: results(r.values.map((v, k) => v + 3 + 5 * k)),
      reset: r.values,
    })
  })
  for (const [key, n, score] of [
    ['new', 15, 5],
    ['silent', 110, 80],
    ['miss', 55, 0],
    ['extra', 29, 0],
  ]) {
    await filter(key)
    assert.equal(await get('learned-score'), score + ' / ' + n)
  }
  await p.locator('#sentence input').first().fill('')
  assert.equal(await get('ref-number'), '—')
  assert.doesNotMatch(await get('additional'), /NaN|Infinity/)
  await click('restore')
  await filter('voice')
  assert.equal(await p.locator('#case option').count(), voice.length)
  assert.ok(await p.locator('#voice').isVisible())
  await p.locator('#more summary').click()
  await sizes()
  await check()
  // The displayed transcript and all quantities must be what was on screen
  // at each instant, including when recognition is still incomplete.
  const traces = await p.evaluate(() => {
    const $ = (id) => document.getElementById(id)
    return [...$('case').options].map((option) => {
      option.selected = true
      $('case').dispatchEvent(new Event('change'))
      return [
        option.value,
        ['end', 'soon', 'late', 'final'].map((button) => {
          $(button).click()
          return [$('speech-text').textContent, $('speech-data').textContent, $('when').textContent]
        }),
      ]
    })
  })
  const lookup = new Map(traces)
  for (const row of voice) {
    const end = Math.min(row.duration, row.ended ?? Infinity)
    const counts = [0, 250, 2000, Math.max(2000, row.frames.at(-1).at - end)]
    const expected = counts.map((offset) => {
      const frame = row.frames.findLast((f) => f.at <= end + offset + 1e-6)
      return [
        frame?.text || '아직 인식한 문장이 없습니다.',
        frame?.controls.length
          ? '수량 ' + frame.controls.join(', ') + ' · 결과 ' + frame.answer
          : '계산기가 아직 없습니다.',
        (offset > 0 ? '+' : '') + Math.round(offset * 10) / 10 + ' ms',
      ]
    })
    assert.deepEqual(lookup.get(row.id), expected, row.id)
  }
  assert.deepEqual(errors, [])
  console.log(
    'DMath explorer offline · ' +
      rows.length +
      ' complete value changes · ' +
      voice.length * 4 +
      ' timed observations · accessibility and viewport checks'
  )
} finally {
  await browser.close()
}

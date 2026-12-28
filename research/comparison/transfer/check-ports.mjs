// Compatibility checks for the editor, independent of the model trials.
// Only the fixed compact examples below are sent to the four integrations.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { compileCalculator } from './compact.js'

const examples = [
  ['반지름|지름|2*a', ([r]) => 2 * r],
  ['개당 가격|수량|결제액|a*b', ([price, qty]) => price * qty],
  ['상자|한상자|파손|남은 수|a*b-c', ([boxes, each, damaged]) => boxes * each - damaged],
  ['가로|세로|높이|상자수|부피|a*b*c*d', ([a, b, c, d]) => a * b * c * d],
  [
    '개수|단가|포장비|운송비|인원|분담금|(a*b+c+d)/e',
    ([n, price, pack, delivery, people]) => (n * price + pack + delivery) / people,
  ],
  [
    '일차|이차|삼차|사차|오차|육차|평균|(a+b+c+d+e+f)/6',
    (xs) => xs.reduce((a, b) => a + b, 0) / xs.length,
  ],
  ['출발|도착|경과|b-a', ([start, end]) => end - start],
  ['가로|높이|삼각형넓이|0.5*a*b', ([w, h]) => (w * h) / 2],
]
const file = (name) => new URL(name, import.meta.url)
const source = (
  await build({
    entryPoints: [fileURLToPath(file('../adapters.js'))],
    bundle: true,
    minify: true,
    format: 'iife',
    globalName: 'adapters',
    write: false,
    define: { 'process.env.NODE_ENV': '"production"' },
  })
).outputFiles[0].text

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
try {
  const page = await browser.newPage({
    locale: 'ko-KR',
    offline: true,
    viewport: { width: 1024, height: 768 },
  })
  const issues = []
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) issues.push('unexpected network')
  })
  page.on('pageerror', (e) => issues.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') issues.push(m.text())
  })
  await page.setContent('<!doctype html><html lang="ko"><body><main></main></body></html>')
  await page.addStyleTag({ content: readFileSync(file('../../../public/widgets.css'), 'utf8') })
  await page.addScriptTag({ content: source })
  await page.evaluate(() => document.fonts.ready.then(() => true))
  let programs = 0,
    readings = 0
  for (const [line, calculate] of examples) {
    const labels = line.split('|').slice(0, -1)
    const n = labels.length - 1
    const edits = [9, 5, 11, 7, 4, 2].slice(0, n)
    for (const arm of ['genlet', 'openui', 'jsonRender', 'a2ui']) {
      const answer = compileCalculator(line, arm === 'genlet' ? 'daero' : arm)
      assert(answer, line)
      const rows = await page.evaluate(
        async ({ arm, answer, edits }) => {
          const host = document.querySelector('main')
          const inputs = () => [...host.querySelectorAll('input')]
          const frame = () => new Promise((ok) => requestAnimationFrame(ok))
          const settle = async () => {
            await frame()
            await frame()
          }
          const visible = (el) =>
            el && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden'
          const read = () => {
            const captions = host.querySelectorAll('a2ui-basic-column > a2ui-basic-text .a2ui-text')
            const output = host.querySelector('output') || captions[1]
            if (
              !visible(output) ||
              !inputs().every(
                (el) => visible(el) && el.type === 'number' && !el.disabled && !el.readOnly
              )
            )
              throw Error('Missing visible controls')
            const raw = output.textContent.trim().replaceAll(',', '')
            if (!raw) throw Error('Empty output')
            return {
              fields: [
                ...inputs().map(
                  (x) => x.getAttribute('aria-label') ?? x.labels?.[0]?.textContent.trim()
                ),
                output.getAttribute('aria-label') ?? captions[0]?.textContent.trim(),
              ],
              values: inputs().map((x) => x.valueAsNumber),
              answer: Number(raw),
            }
          }
          const dispose = window.adapters.mounts[arm](host, answer)
          try {
            const until = performance.now() + 3000
            while (inputs().length !== edits.length) {
              if (performance.now() > until) throw Error('Missing controls')
              await frame()
            }
            await settle()
            const rows = [read()]
            for (const [i, v] of edits.entries()) {
              const control = inputs()[i]
              Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(
                control,
                String(v)
              )
              control.dispatchEvent(new Event('input', { bubbles: true }))
              await settle()
              rows.push(read())
            }
            await settle()
            rows.push(read())
            return rows
          } finally {
            dispose?.()
            host.replaceChildren()
          }
        },
        { arm, answer, edits }
      )
      const values = Array(n).fill(1)
      for (const [index, row] of rows.entries()) {
        if (index > 0 && index <= n) values[index - 1] = edits[index - 1]
        const trace = JSON.stringify({ arm, line, index, row })
        assert.deepEqual(
          row.fields.map((x) => x.replaceAll('_', ' ')),
          labels,
          trace
        )
        assert.deepEqual(row.values, values, trace)
        assert(
          Number.isFinite(row.answer) && Math.abs(row.answer - calculate(values)) <= 0.001,
          trace
        )
        readings++
      }
      assert.deepEqual(issues, [])
      programs++
    }
  }
  console.log(programs, 'programs,', readings, 'readings, one to six inputs, all four renderers')
} finally {
  await browser.close()
}

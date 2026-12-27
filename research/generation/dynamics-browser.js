// Run against the same server a developer would start without a model.
// Keep the underlying matrices and all expected outputs outside the page.
import { once } from 'node:events'
import { writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { createApp } from '../../server.js'
import { seed, challenges, auditDynamics } from './dynamics.js'

const server = createApp({ ai: false }).listen(0, '127.0.0.1')
await once(server, 'listening')
let browser
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
  const page = await browser.newPage({ viewport: { width: 1280, height: 820 } })
  await page.goto('http://127.0.0.1:' + server.address().port)
  await page.waitForSelector('#surface .program')
  const arg = process.argv.indexOf('--seed')
  const value = arg < 0 ? seed : Number(process.argv[arg + 1])
  if (!Number.isSafeInteger(value) || value < 0 || value > 4294967295)
    throw new Error('Supply an integer seed in [0, 2^32)')
  const source = challenges(value)
  const trials = await page.evaluate(
    async (cases) => {
      const results = []
      const input = document.querySelector('#text')
      const surface = document.querySelector('#surface')
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
      const change = (node, text) => {
        node.value = text
        node.dispatchEvent(new InputEvent('input', { bubbles: true }))
      }
      for (const { id, text, action, fields, interventions } of cases) {
        await frame()
        const start = performance.now()
        change(input, text)
        const button = [...surface.querySelectorAll('.pg-actions button')].find(
          (b) => b.textContent === action && !b.disabled && b.getBoundingClientRect().width
        )
        if (!button) {
          results.push({ id, actual: null })
          continue
        }
        const ready = performance.now() - start
        await frame()
        await frame()
        const shown = performance.now() - start
        const controls = fields.map((name) =>
          surface.querySelector('input[aria-label="' + name + '"]')
        )
        const actual = interventions.map((values) => {
          values.forEach((x, k) => change(controls[k], x))
          return [1, 2].map(() => {
            button.click()
            return controls.map((n) => n.valueAsNumber)
          })
        })
        results.push({ id, ready: +ready.toFixed(3), frame: +shown.toFixed(3), actual })
      }
      return results
    },
    source.map(({ id, text, action, fields, interventions }) => ({
      id,
      text,
      action,
      fields,
      interventions,
    }))
  )
  const report = {
    chromium: browser.version(),
    node: process.version,
    seed: value,
    trials: trials.map((row) => ({ ...row, hash: source[row.id].hash })),
  }
  const summary = auditDynamics(report)
  console.table(summary)
  if (process.argv.includes('--write'))
    await writeFile(
      new URL(
        '../results/generation/dynamics' + (value === seed ? '' : '-' + value) + '.json',
        import.meta.url
      ),
      JSON.stringify({ ...report, summary }) + '\n'
    )
} finally {
  await browser?.close()
  server.close()
  server.closeAllConnections()
}

// First-exposure comparison. No model or developer prompt imports.
import { chromium } from 'playwright'
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const [a, b, goals, out] = process.argv.slice(2)
const files = [a, b].map((f) => fs.readFileSync(f, 'utf8'))
const prompts = JSON.parse(fs.readFileSync(goals))
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const save = (o) => fs.appendFileSync(out, JSON.stringify(o) + '\n')
const hash = (s) => createHash('sha256').update(s).digest('hex')
try {
  const css = files.map((f) =>
    hash(
      [...f.split('</head>')[0].matchAll(/<style[^>]*>(.*?)<\/style>/gs)].map((m) => m[1]).join('')
    )
  )
  assert.equal(css[0], css[1])
  fs.writeFileSync(out, '', { flag: 'wx' })
  save({
    browser: browser.version(),
    bytes: files.map((f) => Buffer.byteLength(f)),
    html: files.map(hash),
    css,
  })
  for (const [i, { text }] of prompts.entries()) {
    const ctx = await browser.newContext({
      offline: true,
      locale: 'ko-KR',
      viewport: { width: 1280, height: 880 },
      reducedMotion: 'reduce',
    })
    for (const [j, arm] of (i % 2 ? [1, 0, 0, 1] : [0, 1, 1, 0]).entries()) {
      const page = await ctx.newPage()
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      const start = performance.now()
      await page.setContent(files[arm])
      const load = performance.now() - start
      const result = await page.evaluate(async (text) => {
        const q = (s) => document.querySelector(s)
        const frame = () => new Promise((r) => requestAnimationFrame(r))
        await frame()
        await frame()
        const el = q('#text')
        el.value = text
        const t = performance.now()
        el.dispatchEvent(new Event('input', { bubbles: true }))
        el.form.requestSubmit()
        const sync = performance.now() - t
        await frame()
        await frame()
        const ms = performance.now() - t
        return {
          sync,
          ms,
          route: q('#route').textContent,
          message: q('#message').innerText,
          screen: q('#surface').innerText,
        }
      }, text)
      await page.setViewportSize({ width: 360, height: 820 })
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth + 1
      )
      save({ i: i + 1, j, arm, load, ...result, overflow, errors })
      await page.close()
    }
    await ctx.close()
    console.log(i + 1)
  }
} finally {
  await browser.close()
}

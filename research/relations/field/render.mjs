// Interact with the previously captured, closed-form specs. No prompt text,
// planner or network. This tests the public renderer separately from latency.
import { chromium } from 'playwright'
import { build } from 'esbuild'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { valid } from '../../../public/schema.js'
import { read, lines, sha } from './mask.mjs'
const base = fileURLToPath(new URL('../../../', import.meta.url))
const bundle = async () =>
  (
    await build({
      stdin: {
        contents:
          "import { createRenderer } from './public/widgets.js'\nwindow.applySpecs = (specs)=>createRenderer(document.querySelector('main'),{language:'ko'}).render(specs)",
        resolveDir: base,
        sourcefile: 'render-entry.js',
      },
      format: 'iife',
      write: false,
      bundle: true,
    })
  ).outputFiles[0].text

async function check(browser, script, js, css, item) {
  const entries = []
  const page = await browser.newPage({
    locale: 'ko-KR',
    viewport: { width: 390, height: 844 },
    timezoneId: 'Asia/Seoul',
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
    offline: true,
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (!r.url().startsWith('data:')) errors.push('unexpected network request')
  })
  page.setDefaultTimeout(2500)
  let state = ''
  try {
    const specs = item.tools ? JSON.parse(item.tools) : []
    if (item.source) specs.unshift({ type: 'program', source: item.source })
    assert(valid(specs))
    if (script.some(([cmd]) => cmd === 'advance')) await page.clock.install()
    await page.setContent(
      '<!doctype html><html lang="ko"><meta charset="utf-8"><main id="surface"></main></html>'
    )
    await page.addStyleTag({ content: css })
    await page.addScriptTag({ content: js })
    await page.evaluate((s) => window.applySpecs(s), specs)
    const root = page.locator('main')
    const screen = () => root.innerText()
    state = await screen()
    let actions = 0,
      checks = 0
    for (const [index, step] of script.entries()) {
      const [cmd, name, value] = step
      const target = () => {
        if (name === 'main') return root
        if (typeof name === 'string') return root.locator(name)
        if (Object.hasOwn(name, 'label')) return root.getByLabel(name.label, { exact: true })
        if (Object.hasOwn(name, 'button'))
          return root.getByRole('button', { name: name.button, exact: true })
        if (Object.hasOwn(name, 'text')) return root.getByText(name.text, { exact: true })
        throw Error('target')
      }
      if (cmd === 'advance') {
        assert(Number.isSafeInteger(name) && name >= 0 && name <= 10000)
        await page.clock.fastForward(name)
      } else if (['fill', 'click', 'select', 'enter'].includes(cmd)) {
        const el = target()
        if (cmd === 'fill') await el.fill(String(value))
        if (cmd === 'click') await el.click()
        if (cmd === 'select') await el.selectOption({ label: value })
        if (cmd === 'enter') await el.press('Enter')
        actions++
      } else {
        assert(actions)
        const el = target()
        assert(await el.isVisible())
        const actual = cmd === 'value' ? await el.inputValue() : (await el.innerText()).trim()
        let pass = false
        if (cmd === 'text' || cmd === 'value') pass = actual === String(value)
        else if (cmd === 'lines') {
          const normalize = (v) =>
            v
              .split(/[\n\t]+/)
              .map((x) => x.trim())
              .filter(Boolean)
          pass = JSON.stringify(normalize(actual)) === JSON.stringify(value.map(String))
        } else if (cmd === 'includes') {
          assert(Array.isArray(value) && value.length)
          const tokens = actual.split(/[\t\n]+/).map((x) => x.trim())
          pass = value.every((t) => tokens.includes(String(t)))
        } else throw Error('condition')
        entries.push({ index, actual, pass })
        assert(pass)
        checks++
      }
    }
    assert(actions && checks)
    assert(!errors.length)
    return { token: item.token, pass: true, entries, screen: await screen() }
  } catch (e) {
    return {
      token: item.token,
      pass: false,
      entries,
      screen: state,
      errors,
      reason: String(e.name),
    }
  } finally {
    await page.close()
  }
}

export async function run(work, bindings) {
  const tokens = new Map(work.flatMap((t) => t.submissions.map((c) => [c.token, c])))
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    args: ['--disable-gpu'],
  })
  try {
    const js = await bundle()
    const backdrop =
      'data:image/webp;base64,' +
      readFileSync(new URL('../../../public/valley.webp', import.meta.url)).toString('base64')
    const css = readFileSync(
      new URL('../../../public/widgets.css', import.meta.url),
      'utf8'
    ).replaceAll('./valley.webp', backdrop)
    const rows = []
    for (const entry of bindings.filter((b) => b.ui)) {
      assert(tokens.has(entry.token))
      rows.push(await check(browser, entry.ui, js, css, tokens.get(entry.token)))
    }
    return { browser: browser.version(), css: sha(css), js: sha(js), rows }
  } finally {
    await browser.close()
  }
}
if (import.meta.main) {
  const [cases, bindings, out] = process.argv.slice(2)
  const data = await run(lines(cases), read(bindings))
  writeFileSync(out, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' })
  console.log(data.rows.filter((r) => r.pass).length, 'of', data.rows.length)
}

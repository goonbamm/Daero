import { chromium } from 'playwright'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const file = process.argv[2]
const cases = process.argv.slice(3).flatMap((x) => JSON.parse(fs.readFileSync(x)))
const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium' })
const records = []
try {
  for (const width of [1280, 390]) {
    const p = await b.newPage({ viewport: { width, height: 950 }, offline: true })
    const errors = []
    p.on('pageerror', (e) => errors.push(String(e)))
    await p.route('http://127.0.0.1:8081/', (r) =>
      r.fulfill({ body: fs.readFileSync(file), contentType: 'text/html; charset=utf-8' })
    )
    await p.goto('http://127.0.0.1:8081/')
    console.log(width, errors)
    for (const k of ['prefix', 'dag', 'typed', 'relation', 'frame']) {
      await p.click('[data-key="' + k + '"]')
      assert.equal(await p.locator('#app output').first().innerText(), '6')
      await p.locator('.pg-grid button').nth(4).click()
      assert.equal(await p.locator('#app output').first().innerText(), '2')
    }
    await p.screenshot({ path: 'Forms-' + width + '.png', fullPage: true })
    const res = await p.evaluate((cases) => {
      const captured = []
      const host = document.querySelector('#app .program')
      for (const c of cases) {
        let n = 0,
          checks = 0,
          overflow = 0
        try {
          const m = Daero.mount(host, Daero.items[c.id - 1].src)
          const query = (q) => [...host.querySelectorAll(q)]
          const ok = (x, msg = 'mismatch') => {
            if (!x) throw Error(msg)
          }
          const click = (el, enabled = true) => {
            ok(el && el.disabled !== enabled, 'button')
            el.click()
          }
          const same = (v, y) =>
            typeof y === 'number' ? Math.abs(v - y) < 1e-6 : JSON.stringify(v) === JSON.stringify(y)
          for (const s of c.steps) {
            n++
            if (typeof s === 'string') {
              if (s === '*' || s === '~') click(query('.pg-back')[s === '*' ? 1 : 0])
              else
                click(
                  query('.pg-actions button').find(
                    (x) => x.textContent.trim() === s.replace(/^-/, '')
                  ),
                  !s.startsWith('-')
                )
            } else if (Array.isArray(s)) {
              const [k, i] = s,
                v = m.view.find((x) => x.label === k)
              const idx = m.view.filter((x) => x.kind === v.kind).findIndex((x) => x.id === v.id)
              if (v.kind === 'draw') {
                const button = query('.pg-canvas').find((x) => x.getAttribute('aria-label') === k)
                const rect = button.querySelector('svg').getBoundingClientRect()
                button.dispatchEvent(
                  new MouseEvent('click', {
                    detail: 1,
                    clientX: rect.x + (rect.width * i) / 100,
                    clientY: rect.y + (rect.height * s[2]) / 100,
                  })
                )
              } else click(query('.pg-' + v.kind)[idx].children[i])
            } else
              for (const [name, y] of Object.entries(s)) {
                const k = name.slice(1)
                if (!'=!@?'.includes(name[0])) {
                  const el = query('[data-variable]').find((x) => x.dataset.variable === name)
                  if (el.type === 'checkbox') el.checked = y
                  else el.value = y
                  el.dispatchEvent(new Event('input', { bubbles: true }))
                  ok(
                    same(m.read(name), typeof y === 'string' ? y.replaceAll('\r\n', '\n') : y),
                    'set ' + name
                  )
                } else {
                  const v = m.view.find((x) => x.label === k)
                  const a =
                    name[0] === '@'
                      ? m.read(k)
                      : name[0] === '!'
                        ? (v?.enabled ?? v?.interactive)
                        : v?.value
                  ok(
                    name[0] === '?' ? JSON.stringify(a)?.includes(String(y)) : same(a, y),
                    'check ' + name + ' ' + a
                  )
                  checks++
                }
              }
            ok(host.querySelector('.pg-error').hidden, 'runtime')
          }
          overflow = Math.max(0, document.documentElement.scrollWidth - innerWidth)
          captured.push({ id: c.id, n, checks, overflow })
        } catch (e) {
          captured.push({ id: c.id, n, error: String(e) })
        }
      }
      return captured
    }, cases)
    records.push({ width, errors, res })
    console.log(
      'issues',
      res.filter((x) => x.error || x.overflow),
      errors
    )
    await p.reload()
    await p.click('#code')
    await p.fill(
      '#source',
      '[["app","검사"],["num","값",["#4",""]],["show","제곱",["*","",["ref","값"],["ref","값"]]]]'
    )
    await p.click('#apply')
    assert.equal(await p.locator('#app output').first().innerText(), '16')
    await p.close()
  }
} finally {
  await b.close()
}
fs.writeFileSync('browser.json', JSON.stringify(records, null, 2) + '\n')
assert.ok(records.every((r) => !r.errors.length && r.res.every((x) => !x.error)))

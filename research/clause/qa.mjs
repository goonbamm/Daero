// node qa.mjs /path/to/demo.html [graded.json]
import { chromium } from 'playwright'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { compile } from '../compact/compiler.mjs'
const data = JSON.parse(fs.readFileSync(process.argv[3] || 'graded.json'))
function runnable({ src }) {
  if (!src?.trim()) return false
  try {
    compile(src)
    return true
  } catch {
    return false
  }
}
const first =
  data.find((x) => !x.development && x.passed === true && runnable(x)) ??
  data.find((x) => x.development && runnable(x)) ??
  data.find(runnable) ??
  data[0]
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
})
try {
  for (const width of [1280, 390]) {
    const p = await browser.newPage({ viewport: { width, height: 900 }, offline: true })
    const errors = []
    p.on('pageerror', (e) => errors.push(String(e)))
    const url = 'http://127.0.0.1:8081/'
    await p.route(url, (r) =>
      r.fulfill({
        body: fs.readFileSync(process.argv[2] ?? 'Daero-Clause.html'),
        contentType: 'text/html; charset=utf-8',
      })
    )
    await p.goto(url)
    const snap = (name) =>
      p.screenshot({ path: 'clause-' + name + '-' + width + '.png', fullPage: true })
    assert.equal(await p.textContent('#request'), first.text)
    if (first.development) assert.match(await p.textContent('#name'), /개발 예시 · 평가 제외/)
    await snap('saved')
    await p.click('#details')
    const node = first.graph?.find((n) => n.inputs.length)
    if (node) {
      await p.locator('.node').nth(first.graph.indexOf(node)).click()
      const deps = await p
        .locator('.dependency')
        .evaluateAll((nodes) => nodes.map((n) => n.dataset.node))
      assert.deepEqual(new Set(deps), new Set(node.inputs.map(String)))
      if (Number.isInteger(node.clause))
        assert.equal(await p.textContent('#segments .focus span'), first.clauses[node.clause])
    }
    await snap('graph')
    await p.click('#close')
    for (const item of data) {
      await p.goto(url + '#' + encodeURIComponent(String(item.id)))
      await p.waitForFunction(
        (text) =>
          document.getElementById('request').textContent === text &&
          !document.getElementById('pos').hidden,
        item.text
      )
      const expected = {
        request: item.text,
        source: item.src || '생성된 코드가 없습니다.',
        clauses: item.clauses ?? [],
        nodes: (item.graph ?? []).map(({ id, op, value, inputs, clause }) => [
          id,
          op,
          value ?? null,
          inputs,
          clause ?? null,
        ]),
        runnable: runnable(item),
        overflow: false,
      }
      const read = () =>
        p.evaluate(() => ({
          request: document.querySelector('#request').textContent,
          source: document.querySelector('#source').textContent,
          clauses: Array.from(document.querySelectorAll('#segments li span'), (x) => x.textContent),
          nodes: Array.from(document.querySelectorAll('.node'), (x) =>
            JSON.parse(x.dataset.record)
          ),
          runnable: !!document.querySelector('#app .program'),
          overflow: document.documentElement.scrollWidth > innerWidth,
        }))
      assert.deepEqual(await read(), expected, 'saved ' + item.id)
      await p.fill('#prompt', item.text)
      await p.click('#generate')
      assert.deepEqual(await read(), expected, 'live ' + item.id)
      assert.equal(await p.textContent('#status'), expected.runnable ? '미평가' : '실행 불가')
      if (item === first) await snap('live')
    }
    assert.deepEqual(errors, [])
    console.log(width, data.length, 'saved/live predictions verified')
    await p.close()
  }
} finally {
  await browser.close()
}

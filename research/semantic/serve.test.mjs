import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { request } from 'node:http'
import { demoServer } from './serve.mjs'

async function open(t) {
  let closed = false
  const server = await demoServer({
    inspect(text) {
      if (text === 'error') throw new Error('must stay private')
      const app = text.includes('추첨') ? { type: 'notes' } : { type: 'counter', goal: 10 }
      const specs = text === 'unknown' ? null : [app]
      return { path: 'test', specs, debug: 'must stay private' }
    },
    close() {
      closed = true
    },
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    server.close()
    server.closeAllConnections()
    await once(server, 'close')
    assert.equal(closed, true)
  })
  return 'http://127.0.0.1:' + server.address().port
}

test('only local, bounded JSON requests reach the planner', async (t) => {
  const url = await open(t)
  const post = (text, origin = url) =>
    fetch(url + '/plan', {
      method: 'POST',
      body: JSON.stringify({ text }),
      headers: { 'Content-Type': 'application/json', ...(origin ? { origin } : {}) },
    })
  assert.equal((await post('test', null)).status, 403)
  assert.equal((await post('test', 'https://example.org')).status, 403)
  const forged = request(url, { headers: { host: 'example.org' } })
  forged.end()
  const [response] = await once(forged, 'response')
  response.resume()
  assert.equal(response.statusCode, 403)
  assert.equal((await fetch(url + '/planner.mjs')).status, 404)
  assert.equal((await post('a'.repeat(513))).status, 400)
  assert.equal((await post('a'.repeat(15000))).status, 413)
  assert.equal((await post('error')).status, 500)
  assert.deepEqual(await (await post('unknown')).json(), { path: 'test', specs: null })
  assert.deepEqual(await (await post('test')).json(), {
    path: 'test',
    specs: [{ type: 'counter', goal: 10 }],
  })
})

test(
  'preview, cancel, commit and export use Daero widgets',
  { skip: !process.env.CHROMIUM },
  async (t) => {
    const url = await open(t)
    const { chromium } = await import('playwright')
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM })
    t.after(() => browser.close())
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
    page.setDefaultTimeout(4000)
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('response', (r) => {
      if (r.status() >= 400) errors.push(r.url())
    })
    await page.route('**/*', async (route) => {
      if (new URL(route.request().url()).origin === url) return route.continue()
      errors.push('non-local request')
      await route.abort()
    })
    await page.goto(url)
    const input = page.locator('#text')
    const counter = page.locator('#surface .counter')
    const notes = page.locator('#surface .notes')
    await counter.waitFor()
    const initial = await input.inputValue()
    await input.fill('추첨')
    await notes.waitFor()
    await input.press('Escape')
    await counter.waitFor()
    assert.equal(await input.inputValue(), initial)
    // Delay the response body even if the network completed before abort().
    await page.evaluate(() => {
      const fetch = window.fetch
      window.fetch = async (...args) => {
        const response = await fetch(...args)
        if (args[0] === '/plan' && JSON.parse(args[1].body).text === 'slow') {
          const data = await response.json()
          response.json = () =>
            new Promise((resolve) => {
              window.release = () => resolve(data)
            })
        }
        return response
      }
    })
    await input.fill('slow')
    await page.waitForFunction(() => !!window.release)
    await input.fill('추첨')
    await input.press('Enter')
    await notes.waitFor()
    await page.evaluate(() => window.release())
    assert.equal(await notes.isVisible(), true)
    await input.fill('unknown')
    await input.press('Enter')
    await page.locator('#message').waitFor()
    await input.press('Escape')
    assert.equal(await input.inputValue(), '추첨')
    await page.click('#process')
    assert.match(await page.innerText('#process-view'), /추첨/)
    await page.click('#live')
    await page.click('#code')
    const download = page.waitForEvent('download')
    await page.getByText('HTML 저장', { exact: true }).click()
    assert.equal((await download).suggestedFilename(), 'daero-app.html')
    assert.deepEqual(errors, [])
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390)
  }
)

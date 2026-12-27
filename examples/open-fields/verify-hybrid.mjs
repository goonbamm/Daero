// Requires npm ci and a Chromium build. The model, speech and translator
// fixtures check transport behavior only. No network, microphone or API key.
import { readFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import axe from 'axe-core'

const html = new URL('../../dist/Daero-Hybrid.html', import.meta.url)
const file = readFileSync(html, 'utf8')
assert(!file.includes('src="./hybrid-page.js"'))
assert(!file.includes('http://localhost'))
const shots = process.env.SHOTS
if (shots) mkdirSync(shots, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
const issues = [],
  remote = []
const watch = async (page, withDevice = false) => {
  page.on('pageerror', (error) => issues.push(error.message))
  page.on('request', (request) => {
    if (/^https?:/.test(request.url())) remote.push(request.url())
  })
  await page.context().setOffline(true)
  await page.evaluate((mock) => {
    for (const key of [
      'LanguageModel',
      'Translator',
      'SpeechRecognition',
      'webkitSpeechRecognition',
    ])
      Object.defineProperty(window, key, { value: undefined, configurable: true, writable: true })
    if (!mock) return
    const counts = (window.counts = {
      opens: 0,
      requests: [],
      closed: 0,
      clones: 0,
      translations: [],
    })
    window.LanguageModel = {
      availability: async () => 'available',
      create: async () => {
        counts.opens++
        return {
          async clone() {
            counts.clones++
            return {
              async *promptStreaming(text) {
                counts.requests.push(text)
                yield 'app Soil\nnum Area = 3\n'
                yield 'show Volume = Area*5'
              },
              destroy() {
                counts.closed++
              },
            }
          },
          destroy() {
            counts.closed++
          },
        }
      },
    }
    window.Translator = {
      availability: async () => 'available',
      create: async () => ({
        async translate(text) {
          counts.translations.push(text)
          return 'How much soil do I need?'
        },
        destroy() {
          counts.closed++
        },
      }),
    }
    if (mock === 'install') {
      counts.prepared = []
      for (const [api, key] of [
        [window.LanguageModel, 'model'],
        [window.Translator, 'translation'],
      ]) {
        let ready = false
        api.availability = async () => (ready ? 'available' : 'downloadable')
        const create = api.create
        api.create = async (options) => {
          if (ready) return create(options)
          if (!navigator.userActivation.isActive) throw new Error('Missing activation')
          counts.prepared.push(key)
          let listen
          options.monitor({
            addEventListener(name, cb) {
              listen = cb
            },
          })
          listen({ loaded: 0.4 })
          listen({ loaded: 1 })
          ready = true
          return {
            destroy() {
              counts.closed++
            },
          }
        }
      }
    }
    window.SpeechRecognition = class {
      get processLocally() {
        return this.local
      }
      set processLocally(v) {
        this.local = v
      }
      static async available({ processLocally }) {
        return processLocally ? 'available' : 'unavailable'
      }
      start() {
        if (!this.processLocally) throw new Error('Network recognition')
        window.say = (transcript, isFinal) =>
          this.onresult({ results: [Object.assign([{ transcript }], { isFinal })] })
      }
      abort() {
        this.onend?.()
      }
    }
  }, withDevice)
  await page.setContent(file)
  await page.locator('[data-variable="벌통"]').waitFor()
  await page.addScriptTag({ content: axe.source })
}
async function capture(page, label) {
  const size = page.viewportSize()
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  assert(overflow <= 1, 'Horizontal overflow ' + label + ' ' + size.width + ' ' + overflow)
  if (shots)
    await page.screenshot({ path: join(shots, label + '-' + size.width + '.png'), fullPage: true })
}
async function accessible(page) {
  const failures = await page.evaluate(async () => {
    const result = await axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
    })
    return result.violations.map((v) => [v.id, v.nodes.map((t) => t.target)])
  })
  assert.deepEqual(failures, [])
}
const get = (page, name) => page.locator('[data-variable="' + name + '"]')
const click = (page, name) => page.getByRole('button', { name, exact: true }).click()
async function fillIn(page, fields) {
  for (const [name, value] of Object.entries(fields)) await get(page, name).fill(String(value))
}
async function add(page, fields) {
  await fillIn(page, fields)
  await click(page, '추가')
}
try {
  const page = await browser.newPage()
  await watch(page)
  const sizes = [320, 390, 768, 1024, 1440]
  for (const width of sizes) {
    await page.setViewportSize({ width, height: 920 })
    await capture(page, 'start')
  }
  await accessible(page)
  assert(await page.locator('#mic').isHidden())
  assert(await page.locator('#enable').isHidden())
  await add(page, { 양봉장: '북', 벌통: '육각', 수확량: 125 })
  assert.match(await page.locator('.pg-list').innerText(), /북 · 육각 · 125/)
  await click(page, '집 고르기')
  assert(await page.locator('#offer').isVisible())
  await click(page, '열어 보기')
  for (const [후보, 월세, 면적] of [
    ['산', 30, 9],
    ['강', 50, 7],
    ['들', 55, 10],
  ])
    await add(page, { 후보, 월세, 면적 })
  const names = () => page.locator('tbody tr td:first-child').allTextContents()
  assert.deepEqual(await names(), ['산', '들'])
  await accessible(page)
  for (const width of sizes) {
    await page.setViewportSize({ width, height: 920 })
    await capture(page, 'compare')
  }
  await get(page, '월세_반영').uncheck()
  assert.deepEqual(await names(), ['들'])
  await click(page, '실행 취소')
  assert.deepEqual(await names(), ['산', '들'])
  await click(page, '이전 앱으로')
  assert.match(await page.locator('.pg-list').innerText(), /북 · 육각 · 125/)
  await page.locator('#goal').fill('내일 주가를 예측해 줘')
  await click(page, '앱 만들기')
  assert.match(await page.locator('#phase').innerText(), /처리하지 못/)
  assert.match(await page.locator('.pg-list').innerText(), /북 · 육각 · 125/)
  await click(page, '수위 비교')
  await click(page, '열어 보기')
  await add(page, { 제방: '해', 수위: 3 })
  await add(page, { 제방: '달', 수위: 8 })
  assert.deepEqual(await names(), ['달', '해'])
  await add(page, { 제방: '해', 수위: 17 })
  assert.deepEqual(await names(), ['해', '달'])
  await page.close()

  const setup = await browser.newPage({ viewport: { width: 320, height: 920 } })
  await watch(setup, 'install')
  await setup.locator('#install').waitFor()
  assert.deepEqual(await setup.evaluate(() => window.counts.prepared), [])
  assert(await setup.locator('#enable').isHidden())
  await capture(setup, 'install')
  await accessible(setup)
  await click(setup, '언어 모델 다운로드')
  await setup.getByRole('button', { name: '한영 번역 모델 다운로드' }).waitFor()
  assert.deepEqual(await setup.evaluate(() => window.counts.prepared), ['model'])
  assert(await setup.locator('#enable').isVisible())
  assert(await setup.locator('#language').isHidden())
  await capture(setup, 'translation')
  await click(setup, '한영 번역 모델 다운로드')
  await setup.locator('#language').waitFor()
  const prepared = await setup.evaluate(() => window.counts)
  assert.deepEqual(prepared.prepared, ['model', 'translation'])
  assert.equal(prepared.opens, 0)
  assert.equal(prepared.closed, 2)
  assert.deepEqual(prepared.requests, [])
  assert(await setup.locator('#install').isHidden())
  await click(setup, '켜기')
  await click(setup, '끄기')
  assert.equal(await setup.evaluate(() => window.counts.opens), 1)
  await setup.close()

  const active = await browser.newPage()
  await watch(active, true)
  await click(active, '켜기')
  await click(active, '말하기')
  const utterance = '내 텃밭에 필요한 흙이 얼마나 될까'
  await active.evaluate((text) => window.say(text, false), utterance)
  await active.waitForFunction(() =>
    document.getElementById('phase').textContent.includes('확정해요')
  )
  await get(active, 'Area').fill('7')
  await active.evaluate((text) => window.say(text, true), utterance)
  assert.equal(await get(active, 'Area').inputValue(), '7')
  assert.equal(await active.locator('output').innerText(), '35')
  assert.equal(await active.locator('#route').innerText(), '기기 AI')
  await accessible(active)
  await click(active, '끄기')
  const stats = await active.evaluate(() => window.counts)
  assert.deepEqual(stats.translations, [utterance])
  assert.equal(stats.requests.length, 1)
  assert.equal(stats.clones, 1)
  assert.equal(stats.closed, 3)
  assert.deepEqual(remote, [])
  assert.deepEqual(issues, [])
  console.log(
    JSON.stringify({
      browser: browser.version(),
      sizes,
      requests: stats.requests.length,
      network: remote.length,
      errors: issues.length,
    })
  )
} finally {
  await browser.close()
}

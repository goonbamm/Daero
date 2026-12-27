// Exercise the actual standalone bundle, offline. Simulated device APIs
// check routing and validation, not a particular browser model's quality.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'

const html = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8')
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
const errors = [],
  traffic = []
const question = '유리 조각마다 달빛의 결을 다르게 붙이고 싶어'
async function open({ mode = 'available', ko = true } = {}) {
  const page = await browser.newPage({ viewport: { width: 390, height: 826 } })
  page.setDefaultTimeout(12000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (!r.url().startsWith('data:')) traffic.push(r.url().slice(0, 120))
  })
  await page.context().setOffline(true)
  await page.evaluate(
    ({ mode, ko }) => {
      const history = (window.trace = {
        model: 0,
        translations: [],
        prompts: [],
        released: 0,
        copies: 0,
        interrupted: 0,
      })
      const bind = (key, value) => Object.defineProperty(window, key, { configurable: true, value })
      bind('LanguageModel', {
        availability: async () => mode,
        async create() {
          history.model++
          return {
            async clone() {
              history.copies++
              return {
                async *promptStreaming(input, { signal }) {
                  history.prompts.push(input)
                  if (window.pause) {
                    await new Promise((resolve) =>
                      signal.addEventListener(
                        'abort',
                        () => {
                          history.interrupted++
                          resolve()
                        },
                        { once: true }
                      )
                    )
                    return
                  }
                  if (window.broken) {
                    yield 'app Invalid\nnum Other = 4\n'
                    yield 'not a program'
                    return
                  }
                  yield 'app Fold\nnum Length = 6\n'
                  yield 'state offset = 1\nbutton Shift => offset = offset*2+1\n'
                  yield 'show Result = Length*2+offset'
                },
                destroy() {
                  history.released++
                },
              }
            },
            destroy() {
              history.released++
            },
          }
        },
      })
      bind('Translator', {
        availability: async () => (ko ? 'available' : 'downloadable'),
        async create() {
          return {
            async translate(raw) {
              history.translations.push(raw)
              return 'I would like an unusual fold'
            },
            destroy() {
              history.released++
            },
          }
        },
      })
      bind(
        'SpeechRecognition',
        class {
          start() {
            window.currentMic = this
          }
          abort() {}
          say(transcript, isFinal) {
            this.onresult({ results: [Object.assign([{ transcript }], { isFinal })] })
          }
        }
      )
    },
    { mode, ko }
  )
  await page.setContent(html)
  await page.waitForSelector('#device', { state: 'visible' })
  assert.equal(await page.locator('#device').isChecked(), false)
  assert.equal(await page.evaluate(() => trace.model), 0)
  return page
}
async function submit(page, text) {
  await page.fill('#text', text)
  await page.press('#text', 'Enter')
}
const loaded = (page) =>
  page.waitForFunction(() => document.querySelector('#route').textContent === 'AI 생성')
try {
  {
    const page = await open({ mode: 'downloadable' })
    await page.click('#device')
    await page.waitForFunction(() =>
      document.querySelector('#device-note').textContent.includes('열 수 없')
    )
    assert.equal(await page.evaluate(() => trace.model), 0)
    assert.equal(await page.isVisible('#ai'), false)
    await page.close()
  }
  {
    const page = await open({ ko: false })
    await page.check('#device')
    await page.waitForSelector('#ai')
    await submit(page, question)
    assert.match(await page.innerText('#message'), /번역 모델/)
    assert.equal(await page.evaluate(() => trace.copies), 0)
    await submit(page, 'Where should the hidden origami fold land?')
    await loaded(page)
    assert.equal(await page.evaluate(() => trace.copies), 1)
    await page.close()
  }
  {
    const page = await open()
    await page.check('#device')
    await page.waitForSelector('#ai')
    assert.equal(await page.isVisible('#context-option'), false)
    await submit(page, '우리 강아지가 약을 먹었는지 가족끼리 자꾸 헷갈려.')
    assert.equal(await page.evaluate(() => trace.copies), 0)
    await submit(page, question)
    await loaded(page)
    const length = page.locator('#surface [data-variable="Length"]')
    await length.fill('23')
    await page.getByRole('button', { name: 'Shift', exact: true }).click()
    assert.equal(await page.innerText('#surface output'), '49')
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true
    )
    assert.deepEqual(await page.evaluate(() => trace.prompts), ['I would like an unusual fold'])
    assert.deepEqual(await page.evaluate(() => trace.translations), [question])
    assert.equal(await page.isVisible('#context-option'), false)
    await page.evaluate(() => {
      window.broken = true
    })
    await submit(page, 'Which woven marker would suit this spool?')
    await page.waitForFunction(() =>
      document.querySelector('#message').textContent.includes('이전 화면')
    )
    assert.equal(await length.inputValue(), '23')
    assert.equal(await page.innerText('#surface output'), '49')
    await page.evaluate(() => {
      window.broken = false
      window.pause = true
    })
    await submit(page, 'I want another unusual marker')
    await page.waitForFunction(() => trace.prompts.length === 3)
    await page.uncheck('#device')
    await page.waitForFunction(() => trace.interrupted === 1)
    assert.equal(await page.evaluate(() => trace.released), 5)
    assert.equal(await page.isVisible('#ai'), false)
    assert.equal(await page.innerText('#surface output'), '49')
    await page.close()
  }
  {
    const page = await open()
    await page.check('#device')
    await page.check('#ahead')
    await page.click('#mic')
    await page.evaluate((q) => currentMic.say(q, false), question)
    await page.waitForFunction(() => trace.copies === 1)
    assert.equal(await page.locator('#surface [data-variable="Length"]').count(), 0)
    await page.evaluate((q) => currentMic.say(q, true), question)
    await loaded(page)
    assert.match(await page.innerText('#message'), /미리 생성/)
    assert.equal(await page.evaluate(() => trace.copies), 1)
    await page.close()
  }
  assert.deepEqual(errors, [])
  assert.deepEqual(traffic, [])
  console.log('Resident model fixtures passed in offline Chromium, no network requests')
} finally {
  await browser.close()
}

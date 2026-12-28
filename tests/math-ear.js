// Drive the microphone UI with reproducible drafts. Test the numeric and
// ordinary channels separately. No model, audio or outside origin is used.
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import axe from 'axe-core'

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
try {
  const html = (await readFile('dist/Daero-math.html', 'utf8')).replace(
    '<html lang="ko">',
    '<html lang="ko" data-loopback data-numbers>'
  )
  const page = await browser.newPage({ locale: 'ko-KR', viewport: { width: 320, height: 800 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const origin = 'http://127.0.0.1:4242/'
  await page.route('**/*', (route) => {
    if (route.request().url() === origin)
      return route.fulfill({ body: html, contentType: 'text/html' })
    errors.push(route.request().url())
    return route.abort()
  })
  await page.goto(origin)
  await page.addScriptTag({ content: axe.source })
  await page.evaluate(() => {
    window.GenletLocalSpeech = class {
      start() {
        window.rec = this
        this.onstart()
      }
      abort() {
        this.cancelled = true
      }
      send(raw, final = false) {
        this.onresult({ results: [Object.assign([{ transcript: raw }], { isFinal: final })] })
        if (final) this.onend()
      }
    }
  })
  const answer = () => page.textContent('#answer')
  const hidden = (selector) => page.isHidden(selector)
  await page.click('#talk')
  const cue = '사과24개를6명이똑같이나누면…'
  const words = '사과 24개를 8명이 똑같이 나누면 한 명이 몇 개씩 먹을 수 있을까요'
  assert.equal(
    await page.evaluate(
      ({ cue, words }) => {
        if (!window.rec.liveReview || window.rec.suggest('…2개', words)) return false
        if (!window.rec.suggest(cue, words)) return false
        window.rec.send(cue)
        window.rec.send(words)
        return true
      },
      { cue, words }
    ),
    true
  )
  assert.equal(await answer(), '4')
  assert.equal(await hidden('#cue-label'), false)
  assert.equal(await page.inputValue('#prompt'), cue)
  await page.fill('#value-0', '30')
  await page.evaluate(
    ({ words, cue }) => {
      if (window.rec.review(words, cue)) window.rec.send(cue, true)
    },
    { words, cue }
  )
  assert.equal(await answer(), '5')
  assert.equal(await page.textContent('#words'), words)
  assert.equal(await page.getAttribute('#talk', 'aria-pressed'), 'false')
  await page.click('#ordinary summary')
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  assert.deepEqual(
    await page.evaluate(async () =>
      (await axe.run()).violations
        .filter((v) => ['serious', 'critical'].includes(v.impact))
        .map((v) => v.id)
    ),
    []
  )
  await page.click('#use-words')
  assert.equal(await answer(), '3')
  assert.equal(await hidden('#cue-label'), true)
  assert.equal(await hidden('#ordinary'), true)
  await page.click('#talk')
  await page.evaluate(
    ({ cue, words }) => {
      window.rec.suggest(cue, words)
      window.rec.send(cue)
      window.rec.send(words, true)
    },
    { cue, words }
  )
  assert.equal(await answer(), '3')
  assert.equal(await hidden('#ordinary'), true)
  await page.click('#talk')
  await page.evaluate(
    ({ cue, words }) => {
      window.rec.suggest(cue, words)
      window.rec.send(cue)
    },
    { cue, words }
  )
  await page.fill('#prompt', '컵 8개씩 6상자 중 5개가 깨졌다면 몇 개?')
  assert.ok(await page.evaluate(() => window.rec.cancelled))
  assert.equal(await hidden('#ordinary'), true)
  await page.evaluate(() => window.rec.send('24개를 6명에게 나누면 몇 개일까요', true))
  assert.equal(await answer(), '43')
  assert.deepEqual(errors, [])
  console.log(
    'Quantity cues, ordinary words, fallback, user override and microphone cancellation passed'
  )
} finally {
  await browser.close()
}

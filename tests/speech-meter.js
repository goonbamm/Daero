import { once } from 'node:events'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createApp } from '../server.js'

// In-memory hypotheses only. The real PCM path is also exercised by
// research/goals/browser.js when paired with an actual recognizer.
const server = createApp({
  voice: { language: 'ko', port: 1, close() {} },
  worker: {
    async *generate() {
      yield { type: 'program', source: 'app New\nnum x = 17' }
      yield { type: 'program', source: 'app New\nnum x = 17\nshow Half = x/2' }
    },
  },
}).listen(0, '127.0.0.1')
await once(server, 'listening')
let browser
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
  const page = await browser.newPage({ locale: 'ko-KR' })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('http://127.0.0.1:' + server.address().port)
  await page.waitForSelector('#speech-language [value="server"]', { state: 'attached' })
  await page.selectOption('#speech-language', 'server')
  await page.evaluate(() => {
    window.GenletLocalSpeech = class {
      start() {
        window.mic = this
        this.onstart()
      }
      sound() {
        const block = new ArrayBuffer(2560)
        new DataView(block).setInt16(2320, 900, true)
        this.onblock(block)
      }
      say(transcript, isFinal = false) {
        this.onresult({ results: [Object.assign([{ transcript }], { isFinal })] })
      }
      abort() {}
    }
  })
  const frames = () =>
    page.evaluate(
      () =>
        new Promise((done) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => requestAnimationFrame(() => done()))
          )
        )
    )
  const read = async () => {
    await frames()
    await page.click('#metric')
    const values = await page.locator('.voice-reading').allTextContents()
    await page.click('#close')
    return values
  }
  const request = '친구들에게 빌려준 물건을 자꾸 까먹어'
  await page.click('#mic')
  await page.evaluate((t) => mic.say(t), request)
  await frames()
  await page.evaluate((t) => {
    mic.sound()
    mic.say(t, true)
  }, request)
  const early = await read()
  assert.equal(early.length, 3)
  assert.match(early[0], /ms 전$/)
  assert.match(early[1], /ms 전$/)
  assert.match(early[2], /ms 후$/)
  assert.ok(!early.join('').includes('친구'))
  await page.click('#mic')
  await page.evaluate(() => {
    mic.sound()
    mic.say('Help with my new garden idea', true)
  })
  await page.waitForFunction(() => document.querySelector('#route').textContent === 'AI 생성')
  const late = await read()
  assert.match(late[0], /ms 후$/)
  assert.match(late[1], /ms 후$/)
  await page.click('#mic')
  await page.evaluate((t) => mic.say(t, true), request)
  assert.deepEqual(await read(), [])
  // A transient label regression must not leak records to a different
  // field, and reverting to the exact same data model restores history.
  const prompt = '공방별 평균 소요 시간이'
  const finished = prompt + ' 궁금해.'
  const other = '동네별 평균 소요 시간이 궁금해'
  const count = () => page.locator('#surface .pg-list button').count()
  await page.click('#mic')
  await page.evaluate((q) => {
    if (!mic.suggest(q, '')) throw Error('Expected a usable interim')
    mic.say(q)
  }, prompt)
  await page.locator('#surface').getByLabel('공방', { exact: true }).fill('초록')
  await page.locator('#surface').getByLabel('소요 시간', { exact: true }).fill('24')
  await page.locator('#surface .pg-actions button').first().click()
  assert.equal(await count(), 1)
  await page.evaluate((t) => mic.say(t), other)
  assert.equal(await count(), 0)
  assert.equal(await page.locator('#surface').getByLabel('동네', { exact: true }).inputValue(), '')
  await page.evaluate(() => mic.say('공'))
  assert.equal(await page.evaluate(([a, b]) => mic.review(a, b), [other, finished]), true)
  await page.evaluate((t) => mic.say(t, true), finished)
  assert.match(await page.textContent('#message'), /항목 이름/)
  assert.equal(await count(), 1)
  assert.match(await page.locator('#surface table').textContent(), /초록.*24/)
  await page.locator('#surface .pg-back').first().click()
  assert.equal(await count(), 0)

  await page.click('#mic')
  await page.evaluate((t) => mic.say(t), other)
  await page.locator('#surface').getByLabel('동네', { exact: true }).fill('다른 기록')
  await page.locator('#surface .pg-actions button').first().click()
  await page.evaluate(() => mic.say('이번에도 앞에서'))
  await page.keyboard.press('Escape')
  await page.click('#mic')
  await page.evaluate((t) => mic.say(t, true), other)
  assert.equal(await count(), 0)
  assert.equal(await page.locator('#surface').getByLabel('동네', { exact: true }).inputValue(), '')
  assert.ok(!(await page.textContent('#surface')).includes('다른 기록'))
  const before = '어느 동네의 평균 월세가 가장 낮을까?'
  const alternate = '어느 동네의 평균 집세가 가장 낮을까?'
  const mayCorrect = (hint) =>
    page.evaluate(([a, b, h]) => mic.review(a, b, h), [before, alternate, hint])
  await page.click('#mic')
  await page.evaluate((t) => mic.say(t), before)
  assert.equal(await mayCorrect(false), false)
  assert.equal(await mayCorrect(true), true)
  await page.evaluate((t) => mic.say(t, true), alternate)
  assert.match(await page.textContent('#message'), /항목 이름/)
  await page.click('#mic')
  await page.evaluate((t) => mic.say(t), before)
  await page.locator('#surface').getByLabel('동네', { exact: true }).fill('기록 보존')
  await page.locator('#surface .pg-actions button').first().click()
  assert.equal(await mayCorrect(true), false)
  await page.evaluate(() => mic.say('어느'))
  assert.equal(await mayCorrect(true), false)
  await page.evaluate((t) => mic.say(t, true), before)
  assert.match(await page.locator('#surface table').textContent(), /기록 보존/)
  for (const [key, ending, expected] of [
    ['구역', '높을까?', 'A'],
    ['방', '낮을까?', 'B'],
  ]) {
    const start = '어느 ' + key + '의 평균 온도가'
    await page.click('#mic')
    const guess = (q) => page.evaluate(([q, start]) => mic.tail(q, start), [q, start])
    assert.equal(await guess(start + ' 가장 낮을까'), false)
    await page.evaluate((q) => mic.say(q), start)
    const panel = page.locator('#surface')
    for (const [name, n] of [
      ['A', 12],
      ['B', 15],
      ['A', 20],
    ]) {
      await panel.getByLabel(key, { exact: true }).fill(name)
      await panel.getByLabel('온도', { exact: true }).fill(String(n))
      await panel.locator('.pg-actions button').first().click()
    }
    assert.deepEqual(await panel.locator('output').allTextContents(), ['B', 'A'])
    assert.equal(await guess('어느 카페의 평균 온도가 가장 낮을까'), false)
    assert.equal(await guess(start + ' 가장'), false)
    assert.equal(await guess(start + ' 가장 낮을까'), true)
    await page.evaluate((q) => mic.say(q), start + ' 가장 낮을까')
    assert.equal(await guess(start + ' 가장 높을까'), false)
    assert.equal(await panel.locator('output').first().textContent(), 'B')
    await panel.getByLabel('온도', { exact: true }).fill('29')
    await page.evaluate((q) => mic.say(q), start + ' 가장')
    assert.equal(await panel.getByLabel('온도', { exact: true }).inputValue(), '29')
    await panel.locator('.pg-back').first().click()
    assert.equal(await panel.getByLabel('온도', { exact: true }).inputValue(), '20')
    await page.evaluate((q) => mic.say(q, true), start + ' 가장 ' + ending)
    assert.equal(await count(), 3)
    assert.equal(await panel.locator('output').first().textContent(), expected)
    await panel.locator('.pg-back').first().click()
    assert.equal(await count(), 2)
  }
  // A recognition restart that repeats the suffix of a math question
  // must not discard the preview or the numbers the user changed.
  await page.click('#mic')
  await page.evaluate(() => mic.say('가로 세로로 직사각형의 넓이가 얼'))
  const width = page.locator('#surface input[type=number]').first()
  await width.fill('37')
  await page.evaluate(() => mic.say('넓이가 얼마야'))
  assert.equal(await width.inputValue(), '37')
  await page.evaluate(() => mic.say('가로 세로로 직사각형의 넓이가 얼마야', true))
  assert.equal(await width.inputValue(), '37')
  await page.click('#mic')
  await page.evaluate(() => mic.say('스마트워치가 실시간으로 심박수를 측정하면 좋겠어', true))
  assert.match(await page.textContent('#message'), /기기 센서.*이전 화면/)
  assert.equal(await width.inputValue(), '37')
  // A competing partial is followed by a separate whole-utterance pass.
  const phrase = '야시장에서 주스를 얼마나 팔아'
  const revised = phrase + '야 참가비라도 건질까?'
  const stale = phrase + ' 차례 수납 또 건질까'
  await page.click('#mic')
  await page.evaluate((s) => mic.say(s), phrase)
  const entry = page.locator('#surface').getByLabel('고정비', { exact: true })
  await entry.fill('912')
  await page.evaluate((s) => mic.say(s), stale)
  assert.equal(await entry.inputValue(), '912')
  const confirm = (a, b) => page.evaluate(([a, b]) => mic.review(a, b), [a, b])
  assert.equal(await confirm(stale, revised), true)
  await page.evaluate((s) => mic.say(s, true), revised)
  assert.equal(await entry.inputValue(), '912')
  assert.match(await page.textContent('#message'), /계산식과 일치/)
  // A final replacement without independent confirmation always wins.
  await page.click('#mic')
  await page.evaluate((s) => mic.say(s), phrase)
  await page.evaluate((s) => mic.say(s, true), stale)
  assert.equal(await entry.count(), 0)
  assert.equal(await page.locator('#surface input[type=text]').count(), 1)
  assert.deepEqual(errors, [])
  console.log('Verified the live speech timing panel for early, model and silent turns')
} finally {
  await browser?.close()
  server.closeAllConnections()
  server.close()
}

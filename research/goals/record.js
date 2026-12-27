// Run against a local Genlet demo configured with the Korean speech bridge.
// Supply the synthetic buddy-F3.wav from the paired goals and a new output directory.
// The app receives only the audio. The script waits for real generated controls.
import { chromium } from 'playwright'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import assert from 'node:assert/strict'

const [wav, dir] = process.argv.slice(2)
assert.ok(wav && dir, 'Supply the synthetic buddy-F3.wav and a new directory')
await mkdir(dir)
const audio = (await readFile(wav)).toString('base64')
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
try {
  const page = await b.newPage({ viewport: { width: 1080, height: 1320 }, locale: 'ko-KR' })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('http://127.0.0.1:3000')
  await page.waitForFunction(() => !!window.GenletLocalSpeech)
  await page.selectOption('#speech-language', 'server')
  await page.click('#other')
  await page.click('#examples .tracker')
  await page.click('#other')
  await page.fill('#text', '')
  await page.locator('#text').blur()
  await page.mouse.move(30, 38)
  await page.evaluate(async (w) => {
    await document.fonts.ready
    const context = new AudioContext({ sampleRate: 16000 })
    const stream = context.createMediaStreamDestination()
    stream.channelCount = 1
    const source = context.createBufferSource()
    source.buffer = await context.decodeAudioData(
      Uint8Array.from(atob(w), (c) => c.charCodeAt(0)).buffer
    )
    source.connect(stream)
    const time = () => (performance.now() + performance.timeOrigin) / 1000
    const data = (window.shot = { duration: source.buffer.duration, events: [] })
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      value: async () => {
        await context.resume()
        return stream.stream
      },
    })
    source.onended = () => {
      data.end = time()
    }
    window.GenletLocalSpeech = class extends window.GenletLocalSpeech {
      start() {
        const { onstart, onresult } = this
        this.onstart = () => {
          onstart()
          data.start = time()
          source.start()
        }
        this.onresult = (e) => {
          onresult(e)
          data.events.push([time(), e.results[0][0].transcript])
          // Act when the app is usable, without waiting for a round trip to the driver.
          if (!data.first) {
            const controls = [...document.querySelectorAll('#surface .pg-actions button')]
            const input = document.querySelector('#surface .pg-input input[aria-label="이름"]')
            const add = controls.find((b) => b.textContent.trim() === '추가')
            if (input && add && controls.some((b) => b.textContent.includes('다음 조합'))) {
              data.open = time()
              input.value = '서윤'
              input.dispatchEvent(new Event('input', { bubbles: true }))
              add.click()
              data.first = time()
            }
          }
          if (e.results[0].isFinal) data.final = time()
        }
        return super.start()
      }
    }
  }, audio)
  const cdp = await page.context().newCDPSession(page)
  const frames = [],
    writes = []
  cdp.on('Page.screencastFrame', ({ sessionId, data, metadata }) => {
    const id = frames.length
    frames.push([metadata.timestamp, id])
    writes.push(cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {}))
    writes.push(writeFile(join(dir, id + '.jpg'), Buffer.from(data, 'base64')))
  })
  await cdp.send('Page.startScreencast', {
    format: 'jpeg',
    quality: 87,
    maxWidth: 1080,
    maxHeight: 1320,
    everyNthFrame: 2,
  })
  // Pauses pace the performed actions. Recorded frames keep their real timestamps.
  const pause = (ms) => page.waitForTimeout(ms)
  const time = () => page.evaluate(() => (performance.now() + performance.timeOrigin) / 1000)
  const surface = page.locator('#surface')
  const name = surface.getByLabel('이름', { exact: true })
  const add = surface.getByRole('button', { name: '추가', exact: true })
  const next = surface.getByRole('button', { name: '다음 조합', exact: true })
  const names = ['서윤', '도현', '하린', '지호']
  const added = [],
    rounds = []
  const enter = async (n, delay) => {
    await name.fill(n)
    await pause(delay)
    await add.click()
    added.push(await time())
  }
  await pause(700)
  await page.click('#mic')
  await next.waitFor({ state: 'visible', timeout: 12000 })
  const mark = await page.evaluate(() => window.shot)
  assert.ok(mark.first && mark.open, 'Expected the first addition to succeed')
  const open = mark.open
  added.push(mark.first)
  await page.waitForFunction(() => window.shot.final && window.shot.end, undefined, {
    timeout: 15000,
  })
  const kept = await surface.locator('button.pg-cell').allTextContents()
  assert.deepEqual(kept, [names[0]])
  await pause(360)
  for (const n of names.slice(1)) {
    await enter(n, 290)
    await pause(350)
  }
  await page.evaluate(() =>
    document.querySelector('#surface').scrollIntoView({ behavior: 'smooth', block: 'center' })
  )
  await pause(740)
  assert.deepEqual(await surface.locator('button.pg-cell').allTextContents(), names)
  const pairs = new Set()
  for (let i = 0; i < 3; i++) {
    await next.click()
    await page.mouse.move(16, 15)
    rounds.push(await time())
    const items = await surface.locator('div.pg-cell').allTextContents()
    assert.equal(items.length, 2)
    for (const item of items) {
      const members = names.filter((n) => item.includes(n))
      assert.equal(members.length, 2)
      pairs.add(members.join(' '))
    }
    await pause(i === 2 ? 1900 : 1480)
  }
  assert.equal(pairs.size, 6)
  assert.ok(await next.isDisabled())
  const stop = await time()
  const shot = await page.evaluate(() => window.shot)
  assert.ok(frames.length > 0 && shot.start > frames[0][0])
  await cdp.send('Page.stopScreencast')
  await Promise.all(writes)
  assert.deepEqual(errors, [])
  await writeFile(
    join(dir, 'take.json'),
    JSON.stringify({ ...shot, frames, open, added, rounds, stop, pairs: [...pairs] }, null, 2)
  )
  const end = Math.min(shot.end, shot.start + shot.duration)
  console.log({
    frames: frames.length,
    duration: stop - frames[0][0],
    alignment: shot.start - frames[0][0],
    heard: shot.events.at(-1)[1],
    ready: open - end,
    firstSave: added[0] - end,
    final: shot.final - end,
    kept,
    pairs: [...pairs],
  })
} finally {
  await b.close()
}

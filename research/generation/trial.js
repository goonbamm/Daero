import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { action } from './voice.js'
import { plan } from '../../public/index.js'
import { coupledAction } from './coupled.js'

export async function trial(browser, origin, goal, voice, audio, hosted = false) {
  const id = goal.id + '-' + voice
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  try {
    await page.goto(origin)
    await page.waitForSelector('#surface .program')
    if (hosted) {
      await page.waitForFunction(() => !!window.GenletLocalSpeech)
      assert.equal(await page.isVisible('#speech-note'), false)
      await page.selectOption('#speech-language', 'server')
      assert.ok(await page.isVisible('#speech-note'))
    }
    // Fixed catalog starter to avoid matching a previous user program.
    await page.click('#other')
    await page.click('#examples .tracker')
    if (goal.setup) {
      await page.fill('#text', goal.setup)
      await page.press('#text', 'Enter')
      assert.match(await page.textContent('#message'), /씨앗 1, 줄기 0/)
    }
    await page.check('#continuous')
    const wav = (await readFile(join(audio, id + '.wav'))).toString('base64')
    await page.evaluate(async (wav) => {
      const ctx = new AudioContext({ sampleRate: 16000 })
      const stream = ctx.createMediaStreamDestination()
      stream.channelCount = 1
      const source = ctx.createBufferSource()
      source.buffer = await ctx.decodeAudioData(
        Uint8Array.from(atob(wav), (x) => x.charCodeAt(0)).buffer
      )
      source.connect(stream)
      Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
        value: async () => {
          await ctx.resume()
          return stream.stream
        },
      })
      const run = (window.log = {
        events: [],
        candidate: null,
        refined: false,
        error: null,
        firstButtonMs: null,
      })
      window.stopped = () => stream.stream.getTracks().every((t) => t.readyState === 'ended')
      let start
      const elapsed = () => Math.round(performance.now() - start)
      source.onended = () => {
        run.endMs = elapsed()
        setTimeout(() => {
          if (!run.finalMs && !run.error) {
            run.stopMs = elapsed()
            document.querySelector('#mic').click()
          }
        }, 320)
      }
      window.GenletLocalSpeech = class extends window.GenletLocalSpeech {
        start() {
          const { onstart, onresult, onerror, accept, onrefine } = this
          this.onstart = () => {
            onstart()
            start = performance.now()
            source.start()
          }
          this.onresult = (e) => {
            onresult(e)
            const t = elapsed()
            run.events.push([t, e.results[0][0].transcript])
            const ctl = document.querySelector('#surface .pg-actions button:not(:disabled)')
            if (ctl?.getBoundingClientRect().width && run.firstButtonMs == null)
              run.firstButtonMs = t
            if (e.results[0].isFinal) {
              run.finalMs = t
              run.text = e.results[0][0].transcript
            }
          }
          this.onerror = (e) => {
            onerror(e)
            run.error = e.error
          }
          this.accept = (text) => {
            run.candidate = text
            run.candidateMs = elapsed()
            return accept(text)
          }
          this.onrefine = () => {
            run.refined = true
            onrefine()
          }
          return super.start()
        }
      }
    }, wav)
    await page.click('#mic')
    await page.waitForFunction(() => window.log.finalMs || window.log.error, undefined, {
      timeout: 65000,
    })
    await page.waitForFunction(
      () => document.querySelector('#mic').getAttribute('aria-pressed') === 'false'
    )
    const data = await page.evaluate(() => window.log)
    assert.equal(data.error, null, id)
    assert.ok(await page.evaluate(() => window.stopped()))
    const coupled = goal.id.startsWith('demo')
    const status = coupled ? coupledAction(data.text, goal) : action(data.text, goal)
    if (!goal.setup)
      assert.equal(data.refined, !plan(data.candidate, plan('지출 기록 만들어 줘')), id)
    if (coupled)
      for (const [field, value] of Object.entries(goal.before)) {
        const box = page.locator('#surface .pg-input').getByLabel(field, { exact: true })
        if ((await box.count()) === 1) await box.fill(String(value))
      }
    const actual = await page.evaluate(({ button, before, after }) => {
      const inputs = Array.from(document.querySelectorAll('#surface .pg-input input'))
      const read = (expected) =>
        Object.entries(expected).every(([key, value]) =>
          inputs.some(
            (box) =>
              box.ariaLabel.toLowerCase() === key.toLowerCase() && box.valueAsNumber === value
          )
        )
      const control = [...document.querySelectorAll('#surface .pg-actions button')].find(
        (c) => c.textContent.toLowerCase() === button.toLowerCase()
      )
      if (!control || !read(before) || control.disabled) return false
      control.click()
      return read(after)
    }, goal)
    assert.deepEqual(errors, [])
    assert.equal(actual, status === 'match', id)
    return { id, case: goal.id, synthetic: true, ...data, status, actual }
  } finally {
    await page.close()
  }
}

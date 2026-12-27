// A delayed local fixture, real HTTP streams, real Chromium and the actual
// form renderer. No ASR, microphone, model timing or provider calls here.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'
import { chromium } from 'playwright'
import { createApp } from '../server.js'

const calls = [],
  errors = []
const signalled = new Map()
function next(text) {
  const ready = Promise.withResolvers()
  signalled.set(text, ready.resolve)
  return ready.promise
}
const worker = {
  async *generate({ text, signal, previous }) {
    const gate = Promise.withResolvers()
    const call = { text, signal, gate, previous }
    calls.push(call)
    signalled.get(text)?.(call)
    signalled.delete(text)
    signal.addEventListener('abort', () => gate.resolve(), { once: true })
    await gate.promise
    if (signal.aborted) throw Error('cancelled')
    const n = text.includes('15') ? 15 : 14
    yield { type: 'program', source: 'app Sample\nnum Amount = ' + n + '\nshow Result = Amount*3' }
  },
}
const server = createApp({ worker, ai: false }).listen(0, '127.0.0.1')
await once(server, 'listening')
const root = 'http://127.0.0.1:' + server.address().port
let browser
const prompt = 'Can an orbit use 14 cobalt petals?'
const changed = prompt.replace('14', '15')
const say = (page, text, final = false) =>
  page.evaluate(([text, final]) => window.rec.say(text, final), [text, final])

async function mic({ enabled = true, multiple = false } = {}) {
  const page = await browser.newPage()
  page.setDefaultTimeout(6000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (!r.url().startsWith(root + '/')) errors.push('unexpected endpoint')
  })
  await page.addInitScript(() => {
    window.SpeechRecognition = class {
      start() {
        window.rec = this
      }
      abort() {}
      say(transcript, isFinal) {
        this.onresult({ results: [Object.assign([{ transcript }], { isFinal })] })
      }
    }
  })
  await page.goto(root)
  await page.locator('#ahead').waitFor()
  assert.equal(await page.locator('#ahead').isChecked(), false)
  if (enabled) {
    await page.check('#ahead')
    assert.ok(await page.locator('#ahead-note').isVisible())
  }
  if (multiple) await page.check('#continuous')
  await page.click('#mic')
  return page
}

async function checkOutput(page, n) {
  const box = page.locator('#surface [data-variable="Amount"]')
  await box.waitFor()
  await page.waitForFunction(() => document.querySelector('#route').textContent === 'AI 생성')
  assert.equal(await box.inputValue(), String(n))
  await box.fill('19')
  assert.equal(await page.locator('#surface output').innerText(), '57')
}
async function within(promise, name) {
  let timer
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Missing worker job: ' + name)), 6000)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
  // Ineligible configurations and local or externally dependent goals.
  for (const [settings, phrase] of [
    [{ enabled: false }, prompt],
    [{ multiple: true }, prompt],
    [{}, '동물별로 가장 최근에 언제 목욕했는지 기록하고 싶어.'],
    [{}, 'Can you fetch the latest weather?'],
  ]) {
    const page = await mic(settings)
    await say(page, phrase)
    await wait(380)
    await page.close()
  }
  assert.equal(calls.length, 0)
  {
    const page = await mic()
    const received = next(prompt)
    await say(page, prompt)
    const prepared = await within(received, 'early generation')
    assert.deepEqual(prepared.previous, [])
    prepared.gate.resolve()
    await wait(80)
    // Even a finished prediction cannot change the surface by itself.
    assert.equal(await page.locator('#surface [data-variable="Amount"]').count(), 0)
    await say(page, prompt, true)
    await checkOutput(page, 14)
    assert.match(await page.locator('#message').innerText(), /미리 생성/)
    assert.equal(calls.length, 1)
    await page.close()
  }
  {
    const page = await mic()
    const received = next(prompt)
    await say(page, prompt)
    const stale = await within(received, 'uncertain quantity')
    const correction = next(changed)
    await say(page, changed, true)
    const latest = await within(correction, 'correction')
    latest.gate.resolve()
    await checkOutput(page, 15)
    assert.ok(stale.signal.aborted)
    assert.equal(calls.length, 3)
    await page.close()
  }
  {
    const page = await mic()
    const received = next(prompt)
    await say(page, prompt)
    const started = await within(received, 'adopt live stream')
    await say(page, prompt, true)
    started.gate.resolve()
    await checkOutput(page, 14)
    assert.equal(calls.length, 4)
    await page.close()
  }
  {
    const page = await mic()
    const received = next(prompt)
    await say(page, prompt)
    const pending = await within(received, 'aborted turn')
    await page.keyboard.press('Escape')
    if (!pending.signal.aborted) await within(once(pending.signal, 'abort'), 'abort')
    await page.close()
  }
  {
    const page = await mic()
    // The interim job is still awaiting headers when final speech arrives.
    const arrived = Promise.withResolvers(),
      unblock = Promise.withResolvers()
    const before = calls.length
    await page.route('**/generate', async (route) => {
      if (!route.request().postDataJSON().speculative) return route.continue()
      arrived.resolve()
      await unblock.promise
      await route.fulfill({ status: 409, body: '' })
    })
    await say(page, prompt)
    await within(arrived.promise, 'request still in transit')
    const final = next(prompt)
    await say(page, prompt, true)
    unblock.resolve()
    const job = await within(final, 'confirmed retry')
    job.gate.resolve()
    await checkOutput(page, 14)
    assert.match(await page.locator('#message').innerText(), /전체 생성/)
    assert.equal(calls.length, before + 1)
    await page.close()
  }
  assert.deepEqual(errors, [])
  console.log('Speculative stream lifecycle passed in Chromium, ' + calls.length + ' fixture calls')
} finally {
  for (const item of calls) item.gate.resolve()
  await browser?.close()
  server.closeAllConnections()
  server.close()
}

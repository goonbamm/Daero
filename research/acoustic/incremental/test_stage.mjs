import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { realpath } from 'node:fs/promises'
import { grade } from '../grade.mjs'

const [url, wav, png] = process.argv.slice(2)
const calibration = process.argv.includes('--denoise-off')
assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/)
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: [
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    '--use-file-for-fake-audio-capture=' + (await realpath(wav)) + '%noloop',
  ],
})
const target = ['점수', true, 'sum', 'none', 0]
try {
  const page = await browser.newPage({ locale: 'ko-KR', viewport: { width: 1272, height: 860 } })
  page.setDefaultTimeout(15000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('dialog', (dialog) => dialog.accept())
  const sessions = []
  page.on('websocket', (ws) => {
    const run = { packets: [], frames: 0, stops: 0 }
    sessions.push(run)
    ws.on('framesent', ({ payload }) => {
      if (payload === 'stop') {
        run.stops++
        run.stop = performance.now()
      } else {
        assert.equal(payload.length, 2560)
        run.frames++
      }
    })
    ws.on('framereceived', ({ payload }) => {
      const m = JSON.parse(payload)
      if (m.ready) run.start = performance.now()
      else run.packets.push({ ...m, at: performance.now() })
    })
  })
  const el = (s) => page.locator(s)
  await page.addInitScript(() => {
    const devices = navigator.mediaDevices
    if (!devices) return
    const get = devices.getUserMedia.bind(devices)
    devices.getUserMedia = async (options) => {
      const stream = await get(options)
      window.measuredSuppression = stream.getAudioTracks()[0].getSettings().noiseSuppression
      return stream
    }
  })
  await page.goto(url + '/?mode=staged' + (calibration ? '&denoise=off' : ''))
  assert(await el('[value=staged]').isChecked())
  // Exercise the staging view separately from timing the model. No network or
  // substitute planner. A mismatch must never move a time into an amount.
  const transitions = await page.evaluate(async () => {
    const { stage, migrate } = await import('/stage.js')
    const { createRenderer } = await import('/public/widgets.js')
    const form = stage(null, { team: true })
    document.body.append(form.node)
    const team = form.node.querySelector('input')
    team.value = '청'
    team.dispatchEvent(new Event('input'))
    team.focus()
    stage(form, { team: true, field: '시간' })
    if (document.activeElement !== team || team.value !== '청') throw Error('lost focus')
    form.node.querySelector('[type=number]').value = '32'
    const vm = (f) => {
      const node = document.createElement('div')
      const renderer = createRenderer(node, { language: 'ko' })
      renderer.render([
        { type: 'program', source: 'app 입력 확인\ntext 팀 = ""\nnum ' + f + ' = 0' },
      ])
      return { node, renderer }
    }
    const other = vm('금액')
    const valid = vm('시간')
    const mismatch = migrate(form, other)
    form.composing = true
    const midIME = migrate(form, valid)
    form.composing = false
    const pass = migrate(form, valid)
    const result = {
      mismatch,
      midIME,
      pass,
      values: [...valid.node.querySelectorAll('input')].map((b) => b.value),
    }
    for (const item of [other, valid, form]) item.renderer.destroy()
    return result
  })
  assert.deepEqual(transitions, {
    mismatch: false,
    midIME: false,
    pass: true,
    values: ['청', '32'],
  })
  await el('#example:enabled').waitFor()
  const results = []
  for (const input of ['example', 'mic']) {
    await el('#' + input).click()
    await el('#status.live').waitFor()
    const run = sessions.at(-1)
    const stopping =
      input === 'mic'
        ? page.waitForTimeout(3450).then(() => el('#stop').click())
        : Promise.resolve()
    // Enter as soon as the team input exists. A later field must not
    // reconstruct a focused input, lose its contents or submit on its own.
    const team = el('#surface [data-variable=팀]')
    const score = el('#surface [data-variable=점수]')
    await page.waitForFunction(
      () =>
        document.querySelector('#surface [data-variable=팀]') ||
        document.querySelector('#stop').disabled
    )
    let teamAt = null,
      scoreAt = null,
      firstDraft = false,
      computed = null
    if (await team.isVisible()) {
      await team.fill('청')
      teamAt = performance.now()
      firstDraft = await el('#surface .staging').isVisible()
      await page.waitForFunction(
        () =>
          document.querySelector('#surface [data-variable=점수]') ||
          document.querySelector('#stop').disabled
      )
      if (await score.isVisible()) {
        await score.fill('47')
        scoreAt = performance.now()
        if (png && input === 'example' && (await el('#surface .staging').isVisible()))
          await page.screenshot({ path: png, fullPage: true })
      }
    }
    const add = el('#surface').getByRole('button', { name: '추가', exact: true })
    await page.waitForFunction(
      () =>
        [...document.querySelectorAll('#surface button')].some(
          (x) => x.textContent.trim() === '추가'
        ) || document.querySelector('#stop').disabled
    )
    if (scoreAt && (await add.isVisible())) {
      assert.equal(await team.inputValue(), '청')
      assert.equal(await score.inputValue(), '47')
      await add.click()
      computed = performance.now()
    }
    await stopping
    await el('#mic:enabled').waitFor()
    const final = run.packets.at(-1)
    assert(final.final)
    assert.equal(final.audioMs, run.frames * 80)
    assert.equal(run.stops, 1)
    assert(run.packets.every((x) => x.transcript === null))
    const behavior = grade(final.source, target)
    if (input === 'example') {
      assert(firstDraft && teamAt < run.stop && scoreAt < run.stop)
      assert(behavior.pass)
    }
    if (behavior.pass && teamAt && scoreAt) {
      if (!computed) {
        assert.equal(await team.inputValue(), '청')
        assert.equal(await score.inputValue(), '47')
        await add.click()
        computed = performance.now()
      }
      assert.equal(await el('#surface td').last().textContent(), '47')
    }
    const first = (fn) => run.packets.find(fn)?.audioMs ?? null
    results.push({
      input,
      frames: run.frames,
      teamMs: first((x) => x.partial?.team),
      fieldMs: first((x) => x.partial?.field === '점수'),
      planMs: first((x) => x.source),
      firstDraft,
      enteredBeforeStopMs: scoreAt ? Math.round(run.stop - scoreAt) : null,
      computedBeforeStopMs: computed ? Math.round(run.stop - computed) : null,
      stopToFinalMs: Math.round(final.at - run.stop),
      retained: computed ? (await el('#surface td').last().textContent()) === '47' : null,
      behavior,
    })
    await el('#reset').click()
  }
  await page.setViewportSize({ width: 360, height: 800 })
  await el('#example').click()
  await el('#surface .staging').waitFor()
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await el('#cancel').click()
  await el('#example:enabled').waitFor()
  assert(await el('#surface').isHidden())
  assert.equal(sessions.at(-1).stops, 0)
  assert.deepEqual(errors, [])
  const noiseSuppression = await page.evaluate(() => window.measuredSuppression)
  console.log(
    JSON.stringify(
      { transitions, results, noiseSuppression, smallViewport: true, cancel: true },
      null,
      2
    )
  )
  if (calibration)
    assert.equal(noiseSuppression, false, 'Chromium ignored the requested microphone setting')
  for (const r of results) {
    assert(r.behavior.pass, r.input + ' final program failed the VM checks')
    assert(
      r.firstDraft && r.enteredBeforeStopMs > 0,
      r.input + ' could not edit a provisional input'
    )
    assert(r.retained, r.input + ' lost the value added to the table')
  }
} finally {
  await browser.close()
}

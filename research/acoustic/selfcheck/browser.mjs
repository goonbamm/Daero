// Browser integration on a synthetic microphone, then a separate scorecard
// state test. The test never requests a physical device or downloads a model.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { grade } from '../grade.mjs'

const [base, wav, output] = process.argv.slice(2)
assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/)
const folder = mkdtempSync(join(tmpdir(), 'daero-local-check-'))
const clip = join(folder, 'demo.wav')
const original = readFileSync(wav)
assert.equal(original.toString('ascii', 36, 40), 'data')
assert.equal(original.readUInt32LE(24), 16000)
const fixture = Buffer.concat([original, Buffer.alloc(32000 * 3)])
fixture.writeUInt32LE(fixture.length - 8, 4)
fixture.writeUInt32LE(fixture.length - 44, 40)
writeFileSync(clip, fixture, { flag: 'wx', mode: 0o600 })
const target = JSON.parse(readFileSync(new URL('../demo.jsonl', import.meta.url))).target
let browser
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      '--use-file-for-fake-audio-capture=' + clip + '%noloop',
    ],
  })
  const page = await browser.newPage({ locale: 'ko-KR', viewport: { width: 1320, height: 970 } })
  const errors = [],
    runs = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (!r.url().startsWith(base + '/') && !r.url().startsWith('blob:'))
      errors.push('nonlocal request')
  })
  page.on('websocket', (socket) => {
    assert.equal(socket.url(), base.replace('http:', 'ws:') + '/stream?mode=paired')
    const run = { stops: 0, blocks: 0, updates: [] }
    runs.push(run)
    socket.on('framesent', ({ payload }) => {
      if (payload === 'stop') run.stops++
      else {
        assert.equal(payload.length, 2560)
        run.blocks++
      }
    })
    socket.on('framereceived', ({ payload }) => {
      const msg = JSON.parse(payload)
      assert(!msg.error)
      if (msg.ready) return
      assert.equal(msg.transcript, null)
      assert.equal(!!msg.comparison, msg.final)
      run.updates.push(msg)
    })
  })
  const el = (id) => page.locator('#' + id)
  const checkWidth = async () =>
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  const save = async () => {
    const event = page.waitForEvent('download')
    await el('check-save').click()
    const download = await event
    assert.equal(download.suggestedFilename(), 'daero-check.json')
    const report = JSON.parse(readFileSync(await download.path()))
    assert.deepEqual(Object.keys(report), ['format', 'n', 'supported', 'outside', 'methods'])
    for (const stats of Object.values(report.methods)) {
      assert.deepEqual(Object.keys(stats), [
        'solved',
        'wrong',
        'held',
        'outsideApps',
        'alternative',
      ])
      assert(Object.values(stats).every(Number.isSafeInteger))
    }
    await download.delete()
    return report
  }
  await page.goto(base + '/check?denoise=off&end=auto')
  await el('check-card').waitFor({ timeout: 6000 })
  assert.equal(await el('goal-number').textContent(), '목표 1 / 12')
  assert((await el('example').isHidden()) && (await el('check-save').isHidden()))
  await el('mic').click()
  await el('check-next').waitFor({ state: 'visible', timeout: 22000 })
  const first = runs[0],
    last = first.updates.at(-1)
  assert.equal(first.stops, 1)
  assert.equal(last.audioMs, first.blocks * 80)
  assert(last.final && grade(last.source, target).pass)
  assert.equal(await el('verdict-scope').textContent(), '통과')
  assert.equal(
    await el('verdict-agreement').textContent(),
    grade(last.comparison.previous, target).pass ? '통과' : '보류'
  )
  assert.equal(
    await el('verdict-text').textContent(),
    grade(last.comparison.text, target).pass
      ? '통과'
      : last.comparison.other
        ? '별도 제안'
        : last.comparison.text
          ? '오답'
          : '보류'
  )
  assert(await el('mic').isHidden())
  const report = await save()
  assert.equal(report.n, 1)
  assert.equal(report.methods.scope.solved, 1)
  await checkWidth()
  if (output) await page.screenshot({ path: output + '.png', fullPage: true })
  await page.setViewportSize({ width: 375, height: 812 })
  await checkWidth()
  if (output) await page.screenshot({ path: output + '-phone.png', fullPage: true })
  await el('check-next').click()
  assert.equal(await el('goal-number').textContent(), '목표 2 / 12')
  await el('mic').click()
  await el('stop').waitFor()
  await el('cancel').click()
  await el('mic').waitFor()
  assert.equal(runs.length, 2)
  assert.equal(runs[1].stops, 0)
  assert.deepEqual(await save(), report)
  // Pure UI boundary cases. They never count as acoustic successes.
  const states = await page.evaluate(async () => {
    const check = await import('/check.js')
    const result = []
    const msg = {
      source: null,
      final: true,
      comparison: { previous: null, text: null, other: false },
    }
    for (let i = 1; i < 12; i++) {
      check.score(msg)
      let blocked = false
      try {
        check.score(msg)
      } catch {
        blocked = true
      }
      if (!blocked) throw Error('Duplicate score')
      const next = document.querySelector('#check-next')
      result.push(next.hidden)
      if (i < 11) next.click()
    }
    return result
  })
  assert.deepEqual(states, [...Array(10).fill(false), true])
  const full = await save()
  assert.equal(full.n, 12)
  assert.equal(full.supported, 8)
  assert.equal(full.outside, 4)
  assert.equal(full.methods.scope.held, 7)
  assert.equal(full.methods.scope.solved, 1)
  assert(await el('mic').isHidden())
  await page.reload()
  await el('check-card').waitFor()
  assert.equal(await el('goal-number').textContent(), '목표 1 / 12')
  assert(await el('check-save').isHidden())
  assert(await page.evaluate(() => localStorage.length === 0 && sessionStorage.length === 0))
  await page.goto(base + '/?mode=staged')
  assert.equal(await el('check-card').count(), 0)
  assert.deepEqual(errors, [])
  console.log(
    JSON.stringify(
      {
        chromium: browser.version(),
        example: report,
        blocks: first.blocks,
        updates: first.updates.length,
        cancelKeptCount: true,
        noSavedSession: true,
        reloadCleared: true,
        mobile: true,
        simulatedUIRows: 11,
      },
      null,
      2
    )
  )
} finally {
  await browser?.close()
  unlinkSync(clip)
  rmdirSync(folder)
}

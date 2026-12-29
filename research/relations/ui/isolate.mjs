// Additional development regressions discovered during the renderer audit.
// Two unrelated subjects produce the very same generated source.
import { withBrowser, viewports, arms } from './browser.mjs'
import { read } from '../checks/evaluate.mjs'
import { existsSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const first = read('first').find((r) => r.axis === 'due' && r.index === 1).b
const other = read('more').find((r) => r.axis === 'due' && r.index === 3).b
const [before, after, out] = process.argv.slice(2)
assert(out && !existsSync(out))

async function test({ first, other }) {
  const $ = (s) => document.querySelector(s)
  const field = (n) => $('#surface [data-variable="' + n + '"]')
  const input = $('#text'),
    panel = $('#surface')
  const snap = () => ({
    label: field('이름')?.value,
    date: field('날짜')?.value,
    reference: field('기준일')?.value,
    row: panel.innerText.includes('축제'),
    undo: $('#surface button[aria-label="실행 취소"]')?.disabled === false,
  })
  const paint = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  const type = (t, commit = false) => {
    input.value = t
    input.dispatchEvent(new InputEvent('input', { bubbles: true }))
    if (commit) input.form.requestSubmit()
  }
  const fill = () => {
    for (const [name, v] of [
      ['이름', '축제'],
      ['날짜', '2028-02-29'],
      ['기준일', '2028-03-01'],
    ]) {
      const e = field(name)
      if (!e) throw Error('missing ' + name)
      e.value = v
      for (const k of ['input', 'change']) e.dispatchEvent(new Event(k, { bubbles: true }))
    }
    const add = [...panel.querySelectorAll('button')].find((x) => x.innerText.trim() === '추가')
    if (!add || add.disabled) throw Error('missing write')
    add.click()
  }
  const undo = () => $('#surface button[aria-label="실행 취소"]').click()
  const rows = {},
    checks = {}
  const kept = (r) =>
    r.row && r.label === '축제' && r.date === '2028-02-29' && r.reference === '2028-03-01' && r.undo
  const clean = (r) => !r.row && r.label === '' && r.date === '' && r.reference === '' && !r.undo
  type(first)
  await paint()
  fill()
  checks.filled = kept((rows.filled = snap()))
  type(other)
  await paint()
  checks.fresh = clean((rows.fresh = snap()))
  type(first)
  await paint()
  checks.restore = kept((rows.restored = snap()))
  input.form.requestSubmit()
  await paint()
  checks.committed = kept((rows.committed = snap()))
  type(first, true)
  await paint()
  checks.immediate = kept((rows.immediate = snap()))
  if (!checks.immediate) fill()
  type(first)
  await paint()
  checks.resumed = kept((rows.resumed = snap()))
  input.form.requestSubmit()
  await paint()
  checks.repeated = kept((rows.repeated = snap()))
  undo()
  const undone = (rows.undone = snap())
  checks.undone =
    !undone.row && undone.label === '축제' && undone.date === '2028-02-29' && undone.undo
  type(other, true)
  await paint()
  checks.nextTask = clean((rows.nextTask = snap()))
  // Start a fresh microphone turn using the deterministic Web Speech stub.
  let rec
  window.SpeechRecognition = class {
    start() {
      rec = this
      this.onstart()
    }
    abort() {}
    stop() {}
  }
  $('#mic').click()
  const hear = (transcript, isFinal = false) =>
    rec.onresult({ results: [Object.assign([{ transcript }], { isFinal })] })
  hear(first)
  await paint()
  fill()
  hear(other, true)
  await paint()
  const button = $('#message .cancel-question')
  checks.held = kept((rows.held = snap())) && Boolean(button) && input.value === first
  button?.click()
  await paint()
  checks.openFresh = Boolean(button) && clean((rows.opened = snap())) && input.value === other
  return { checks, rows }
}
await withBrowser([before, after], ['isolate.mjs'], async (meta, visit) => {
  const trials = []
  for (const size of viewports)
    for (const arm of arms) {
      const row = { arm, ...size }
      await visit(row, async (page) =>
        Object.assign(row, await page.evaluate(test, { first, other }))
      )
      row.pass = !row.errors.length && Object.values(row.checks ?? {}).every(Boolean)
      trials.push(row)
      console.log(
        row.arm,
        row.width,
        row.pass
          ? 'pass'
          : JSON.stringify({
              errors: row.errors,
              failed: Object.keys(row.checks ?? {}).filter((k) => !row.checks[k]),
            })
      )
    }
  writeFileSync(out, JSON.stringify({ ...meta, first, other, trials }, null, 2) + '\n', {
    flag: 'wx',
  })
  if (!trials.filter((t) => t.arm === 'candidate').every((t) => t.pass)) process.exitCode = 1
})

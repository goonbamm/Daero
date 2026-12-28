// Replay an immutable Vosk stream through the standalone app's Web Speech UI.
// Only hypotheses and their arrival times cross into the browser.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { setTimeout as pause } from 'node:timers/promises'
import { chromium } from 'playwright'

async function replay(events) {
  const $ = (q) => document.querySelector(q)
  const surface = $('#surface')
  const visible = (el) =>
    el.checkVisibility({ visibilityProperty: true }) && el.getClientRects().length
  const all = (q) => [...surface.querySelectorAll(q)].filter(visible)
  const fields = () => all('input:enabled,select:enabled,textarea:enabled')
  const buttons = () =>
    all(
      '.pg-actions button:enabled, .pg-grid button:enabled, .widget:not(.program) button.primary:enabled'
    )
  const state = () => ({
    screen: surface.innerText,
    fields: fields().map((el) => [
      el.ariaLabel || el.placeholder || '',
      el.type,
      el.type === 'checkbox' ? el.checked : el.value,
    ]),
    buttons: buttons().map((el) => el.innerText),
    undo: !!surface.querySelector('.program .pg-back:first-of-type:enabled'),
    invalid: !!all('[aria-invalid="true"],.pg-error').length,
  })
  function inspect(index) {
    // The public inspector reads the current preview without re-planning it.
    $('#process').click()
    const panel = $('#process-view')
    const request = panel.querySelector('li p')?.textContent
    const status = panel.querySelector('.process-status')?.textContent || ''
    const active =
      panel.querySelector('li h2')?.textContent === '요청 문장' &&
      request === $('#text').value.trim() &&
      !!request &&
      !$('#message .cancel-question') &&
      (!status || status.includes('초안'))
    const read = (title) =>
      !active
        ? null
        : ([...panel.querySelectorAll('details')]
            .find((d) => d.querySelector('summary')?.textContent === title)
            ?.querySelector('code')?.textContent ?? null)
    const source = read('실행 코드 보기')
    const tools = read('도구 설정 보기')
    $('#live').click()
    return {
      index,
      status,
      active: !!(source || tools),
      source,
      tools,
      route: source ? $('#route').innerText : '',
    }
  }
  const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
  const painted = async () => {
    await frame()
    await frame()
  }
  let rec
  window.SpeechRecognition = class {
    start() {
      rec = this
      this.onstart()
    }
    stop() {}
    abort() {}
  }
  await document.fonts.ready
  await painted()
  $('#mic').click()
  if (!rec?.interimResults || rec.continuous) throw Error('Web Speech input unavailable')
  const start = performance.now()
  const now = () => performance.now() - start
  let first = null,
    action = null,
    current,
    confirmation,
    checked = null,
    interrupted = false,
    firstPaint = null
  const arrivals = []
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
  function keeps() {
    if (!current.active || !action.changed) return false
    const actual = state()
    if (actual.invalid || (action.source && (!current.source || !actual.undo))) return false
    if (action.kind === 'click') return same(action.after, actual)
    // A later hypothesis can append fields or change the caption. Check the
    // edited control by unique label, kind and value rather than DOM identity.
    const expected = action.after.fields[0]
    return actual.fields.filter((field) => same(field, expected)).length === 1
  }
  function tryAction(index) {
    const field = fields()[0]
    const button = buttons()[0]
    if (!field && !button) return
    const before = state()
    const target = field ? before.fields[0][0] : button.innerText
    const at = now()
    if (field) {
      const value =
        {
          number: field.value === '7' ? '9' : '7',
          date: field.value === '2026-04-12' ? '2026-04-13' : '2026-04-12',
          time: field.value === '12:34' ? '12:35' : '12:34',
          range: field.value === field.max ? field.min : field.max,
        }[field.type] ?? (field.value === '해솔' ? '보람' : '해솔')
      if (field.type === 'checkbox') field.click()
      else {
        if (field.tagName === 'SELECT')
          field.selectedIndex = (field.selectedIndex + 1) % field.options.length
        else field.value = value
        field.dispatchEvent(new Event('input', { bubbles: true }))
        field.dispatchEvent(new Event('change', { bubbles: true }))
      }
    } else button.click()
    const after = state()
    const changed =
      !after.invalid &&
      (!current.source || after.undo) &&
      (field ? !same(before.fields, after.fields) : before.screen !== after.screen)
    action = {
      ...current,
      index,
      at,
      done: now(),
      kind: field ? 'input' : 'click',
      target,
      before,
      after,
      changed,
    }
    confirmation = painted().then(() => {
      if (keeps()) checked = now()
    })
  }
  // Keep arrivals independent from the frame waits for the first operation.
  for (const [index, [at, transcript]] of events.entries()) {
    while (now() < at) await new Promise((r) => setTimeout(r, Math.max(0, at - now())))
    const final = index === events.length - 1
    const result = Object.assign([{ transcript }], { isFinal: final })
    arrivals.push(now())
    rec.onresult({ results: [result] })
    const rendered = now()
    current = inspect(index)
    if (action && !keeps()) interrupted = true
    if (current.active && !action) {
      if (!first) first = { ...current, at: rendered, ...state() }
      const candidate = current
      painted().then(() => {
        if (current === candidate && !action) {
          firstPaint ??= now()
          tryAction(index)
        }
      })
    }
  }
  await painted()
  await confirmation
  await painted()
  const final = { ...current, ...state(), message: $('#message').innerText }
  const retained = !!(action && checked !== null && keeps())
  return {
    arrivals,
    first,
    firstPaint,
    action,
    checked,
    final,
    interrupted,
    retained,
    retentionCheck: now(),
  }
}

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { jobs: { type: 'string', default: '2' }, follow: { type: 'boolean' } },
})
const [wiring, flow, traces, out] = positionals
const jobs = Number(values.jobs)
if (positionals.length !== 4 || ![1, 2, 3, 4].includes(jobs))
  throw Error(
    'Usage: node replay.mjs wiring.html flow.html traces.jsonl out.jsonl [--jobs 1|2|3|4] [--follow]'
  )
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const paths = [wiring, flow]
const bytes = paths.map((path) => readFileSync(path))
const html = bytes.map(hash)
assert.equal(html[0], 'ced5cf2d9b766835153bb4da5143e82b061254ef5979a9c0c159abc08224c730')
const lines = () => readFileSync(traces, 'utf8').split('\n').slice(0, -1)
const [header, ...initial] = lines()
const meta = JSON.parse(header)
assert.equal(meta.count, meta.smoke ? 1 : 32)
if (!values.follow) assert.equal(initial.length, meta.count)
const viewport = { width: 1280, height: 880 }
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
async function trial(line, arm) {
  const { id, speechEnd, events } = JSON.parse(line)
  const trace = hash(line)
  const page = await browser.newPage({
    viewport,
    locale: 'ko-KR',
    reducedMotion: 'reduce',
    offline: true,
    serviceWorkers: 'block',
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  let timer
  const base = { id, arm, trace, speechEnd, asrFinalMs: events.at(-1)[0] - speechEnd, errors }
  try {
    await page.setContent(bytes[arm].toString('utf8'))
    const result = await Promise.race([
      page.evaluate(replay, events),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error('Replay timeout')), events.at(-1)[0] + 10000)
      }),
    ])
    const relative = (time) => (time == null ? null : time - speechEnd)
    return {
      ...base,
      ...result,
      finalMs: relative(result.arrivals.at(-1)),
      firstSurfaceMs: relative(result.first?.at),
      firstPaintMs: relative(result.firstPaint),
      firstActionMs: relative(result.action?.at),
      retentionCheckMs: relative(result.retentionCheck),
      actionConfirmedMs: relative(result.checked),
      retained250: !errors.length && result.retained && relative(result.checked) <= 250,
    }
  } catch (error) {
    errors.push(error.message)
    return { ...base, retained: false, retained250: false }
  } finally {
    clearTimeout(timer)
    await page.close()
  }
}
try {
  const info = { arms: ['wiring', 'flow'], html, viewport, browser: browser.version(), jobs, meta }
  writeFileSync(out, JSON.stringify(info) + '\n', { flag: 'wx' })
  const queue = []
  const seen = new Set()
  const pending = new Set()
  for (let i = 0; i < meta.count; i++) {
    let line = initial[i]
    if (!line && values.follow) {
      const start = Date.now()
      while (!(line = lines()[i])) {
        if (Date.now() - start > 180000) throw Error('Timed out waiting for ASR')
        await pause(500)
      }
    }
    const { id, events } = JSON.parse(line)
    assert(!seen.has(id) && events?.length)
    seen.add(id)
    for (const arm of [i % 2, 1 - (i % 2)]) {
      if (pending.size >= jobs) await Promise.race(pending)
      const run = trial(line, arm).then((row) => {
        appendFileSync(out, JSON.stringify(row) + '\n')
        console.error(id, arm, row.errors.length ? row.errors : 'complete')
        pending.delete(run)
      })
      pending.add(run)
      queue.push(run)
    }
  }
  await Promise.all(queue)
  paths.forEach((path, i) => assert.equal(hash(readFileSync(path)), html[i]))
} finally {
  await browser.close()
}

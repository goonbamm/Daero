// Serialized into an offline page. No expected field, operator, result or
// speech-end reference enters this function. Read the visible controls only.
export async function exercise({ events, speech, steps }) {
  const $ = (q) => document.querySelector(q)
  const surface = $('#surface')
  const visible = (el) =>
    el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) &&
    el.getClientRects().length
  const all = (q) => [...surface.querySelectorAll(q)].filter(visible)
  const field = () => all('.pg-input input[type="number"]:enabled')[0]
  const add = () => all('.pg-actions button').find((b) => /^(추가|기록)$/.test(b.innerText.trim()))
  const undo = () => all('.pg-back[aria-label="실행 취소"]:enabled')[0]
  const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
  const painted = async () => {
    await frame()
    await frame()
  }
  const matching = (el) => {
    const r = el.getBoundingClientRect()
    const target = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    return el.contains(target)
  }
  function reach(el) {
    if (!matching(el)) el.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    return matching(el)
  }

  const programs = []
  // Daero's public inspector does not re-plan. Exclude the stale starter
  // shown after a refusal. An edited book can be held on an older transcript.
  function inspect() {
    $('#process').click()
    const panel = $('#process-view')
    const request = panel.querySelector('li p')?.textContent
    const status = panel.querySelector('.process-status')?.textContent || ''
    const source = [...panel.querySelectorAll('details')]
      .find((d) => d.querySelector('summary')?.textContent === '실행 코드 보기')
      ?.querySelector('code')?.textContent
    $('#live').click()
    const active =
      panel.querySelector('li h2')?.textContent === '요청 문장' &&
      !!source &&
      !!request &&
      (!status || status.includes('초안'))
    if (active && !programs.includes(source)) programs.push(source)
    return {
      request,
      status,
      input: $('#text').value.trim(),
      question: !!$('#message .cancel-question'),
      program: active ? programs.indexOf(source) : null,
      route: active ? $('#route').innerText : '',
    }
  }

  let rec,
    start,
    aborted = null
  const now = () => performance.now() - start
  if (speech) {
    window.SpeechRecognition = class {
      start() {
        rec = this
        this.onstart()
      }
      stop() {}
      abort() {
        aborted = now()
      }
    }
  }
  await document.fonts.ready
  await painted()
  if (speech) {
    $('#mic').click()
    if (!rec?.interimResults || rec.continuous) throw Error('Web Speech input unavailable')
  }
  const callbacks = [],
    followup = []
  let firstPaint = null,
    action = null,
    confirmed = null,
    current,
    end = null
  start = performance.now()
  function snapshot() {
    const view = {
      index: current.index,
      field: field()?.ariaLabel ?? null,
      value: field()?.value ?? null,
      outputs: all('.pg-value output').map((o) => [o.ariaLabel, o.innerText]),
      lists: all('.pg-list').map((l) => [...l.children].filter(visible).map((c) => c.innerText)),
      undo: !!undo(),
      invalid: !!all('.pg-error,[aria-invalid="true"]').length,
    }
    return { ...view, at: now() }
  }
  // Set and add synchronously. Do not wait for another frame or another
  // transcript to decide what field to use, and never retry the first action.
  function apply(step) {
    if (step === 'undo') {
      const b = undo()
      if (!b || !reach(b)) return null
      b.click()
      return { button: '실행 취소' }
    }
    const f = field()
    const b = add()
    if (!f || !b) return null
    const edit = {
      field: f.ariaLabel,
      variable: f.dataset.variable,
      button: b.innerText.trim(),
      fieldInView: matching(f),
      buttonInView: matching(b),
    }
    if (!reach(f)) return edit
    edit.at = now()
    f.value = String(step)
    f.dispatchEvent(new Event('input', { bubbles: true }))
    f.dispatchEvent(new Event('change', { bubbles: true }))
    edit.entered = f.value
    edit.fieldChecked = now()
    if (b.disabled || !reach(b)) return edit
    edit.click = now()
    b.click()
    return edit
  }
  const pending = []
  for (const [index, [at, transcript]] of events.entries()) {
    while (now() < at) await new Promise((r) => setTimeout(r, at - now()))
    const final = index === events.length - 1
    const arrived = now()
    if (speech) {
      const result = Object.assign([{ transcript }], { isFinal: final })
      rec.onresult({ results: [result] })
    } else {
      const input = $('#text')
      input.value = transcript
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.form.requestSubmit()
    }
    const rendered = now()
    current = { index, arrived, rendered, ...inspect() }
    callbacks.push(current)
    if (action) current.check = snapshot()
    if (
      !action &&
      current.program !== null &&
      !current.question &&
      current.request === current.input
    ) {
      const candidate = current
      // Schedule independently so slow frames never hold back an ASR update.
      pending.push(
        painted().then(async () => {
          if (current !== candidate || action) return
          firstPaint ??= now()
          if (!field() || !add()) return
          action = { index, ...apply(steps[0]), after: snapshot() }
          await painted()
          confirmed = snapshot()
        })
      )
    }
  }
  if (speech) {
    end = now()
    rec.onend()
  }
  await Promise.all(pending)
  await painted()
  const final = {
    ...inspect(),
    listening: $('#mic').getAttribute('aria-pressed') === 'true',
    message: $('#message').innerText,
    check: snapshot(),
  }
  if (action?.click != null) {
    for (const step of steps.slice(1)) {
      const edit = apply(step)
      followup.push({ step, edit, check: snapshot() })
      if (!edit) break
    }
  }
  return { callbacks, firstPaint, action, confirmed, aborted, end, final, followup, programs }
}

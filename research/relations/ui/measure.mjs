const segmenter = new Intl.Segmenter('ko', { granularity: 'grapheme' })

// Everything through the second animation callback runs on the page clock.
// No automation round trip, inspector click or forced layout ends the interval.
function watch({ text, mode, types }) {
  const q = (s) => document.querySelector(s)
  const input = q('#text')
  const frame = () => new Promise((done) => requestAnimationFrame(done))
  const prefixMs = []
  const intervals = []
  input.focus({ preventScroll: true })
  input.select()

  function placement(node, panel) {
    if (!node) return null
    const r = node.getBoundingClientRect()
    const rendered =
      r.width > 0 &&
      r.height > 0 &&
      node.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
    let clipped = false
    for (let p = node.parentElement; p && p !== document.body; p = p.parentElement) {
      const style = getComputedStyle(p)
      const b = p.getBoundingClientRect()
      if (style.overflowX !== 'visible' && (r.left < b.left || r.right > b.right)) clipped = true
      if (style.overflowY !== 'visible' && (r.top < b.top || r.bottom > b.bottom)) clipped = true
    }
    const inside = (left, top, right, bottom) =>
      rendered &&
      !clipped &&
      r.left >= left &&
      r.top >= top &&
      r.right <= right &&
      r.bottom <= bottom
    const inPanel = inside(panel.left, panel.top, panel.right, panel.bottom)
    const inViewport = inside(0, 0, innerWidth, innerHeight)
    const hit = (x, y) =>
      node.contains(document.elementFromPoint(r.x + r.width * x, r.y + r.height * y))
    return {
      kind: node.tagName.toLowerCase(),
      label: node.getAttribute('aria-label') || node.innerText.trim(),
      disabled: node.matches(':disabled,[aria-disabled=true]'),
      left: r.left,
      top: r.top,
      right: r.right,
      bottom: r.bottom,
      panelTop: r.top - panel.top,
      panelBottom: r.bottom - panel.top,
      rendered,
      clipped,
      inPanel,
      firstPanelHeight: inPanel && r.bottom - panel.top <= innerHeight,
      inViewport,
      unobstructed:
        inViewport &&
        hit(0.5, 0.5) &&
        hit(0.2, 0.25) &&
        hit(0.8, 0.25) &&
        hit(0.2, 0.75) &&
        hit(0.8, 0.75),
    }
  }

  function snapshot() {
    const surface = q('#surface')
    const panel = surface.getBoundingClientRect()
    const visibleText = (s) => (q(s)?.hidden ? '' : (q(s)?.innerText ?? ''))
    const screen = surface.innerText
    const button = surface.querySelector(
      'button.primary:not(.pg-destructive,.pg-secondary),button.pg-canvas,button.pg-cell'
    )
    const field = surface.querySelector('input:not([type=hidden]),select,textarea')
    const control = placement(button ?? field, panel)
    const fields = [...surface.querySelectorAll('[data-variable]')].map((el) => [
      el.dataset.variable,
      el.type === 'checkbox' ? el.checked : el.value,
    ])
    const root = document.documentElement
    const result = {
      query: input.value,
      screen,
      message: visibleText('#message'),
      shownRoute: visibleText('#route'),
      interpretation: visibleText('#interpretation'),
      scrollY,
      viewportWidth: innerWidth,
      viewportHeight: innerHeight,
      pageWidth: root.scrollWidth,
      overflow: root.scrollWidth > root.clientWidth,
      surfaceOverflow: surface.scrollWidth > surface.clientWidth,
      surfaceTop: panel.top,
      surfaceHeight: panel.height,
      liveTop: q('#live-view').getBoundingClientRect().top,
    }

    // The starter stays on screen on a rejection. A legitimate preview also
    // has a status line, so only checking for a nonempty status is incorrect.
    q('#process').click()
    const inspector = q('#process-view')
    const request = inspector.querySelector('li p')?.textContent ?? ''
    const heading = inspector.querySelector('li h2')?.textContent
    const status = inspector.querySelector('.process-status')?.textContent ?? ''
    const details = new Map(
      [...inspector.querySelectorAll('details')].map((el) => [
        el.querySelector('summary')?.textContent,
        el.querySelector('code')?.textContent,
      ])
    )
    q('#live').click()
    const preview = status.includes('초안입니다')
    const source = details.get('실행 코드 보기') ?? null
    const tools = details.get('도구 설정 보기') ?? null
    let reason = null
    if (!screen.trim() || !panel.width || !panel.height) reason = 'blank'
    else if (q('#message .cancel-question')) reason = 'clarification'
    else if (heading !== '요청 문장' || request.trim() !== text.trim()) reason = 'stale'
    else if (status && !(mode === 'typing' && preview)) reason = 'unconfirmed'
    else if (!source && !tools) reason = 'noProgram'
    return {
      ...result,
      request,
      status,
      declined: Boolean(reason),
      response: reason ?? (preview ? 'preview' : 'committed'),
      route: reason ? '' : result.shownRoute,
      source: reason ? null : source,
      tools: reason ? null : tools,
      outline: reason ? null : (details.get('설계 명세 보기') ?? null),
      fields: reason ? [] : fields,
      control: reason ? null : control,
    }
  }

  async function finish(start, last, submit) {
    const sync = performance.now() - start
    await frame()
    const first = performance.now() - start
    await frame()
    const end = performance.now()
    const ms = end - start
    if (!last) {
      prefixMs.push(ms)
      if (ms < types) await new Promise((done) => setTimeout(done, Math.ceil(types - ms)))
      return
    }
    const timing = {
      ms,
      first,
      sync,
      submitMs: submit == null ? null : end - submit,
      prefixMs,
      intervals,
    }
    try {
      return { ...timing, ...snapshot() }
    } catch (e) {
      return { ...timing, inspectionError: String(e) }
    }
  }

  if (mode === 'submit') {
    input.value = text
    const start = performance.now()
    input.dispatchEvent(
      new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text })
    )
    const submit = performance.now()
    input.form.requestSubmit()
    return finish(start, true, submit)
  }

  let start, pending, trusted
  input.addEventListener(
    'input',
    (event) => {
      const now = performance.now()
      if (start != null) intervals.push(now - start)
      start = now
      trusted = event.isTrusted
    },
    true
  )
  document.addEventListener('input', (event) => {
    if (event.target === input) pending = finish(start, input.value === text)
  })
  return (prefix) => {
    if (!pending || !trusted || input.value !== prefix) throw Error('Lost or changed typed prefix')
    const result = pending
    pending = null
    return result
  }
}

export async function measure(page, row, types) {
  const { text, mode } = row
  const observation = await page.evaluateHandle(watch, { text, mode, types })
  let result
  if (mode === 'submit') result = await observation.jsonValue()
  else {
    let prefix = ''
    for (const { segment } of segmenter.segment(text)) {
      prefix += segment
      await page.keyboard.insertText(segment)
      result = await observation.evaluate((wait, prefix) => wait(prefix), prefix)
    }
  }
  Object.assign(row, result)
  if (row.inspectionError) row.errors.push(row.inspectionError)
  else {
    if (row.query !== text) row.errors.push('Final input differs from prompt')
    if (row.viewportWidth !== row.width || row.viewportHeight !== row.height)
      row.errors.push('Viewport mismatch')
  }
}

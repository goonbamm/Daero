const $ = (id) => document.getElementById(id)
const node = (tag, text) => {
  const el = document.createElement(tag)
  el.textContent = text
  return el
}
const names = { ordinary: '기존 인식', numeric: '숫자 보조' }
const done = (r, ms = Infinity) => r.ready !== null && r.ready <= ms
const filters = {
  all: () => true,
  gain: (r) => !done(r.ordinary) && done(r.numeric),
  loss: (r) => done(r.ordinary) && !done(r.numeric),
  both: (r) => done(r.ordinary) && done(r.numeric),
  neither: (r) => !done(r.ordinary) && !done(r.numeric),
  digits: (r) => r.numeric.reason === 'quantities',
  formula: (r) => r.numeric.reason === 'formula',
  late: (r) => done(r.numeric) && !done(r.numeric, 250),
  earlier: (r) => !done(r.ordinary, 0) && done(r.numeric, 0),
}
const clock = (ms) => (ms > 0 ? '+' : '') + ms + ' ms'
const reason = (v) => {
  if (v.reason === 'quantities') return '최종 수량이 원문과 다릅니다.'
  if (v.reason === 'formula') return '최종 수량은 맞지만 식이 다릅니다.'
  if (v.reason === 'recognizer') return '음성 인식을 마치지 못했습니다.'
  if (v.reason) return '마지막 앱이 검사를 통과하지 못했습니다.'
  return '첫 성공 ' + clock(v.ready) + ' · ' + v.edits + '회 편집 통과'
}

export function pairedView({ pairs, rows, evaluate, openText, activeText }) {
  const find = new Map(rows.map((r) => [r.id, r]))
  const set = $('audio-set'),
    filter = $('paired-filter'),
    picker = $('paired-case'),
    time = $('paired-time')
  let current,
    group,
    list,
    preset = '0'
  function switchView(speech) {
    $('text-panel').hidden = speech
    $('comparison').hidden = !speech
    $('text-mode').setAttribute('aria-pressed', String(!speech))
    $('audio-mode').setAttribute('aria-pressed', String(speech))
  }
  $('text-mode').onclick = () => switchView(false)
  $('audio-mode').onclick = () => {
    switchView(true)
    if (!current) refresh()
  }
  $('read-case').onclick = () => {
    switchView(false)
    openText(current.id)
    $('case').focus()
  }
  $('compare-voice').onclick = () => {
    const id = activeText()
    set.value = pairs.fresh.some((v) => v.id === id) ? 'fresh' : 'replay'
    filter.value = 'all'
    switchView(true)
    refresh()
    picker.value = id
    choose()
    picker.focus()
  }
  const count = (f) => group.filter(f).length
  function refresh() {
    const fresh = set.value === 'fresh'
    group = pairs[set.value]
    $('study-note').textContent = fresh
      ? '글로 평가한 문장의 새 합성 음성입니다. 두 문항마다 실행 순서를 바꿨습니다.'
      : '이전에 들었던 녹음입니다. 첫 시험의 기존 인식과 오류를 본 뒤 만든 숫자 보조를 비교합니다.'
    $('paired-counts').replaceChildren()
    for (const [key, name] of Object.entries(names)) {
      const tr = node('tr', '')
      const heading = node('th', name)
      heading.scope = 'row'
      tr.append(heading)
      for (const ms of [0, 250, 2000, Infinity]) {
        const n = count((r) => done(r[key], ms))
        const cell = node('td', String(n))
        cell.style.setProperty('--fraction', (100 * n) / group.length + '%')
        tr.append(cell)
      }
      $('paired-counts').append(tr)
    }
    $('paired-stats').textContent =
      group.length +
      '건 중 최종 결과가 새로 맞은 문항 ' +
      count(filters.gain) +
      '개 · 새로 틀린 문항 ' +
      count(filters.loss) +
      '개 · 글로 성공 ' +
      count((r) => find.get(r.id).learned) +
      '개'
    for (const option of filter.options) {
      option.dataset.name ??= option.textContent
      const n = count(filters[option.value])
      option.textContent = option.dataset.name + ' · ' + n
      option.disabled = n === 0
    }
    if (!count(filters[filter.value])) filter.value = 'all'
    selectRows()
  }
  function selectRows() {
    list = group.filter(filters[filter.value])
    picker.replaceChildren(...list.map((r) => new Option('#' + r.id, r.id)))
    choose()
  }
  function choose() {
    current = list[picker.selectedIndex]
    const row = find.get(current.id)
    const a = current.ordinary,
      b = current.numeric
    const order = a.first == null ? '기존 녹음' : (a.first ? '기존 인식' : '숫자 보조') + ' 먼저'
    $('paired-origin').textContent =
      picker.selectedIndex + 1 + ' / ' + list.length + ' · ' + current.speaker + ' · ' + order
    $('paired-prev').disabled = $('paired-next').disabled = list.length < 2
    $('paired-request').textContent = row.request
    const [value, expr] = evaluate(row.program, row.values)
    $('paired-reference').textContent = '정답 식  ' + expr + ' = ' + value
    $('paired-words').hidden = !b.used || !b.words
    $('paired-words').open = false
    $('parallel-words').textContent = b.words
    time.min = -Math.max(a.end, b.end)
    time.max = Math.max(2000, a.until, b.until)
    point(preset || '0')
  }
  function draw() {
    const ms = Number(time.value)
    $('paired-when').textContent = clock(ms)
    time.setAttribute('aria-valuetext', clock(ms))
    for (const btn of $('paired-presets').querySelectorAll('button'))
      btn.setAttribute('aria-pressed', String(btn.dataset.point === preset))
    for (const key of Object.keys(names)) {
      const entry = current[key]
      const pass = done(entry, ms)
      const state = $(key + '-state')
      state.textContent = pass ? '성공' : ms >= entry.until ? '실패' : '미통과'
      state.toggleAttribute('data-miss', !pass)
      const frame = entry.sequence.findLast((f) => f[0] <= ms + 1e-6)
      $(key + '-text').textContent = frame?.[1] || '아직 인식한 문장이 없습니다.'
      const controls = frame?.[2] ?? []
      const expected = find.get(current.id).values
      const values = $(key + '-values')
      values.replaceChildren()
      values.setAttribute('role', 'group')
      values.setAttribute('aria-label', '인식한 수량')
      for (let i = 0; i < Math.max(controls.length, expected.length); i++) {
        const match = controls[i] === expected[i]
        const chip = node('span', controls[i] ?? '–')
        chip.toggleAttribute('data-wrong', !match)
        const hint =
          i +
          1 +
          '번째 수량 · ' +
          (match ? '일치' : expected[i] == null ? '추가된 숫자' : '원문은 ' + expected[i])
        chip.title = hint
        const announcement = node('span', ' ' + hint)
        announcement.className = 'paired-description'
        chip.append(announcement)
        values.append(chip)
      }
      $(key + '-result').textContent = controls.length
        ? evaluate(frame[4], controls)[1] + ' = ' + frame[3]
        : '계산기가 아직 없습니다.'
      $(key + '-reason').textContent = reason(entry)
    }
  }
  function point(key) {
    preset = key
    time.value = preset === 'final' ? time.max : Number(preset)
    draw()
  }
  for (const b of $('paired-presets').querySelectorAll('button'))
    b.onclick = () => point(b.dataset.point)
  time.oninput = () => {
    preset = ''
    draw()
  }
  set.onchange = refresh
  filter.onchange = selectRows
  picker.onchange = choose
  for (const [key, delta] of [
    ['paired-prev', -1],
    ['paired-next', 1],
  ])
    $(key).onclick = () => {
      picker.selectedIndex = (picker.selectedIndex + delta + list.length) % list.length
      choose()
    }
}

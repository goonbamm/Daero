// __CASES__ is a build-time literal of previously scored outputs and scripts.
import { createRenderer } from '../../../../public/widgets.js'

const cases = __CASES__
const byId = (id) => document.getElementById(id)
const choose = byId('cases'),
  pool = byId('pool')
const mounted = new Map()
const set = (id, text) => {
  byId(id).textContent = text
}
const matches = (a, b) => JSON.stringify(a) === JSON.stringify(b)
let current,
  step = 1
function target(root, s) {
  if (s === 'main') return root
  const all = (sel) => Array.from(root.querySelectorAll(sel))
  let candidates
  if (typeof s !== 'string') {
    candidates = s.label
      ? all('[aria-label]').filter((x) => x.getAttribute('aria-label') === s.label)
      : all('button').filter(
          (x) => (x.getAttribute('aria-label') ?? x.innerText.trim()) === s.button
        )
  } else if (s.includes(' >> nth=')) {
    const [selector, n] = s.split(' >> nth=')
    candidates = [all(selector)[Number(n)]]
  } else if (s.includes(':has-text(')) {
    const [_, css, value] = s.match(/^(.+):has-text\('([^']+)'\)$/)
    candidates = all(css).filter((x) => x.textContent.includes(value))
  } else if (s.includes(':text-is(')) {
    const [_, css, value, child] = s.match(/^(.+):text-is\("([^"]+)"\) \+ \.pg-list > (.+)$/)
    candidates = all(css)
      .filter((x) => x.innerText.trim() === value)
      .map((v) => v.nextElementSibling.querySelector(child))
  } else candidates = all(s)
  if (candidates.length !== 1 || !candidates[0]) throw Error('조작 대상을 찾지 못했습니다.')
  return candidates[0]
}
function apply(root, script) {
  if (!step) return { state: 'blank', message: '값을 직접 넣어 동작을 확인하세요.' }
  if (!script)
    return {
      state: 'unbound',
      message: '이 답에는 대응하는 조작 기록이 없어 입력란을 비워 두었습니다.',
    }
  const checks = []
  const end = script.steps[step - 1]
  if (!end) throw Error('대응하는 단계가 없습니다.')
  for (const [cmd, where, want] of script.ui.slice(0, end)) {
    const el = target(root, where)
    if (cmd === 'click') {
      if (el.disabled) throw Error('누를 수 없는 버튼입니다.')
      el.click()
    } else if (cmd === 'fill') {
      el.value = String(want)
      el.dispatchEvent(new Event('input', { bubbles: true }))
      if (el.value !== String(want) || el.hasAttribute('aria-invalid'))
        throw Error('입력할 수 없는 값입니다.')
    } else {
      const text = cmd === 'value' ? el.value : el.innerText.trim()
      const actual =
        cmd === 'lines'
          ? text
              .split(/[\n\t]+/)
              .map((x) => x.trim())
              .filter(Boolean)
          : text
      const expected = cmd === 'lines' ? want.map(String) : String(want)
      if (!['lines', 'value', 'text'].includes(cmd)) throw Error('지원하지 않는 검사입니다.')
      checks.push({ expected, actual, pass: matches(expected, actual) })
    }
  }
  const fail = checks.find((t) => !t.pass)
  const display = (value) => (Array.isArray(value) ? value.join(' · ') : value)
  if (fail)
    return {
      state: 'different',
      message:
        '처음 달라진 값   기대 ' + display(fail.expected) + '   /   실제 ' + display(fail.actual),
    }
  if (!checks.length) throw Error('확인한 값이 없습니다.')
  return {
    state: 'matched',
    message: '이 단계까지 확인한 값 ' + checks.length + '개가 일치합니다.',
  }
}
function show(id, data, output) {
  const root = byId(id)
  const view = byId(output)
  mounted.get(id)?.destroy()
  mounted.delete(id)
  root.replaceChildren()
  if (!data.source) {
    view.textContent = '보류도 원래 평가에 포함합니다.'
    view.dataset.state = 'empty'
    return
  }
  const renderer = createRenderer(root, { language: 'ko' })
  mounted.set(id, renderer)
  renderer.render([{ type: 'program', source: data.source }])
  try {
    const { state, message } = apply(root, data.script)
    view.textContent = message
    view.dataset.state = state
  } catch (error) {
    view.dataset.state = 'error'
    view.textContent = '재생을 멈췄습니다. ' + error.message
  }
}
function selected() {
  const d = current.answers[Number(pool.value)]
  const selected = Number(pool.value) === 0
  set('automatic', selected ? '실험판 첫 답' : '선택하지 않은 후보')
  const verdict = byId('verdict')
  verdict.dataset.kind = !d.token ? 'empty' : d.ok ? 'success' : 'wrong'
  verdict.textContent = !d.token ? '보류' : d.ok ? '성공' : '오답'
  set('delay', selected ? current.ms.toFixed(2) + ' ms' : '시간 미측정')
  set('why', d.reason ?? '이 요청에 대해 실험판이 실행할 앱을 만들지 못했습니다.')
  byId('missing').hidden = !!d.token
  byId('original').hidden = !d.token
  byId('original').querySelector('pre').textContent = d.source ?? ''
  show('answer', d, 'observation')
}
function manual() {
  set(
    'method',
    current.manual.slots ? '16칸 중 ' + current.manual.slots + '칸 사용' : '공용 프로그램 문법'
  )
  set('count', current.guide.length + '단계')
  set('manual', current.manual.source)
  set('limits', current.manual.scope)
  show('reference', current.manual, 'check')
}
function play(n) {
  step = n
  for (const [i, b] of Array.from(document.querySelectorAll('.steps button')).entries()) {
    b.setAttribute('aria-pressed', String(i === n))
  }
  const instruction = current.guide[n - 1]
  set('action', instruction?.do ?? '양쪽 앱을 빈 상태에서 직접 비교해 보세요.')
  set(
    'expected',
    instruction
      ? '기대 결과  ' + instruction.expect
      : '번호를 누르면 예시의 입력과 결과를 확인할 수 있습니다.'
  )
  selected()
  manual()
}
function load() {
  current = cases.find((t) => t.id === location.hash.slice(1)) ?? cases.find((t) => t.id === 'H5a')
  choose.value = current.id
  document.title = 'Daero · ' + current.title + ' 비교'
  for (const d of document.querySelectorAll('details')) d.open = false
  set('category', (current.id.startsWith('H') ? '지정 조합' : '자유 요청') + '  /  ' + current.id)
  set('goal', current.text)
  pool.replaceChildren(
    ...current.answers.map((a, i) => {
      const label = !a.token
        ? '기록된 후보 없음'
        : a.index >= 0
          ? '후보 ' + (a.index + 1)
          : '이전 설계기'
      return new Option(
        (i ? '' : '첫 답 · ') + label + (a.token ? ' · ' + (a.ok ? '성공' : '오답') : ''),
        String(i)
      )
    })
  )
  pool.disabled = current.answers.length === 1
  const bar = document.querySelector('.steps')
  bar.replaceChildren(
    ...Array.from({ length: current.guide.length + 1 }, (_, i) => {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'control'
      btn.textContent = i ? i : '직접 입력'
      btn.title = i ? i + '단계까지 재생' : '입력 비우기'
      btn.setAttribute('aria-label', btn.title)
      btn.onclick = () => play(i)
      return btn
    })
  )
  play(1)
}
for (const [id, label] of [
  ['A', '자유 요청 A'],
  ['B', '자유 요청 B'],
  ['H', '지정 조합'],
]) {
  const g = document.createElement('optgroup')
  g.label = label
  for (const r of cases.filter((t) => t.id.startsWith(id)))
    g.append(new Option(r.id + ' · ' + r.title, r.id))
  choose.append(g)
}
function go(id) {
  if (location.hash.slice(1) === id) load()
  else location.hash = id
}
const move = (n) => go(cases[(choose.selectedIndex + n + cases.length) % cases.length].id)
byId('back').onclick = () => move(-1)
byId('forward').onclick = () => move(1)
choose.onchange = () => go(choose.value)
pool.onchange = selected
for (const [id, out] of [
  ['answer', 'observation'],
  ['reference', 'check'],
]) {
  const changed = (e) => {
    if (!e.isTrusted || (e.type === 'click' && !e.target.closest('button'))) return
    set(out, '직접 조작한 상태입니다. 번호를 눌러 예시를 되돌릴 수 있습니다.')
    byId(out).dataset.state = 'edited'
  }
  for (const name of ['input', 'click']) byId(id).addEventListener(name, changed)
}
for (const b of document.querySelectorAll('[data-jump]')) {
  b.onclick = () => {
    const el = byId(b.dataset.jump)
    const target = el.closest('.top,.guide,.column')
    if (el.id !== 'cases') el.tabIndex = -1
    el.focus({ preventScroll: true })
    target.scrollIntoView({ block: 'start' })
  }
}
window.addEventListener('hashchange', load)
load()

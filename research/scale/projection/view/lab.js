import weights from '../../../../public/flow-weights.js'
import { makePredictor } from '../../../../public/flow.js'
import { makePredictor as joint } from 'projected-flow'
import { createRenderer } from '../../../../public/widgets.js'
import { portable, downloadHTML } from '../../../../public/portable.js'

// The experiment log is data only. Live inference below accepts a single
// string and the original public weights, with no access to reference labels.
const $ = (id) => document.getElementById(id)
const data = JSON.parse($('records').textContent)
const put = (key, value) => {
  $(key).textContent = value
}
const el = (tag, value, cls) => {
  const x = document.createElement(tag)
  if (value != null) x.textContent = value
  if (cls) x.className = cls
  return x
}
const option = (label, value) => new Option(label, value)
function fill(id, pairs, value) {
  const x = $(id)
  x.replaceChildren(...Object.entries(pairs).map(([k, v]) => option(v, k)))
  x.value = value
}
const arms = ['original', 'projected']
const states = ['pass', 'wrong', 'declined']
const contexts = new Map()
let ko = true,
  live = false,
  model = 'published',
  filter = 'all',
  selected = 'G08'
let models
const t = (a, b) => (ko ? a : b)
const titles = () => ({
  original: t('기존 선택기', 'Original'),
  projected: t('함께 선택', 'Joint selection'),
})
const names = () => ({
  published: t('공개 Flow · 228K', 'Released Flow · 228K'),
  '228k': t('30만 행 · 228K', '300K rows · 228K'),
  '2m': t('30만 행 · 2M', '300K rows · 2M'),
})
const badges = () => ({
  pass: t('통과', 'Passed'),
  wrong: t('오류', 'Incorrect'),
  declined: t('거절', 'Declined'),
  live: t('확인 필요', 'Unverified'),
  empty: t('입력 전', 'Ready'),
})
const metrics = () => ({
  min: t('최소', 'min'),
  max: t('최대', 'max'),
  mean: t('평균', 'mean'),
  sum: t('합계', 'sum'),
  count: t('건수', 'count'),
})
const issues = () => ({
  action: t('기록 추가 행동이 없습니다.', 'No add-record action.'),
  unit: t('기록할 항목이 다릅니다.', 'Wrong quantity.'),
  fields: t('숫자 입력 구성이 다릅니다.', 'Unexpected input fields.'),
  metric: t('요청한 집계와 다릅니다.', 'Wrong set of aggregates.'),
  scope: t('전체와 이름별 구분이 다릅니다.', 'Wrong grouping.'),
  condition: t('어떤 기록을 포함할지 잘못 정했습니다.', 'Wrong filter.'),
  threshold: t('기준값이나 비교 대상이 다릅니다.', 'Wrong threshold or operands.'),
  execution: t('기록을 추가하거나 결과를 읽지 못했습니다.', 'Could not add or inspect a record.'),
  numeric: t('기록을 추가한 뒤 계산 결과가 다릅니다.', 'Wrong values after adding records.'),
})
function rows() {
  return data.models[model].rows
}
function subset(key) {
  return data.goals.filter((g) => {
    const r = rows()[g.id]
    switch (key) {
      case 'gain':
        return r.original.verdict !== 'pass' && r.projected.verdict === 'pass'
      case 'risk':
        return r.original.verdict === 'declined' && r.projected.verdict === 'wrong'
      case 'both':
        return arms.every((a) => r[a].verdict === 'pass')
      case 'condition':
        return !!g.condition
      case 'two':
        return g.metrics.length === 2
      default:
        return true
    }
  })
}
function choose() {
  const groups = {
    all: t('전체', 'All goals'),
    gain: t('새로 통과', 'New passes'),
    risk: t('거절에서 오류로', 'Decline to error'),
    both: t('둘 다 통과', 'Both passed'),
    condition: t('학습에서 뺀 조합', 'Withheld pairs'),
    two: t('집계 두 가지', 'Two aggregates'),
  }
  const options = {}
  for (const [key, title] of Object.entries(groups)) {
    const n = subset(key).length
    if (n) options[key] = title + ' · ' + n
  }
  if (!Object.hasOwn(options, filter)) filter = 'all'
  fill('filter', options, filter)
  const group = subset(filter)
  const g = group.find((x) => x.id === selected) || group[0]
  selected = g.id
  fill('choose', Object.fromEntries(group.map((x) => [x.id, x.id + ' · ' + x.unit])), selected)
  $('prev').disabled = $('next').disabled = group.length <= 1
  put('question', g.text)
  put(
    'reference',
    [
      g.unit,
      g.scope === 'group' ? t('이름별', 'By name') : t('전체', 'Overall'),
      g.condition ? (g.condition === 'ge' ? '≥ ' : '> ') + g.threshold : null,
      g.metrics.map((m) => metrics()[m]).join(' + '),
    ]
      .filter(Boolean)
      .join('  ·  ')
  )
  put('win', t('개선 사례 ', 'Gains ') + subset('gain').length)
  put('wrong', t('늘어난 오류 ', 'New errors ') + subset('risk').length)
}
function cycle(n) {
  const group = subset(filter)
  selected = group[(group.findIndex((x) => x.id === selected) + group.length + n) % group.length].id
  update()
}

// Describe the model's choices, even for a failed task. This summary reads
// only the emitted graph. The reference and example live outside inference.
function describe(nodes) {
  if (!nodes) return ''
  const ops = metrics()
  const compare = { ge: '≥', gt: '>', le: '≤', lt: '<' }
  const fields = nodes.filter((n) => n.op === 'input').map((n) => n.unit)
  const tests = nodes
    .filter((n) => Object.hasOwn(compare, n.op))
    .map((n) => {
      const [a, b] = n.args.map((i) => nodes[i].value ?? nodes[i].unit)
      return [a, compare[n.op], b].join(' ')
    })
  const ms = nodes
    .filter((n) => Object.hasOwn(ops, n.op))
    .map(
      (n) => (n.scope === 'group' ? t('이름별 ', 'Grouped ') : t('전체 ', 'Overall ')) + ops[n.op]
    )
  const action = nodes.at(-1).op
  const end = ['append', 'insert'].includes(action) ? t('추가', 'Add') : action
  return [fields.join(' + '), ...tests, ms.join(' + '), end].filter(Boolean).join('  ·  ')
}

function samplePanel(card, ctx, active) {
  const box = card.querySelector('.demo')
  box.hidden = !active || ctx.touched
  if (!active) return
  const button = box.querySelector('button')
  const status = box.querySelector('span')
  const goal = data.goals.find((g) => g.id === selected)
  const sample = data.samples[selected]
  const grouped = goal.scope === 'group'
  const fmt = (xs) => xs.map((v, i) => metrics()[goal.metrics[i]] + ' ' + v).join(' + ')
  const expected = grouped
    ? sample.expected.map(([name, ...v]) => name + ' ' + fmt(v)).join(' / ')
    : fmt(sample.expected)
  const label = () => {
    button.hidden = !!ctx.filled
    button.textContent = t('예시 8건 입력', 'Add 8 samples')
    status.textContent = ctx.filled
      ? t('예시 8건의 정답 · ', 'Expected after 8 · ') + expected
      : t('예상 결과 · ', 'Expected · ') + expected
  }
  label()
  button.onclick = () => {
    if (ctx.touched || ctx.filled) return
    const root = card.querySelector('.preview').firstElementChild.shadowRoot
    const fields = [...root.querySelectorAll('input')]
    const val = fields.find((x) => x.dataset.variable === goal.unit)
    const key = fields.find((x) => ['이름', '분류'].includes(x.dataset.variable))
    const add = [...root.querySelectorAll('button')].find((x) => x.textContent.trim() === '추가')
    const input = (el, v) => {
      el.value = v
      el.dispatchEvent(new Event('input', { bubbles: true }))
    }
    ctx.filled = true
    for (const [i, v] of sample.values.entries()) {
      if (grouped) input(key, i % 2 ? '나' : '가')
      input(val, v)
      add.click()
    }
    label()
  }
}

function mount(arm, source, warning) {
  const card = $(arm)
  const frame = card.querySelector('.preview')
  const previous = contexts.get(arm)
  const details = card.querySelector('details')
  const saved = card.querySelector('.saved')
  const download = card.querySelector('.download')
  const valid = source && !warning
  const identity = [live, live ? '' : model, live ? '' : selected, source, warning].join('\u0000')
  if (!previous || previous.identity !== identity) {
    previous?.renderer?.destroy()
    frame.replaceChildren()
    details.open = false
    if (valid) {
      const slot = el('div')
      const shadow = slot.attachShadow({ mode: 'open' })
      const style = el('style', $('widget-css').textContent)
      const stage = el('div')
      shadow.append(style, stage)
      frame.append(slot)
      const renderer = createRenderer(stage, { language: ko ? 'ko' : 'en' })
      renderer.render([{ type: 'program', source }])
      const ctx = { identity, renderer }
      // Samples can only fill an untouched trial. Never replace or mix in
      // manual records, even when switching the language of the page.
      if (!live) {
        const mark = () => {
          ctx.touched = true
          card.querySelector('.demo').hidden = true
        }
        shadow.addEventListener(
          'input',
          (e) => {
            if (!ctx.filled || e.isTrusted) mark()
          },
          true
        )
        shadow.addEventListener(
          'click',
          (e) => {
            if (e.isTrusted && e.target.closest('button')) mark()
          },
          true
        )
      }
      contexts.set(arm, ctx)
    } else contexts.set(arm, { identity })
  }
  samplePanel(card, contexts.get(arm), valid && !live)
  if (!valid) {
    const box = el('div', null, 'empty')
    const [headline, text] = warning || [
      t('입력 대기 중', 'Ready'),
      t('한국어로 요청을 입력하세요.', 'Type a goal in Korean.'),
    ]
    box.append(el('strong', headline), el('span', text))
    frame.replaceChildren(box)
  }
  details.hidden = !source
  details.querySelector('summary').textContent = t('생성된 코드', 'Generated program')
  details.querySelector('.note').textContent = t(
    '허용된 명령만 처리하는 Daero 언어입니다.',
    'Daero runs these statements with its restricted interpreter.'
  )
  details.querySelector('pre').textContent = source ?? ''
  card.querySelector('.actions').hidden = !valid
  download.textContent = t('앱 HTML 저장', 'Save HTML app')
  saved.textContent = t('앱의 초기 상태만 저장됩니다.', 'Saves the initial app only.')
  download.onclick = async () => {
    if (!valid) return
    try {
      downloadHTML(await portable([{ type: 'program', source }], ko ? 'ko' : 'en'))
    } catch {
      saved.textContent = t('저장에 실패했습니다.', 'Export failed.')
    }
  }
}
function answer(arm, record) {
  const card = $(arm)
  card.dataset.state = record.verdict
  card.querySelector('h2').textContent = titles()[arm]
  card.querySelector('.status').textContent = badges()[record.verdict]
  const plan = card.querySelector('.plan')
  plan.hidden = !record.nodes
  plan.textContent = record.nodes ? t('모델의 선택 · ', 'Model · ') + describe(record.nodes) : ''
  const time = record.ns == null ? '' : ' · ' + (record.ns / 1e6).toFixed(2) + ' ms'
  card.querySelector('.hint').textContent =
    (arm === 'original'
      ? t('각 연산을 고른 뒤 연결을 검사합니다.', 'Pick operations, then check the graph.')
      : t('함께 쓸 수 있는 연산을 묶어 고릅니다.', 'Choose compatible operations together.')) + time
  let warning
  if (record.verdict === 'declined')
    warning = [
      t('앱을 만들지 못했어요', 'No app'),
      live
        ? t(
            '한 번에 기록할 값과 원하는 결과를 적어 보세요.',
            'Name a quantity to record and the desired result.'
          )
        : t('선택기가 실행할 프로그램을 내놓지 않았습니다.', 'The selector returned no program.'),
    ]
  if (record.verdict === 'wrong')
    warning = [
      issues()[record.reason],
      t(
        '이 답은 검사에서 탈락했습니다. 아래에서 코드를 볼 수 있습니다.',
        'This answer failed. See its source below.'
      ),
    ]
  mount(arm, record.source, warning)
}
function predict(text) {
  if (!text.trim()) return { original: { verdict: 'empty' }, projected: { verdict: 'empty' } }
  models ??= { original: makePredictor(weights), projected: joint(weights) }
  return Object.fromEntries(
    arms.map((arm) => {
      const app = models[arm](text)
      return [arm, { source: app?.source, nodes: app?.nodes, verdict: app ? 'live' : 'declined' }]
    })
  )
}
function update() {
  if (!live) choose()
  const pair = live ? predict($('text').value) : rows()[selected]
  const same = pair.original.source && pair.projected.source === pair.original.source
  put(
    'notice',
    live
      ? same
        ? t('두 방식이 같은 코드를 만들었습니다.', 'Both methods produced the same code.')
        : t(
            '직접 입력은 채점하지 않습니다. 실제로 기록을 추가해 확인하세요.',
            'Live requests have no answer key. Try adding records to check the result.'
          )
      : t(
          '저장한 첫 답을 재생합니다. 통과한 앱에서 값을 직접 바꿀 수 있습니다.',
          'Replaying the original answers. You can interact with passing apps.'
        )
  )
  for (const arm of arms) answer(arm, pair[arm])
}
function chart() {
  const name = live ? 'published' : model
  const stats = data.models[name].summary
  put('variant', names()[name])
  put('results', t('새로운 기록 요청 64개', '64 unseen recording tasks'))
  $('legend').replaceChildren(
    ...states.map((k) => {
      const cell = el('span')
      cell.append(el('i', null, k), badges()[k])
      return cell
    })
  )
  $('bars').replaceChildren(
    ...arms.map((a) => {
      const counts = stats[a].verdicts
      const section = el('div', null, 'stat')
      const track = el('div', null, 'track')
      track.setAttribute('aria-hidden', 'true')
      const labels = []
      for (const state of states) {
        const bar = el('div', null, state)
        bar.style.flex = String(counts[state])
        track.append(bar)
        labels.push(badges()[state] + ' ' + counts[state])
      }
      section.append(el('span', titles()[a]), track, el('span', labels.join('  ·  '), 'numbers'))
      return section
    })
  )
  const a = stats.original.verdicts,
    b = stats.projected.verdicts
  put(
    'reading',
    t(
      '통과가 ' +
        a.pass +
        '개에서 ' +
        b.pass +
        '개로 늘면서 틀린 앱도 ' +
        a.wrong +
        '개에서 ' +
        b.wrong +
        '개로 늘었습니다. 이 방식은 실험용이며 배포판은 그대로입니다.',
      'Passes rose from ' +
        a.pass +
        ' to ' +
        b.pass +
        '. Incorrect apps also rose from ' +
        a.wrong +
        ' to ' +
        b.wrong +
        '. The joint selector is experimental. The release is unchanged.'
    )
  )
}
function render() {
  document.documentElement.lang = ko ? 'ko' : 'en'
  put('language', t('English', '한국어'))
  $('language').lang = ko ? 'en' : 'ko'
  put('jump', t('결과 보기', 'Results'))
  put(
    'eyebrow',
    t('브라우저에서 실행 · 오프라인 연구 데모', 'Offline research demo · runs in your browser')
  )
  put('headline', t('한 문장으로 기록 앱 만들기', 'One goal, two ways to build a log'))
  put(
    'description',
    t(
      '같은 Transformer가 고른 입력값, 계산, 행동을 두 방식으로 연결합니다. 시험 문항을 비교하거나 한국어로 직접 입력해 보세요.',
      'See how two selectors connect fields, calculations and actions from the same Transformer. Browse the trial or type a Korean request.'
    )
  )
  put('archive', t('64개 문항 비교', 'Compare 64 goals'))
  put('live', t('직접 입력', 'Try your own'))
  $('archive').setAttribute('aria-pressed', String(!live))
  $('live').setAttribute('aria-pressed', String(live))
  $('ask').hidden = !live
  $('live-badge').hidden = !live
  $('model').hidden = live
  $('stored').hidden = live
  put('device', t('공개 Flow · 228K · 로컬 실행', 'Released Flow · 228K · on device'))
  fill('model', names(), model)
  const attrs = {
    tabs: t('요청 선택', 'Input mode'),
    model: t('저장된 모델', 'Recorded model'),
    filter: t('문항 필터', 'Task filter'),
    choose: t('문항 번호', 'Task ID'),
    prev: t('이전 문항', 'Previous task'),
    next: t('다음 문항', 'Next task'),
  }
  for (const [key, label] of Object.entries(attrs)) $(key).setAttribute('aria-label', label)
  put('ask-label', t('무엇을 기록하고 싶나요?', 'What would you like to track?'))
  $('text').placeholder = t(
    '예를 들어, 볼링 모임에서 지금까지 나온 가장 높은 점수를 알고 싶어.',
    'Enter a short Korean request…'
  )
  $('examples').replaceChildren(
    ...[
      t('최고 점수', 'Top score'),
      t('평균 횟수', 'Mean reps'),
      t('친구별 거리', 'Distance by friend'),
    ].map((label, i) => {
      const b = el('button', label)
      b.onclick = () => {
        $('text').value = data.examples[i]
        update()
      }
      return b
    })
  )
  put('clear', t('비우기', 'Clear'))
  put(
    'caution',
    t(
      '두 앱은 검증 전입니다. 개인 정보는 입력하지 마세요. 이 파일은 입력을 전송하지 않으며 앱을 바꾸거나 닫으면 기록이 사라집니다.',
      'Live answers are unverified. Avoid private details. This file sends no inputs. Switching apps or closing the file clears your records.'
    )
  )
  $('method').querySelector('summary').textContent = t(
    '원리와 측정 범위',
    'How it works and what was measured'
  )
  const facts = [
    t(
      '직접 입력에서는 같은 공개 모델이 문장을 읽고 16개 자리에 들어갈 연산, 단위, 범위와 연결에 점수를 줍니다. 각 방식은 모델을 한 번만 실행합니다.',
      'In live mode each method uses one forward pass of the same local 228,428-parameter model. It scores operations, units, scopes and links for 16 slots.'
    ),
    t(
      '새 방식은 모델이 기록 추가를 선택했을 때만 집계와 이름별 묶음, 조건과 기준값처럼 서로 의존하는 결정을 함께 내립니다. 다른 행동과 입력 제한은 같습니다.',
      'Joint selection changes only the record insertion branch. It couples choices such as grouping and aggregation or a filter and its threshold. Other actions and input checks are unchanged.'
    ),
    t(
      '비교 화면은 저장한 답을 사용합니다. 숫자 8개를 입력하고 네 번째와 여덟 번째 결과가 모두 맞아야 통과합니다. 학습에서 뺀 연산 조합은 이상과 최대, 초과와 건수입니다.',
      'The archive contains first attempts. We added eight records and checked the fourth and eighth results. Two operator pairs were held out of training, ≥ with maximum and > with count.'
    ),
    t(
      '통과한 앱에서 예시 8건을 넣어 정답과 대조해 보세요. 직접 입력을 시작하면 예시 버튼이 사라집니다. 수정 기능이나 선두 표처럼 요청에 없던 요소가 붙어도 필수 동작이 맞으면 통과합니다.',
      'Add the eight test values to a passing app, then compare the display to the expected result. Starting a manual entry hides this option. An app can pass with extra features such as editing or a leaderboard.'
    ),
    t(
      '시간은 공개 모델이 Node에서 한국어 문장을 받아 프로그램을 반환하거나 거절할 때까지입니다. 앱 화면, 조작과 음성 인식은 제외했습니다. 다른 두 크기는 별도 CPU 실험으로, 여기서는 저장한 답만 확인할 수 있습니다.',
      'Times cover the public model in Node from a Korean request to a compiled program or decline. This excludes rendering, interaction and speech recognition. The two other runs used PyTorch on CPU and are replay-only.'
    ),
    t(
      '비교 결과는 64개의 한국어 기록 요청에 한정됩니다. 실험은 계산기와 별개입니다. 이용하기 전에는 단위, 조건, 집계 방식이 맞는지 직접 확인하세요.',
      'These results cover 64 Korean recording goals. This is separate from the calculator study. Check the units, filters and aggregates before relying on any result.'
    ),
  ]
  $('details').replaceChildren(...facts.map((f) => el('p', f)))
  put('repo', t('GitHub에서 코드와 원자료 보기 ↗', 'Source and raw trials on GitHub ↗'))
  chart()
  update()
}
function mode(next) {
  live = next
  render()
  if (live) $('text').focus()
}
$('archive').onclick = () => mode(false)
$('live').onclick = () => mode(true)
$('language').onclick = () => {
  ko = !ko
  render()
}
$('model').onchange = (e) => {
  model = e.target.value
  filter = 'all'
  render()
}
$('filter').onchange = (e) => {
  filter = e.target.value
  update()
}
$('win').onclick = () => {
  filter = 'gain'
  update()
}
$('wrong').onclick = () => {
  filter = 'risk'
  update()
}
$('choose').onchange = (e) => {
  selected = e.target.value
  update()
}
$('prev').onclick = () => cycle(-1)
$('next').onclick = () => cycle(1)
$('clear').onclick = () => {
  $('text').value = ''
  update()
  $('text').focus()
}
let pending
$('text').oninput = () => {
  cancelAnimationFrame(pending)
  pending = requestAnimationFrame(() => {
    if (live) update()
  })
}
$('text').value = data.examples[0]
render()

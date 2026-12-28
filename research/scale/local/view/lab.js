// Model and research records are separate inputs. The live predictor sees
// only the two sets of weights, the supplied string and the Flow compiler.
import { makeLocal, evidence, compact, cutoffs } from '../positions.js'
import { createRenderer } from '../../../../public/widgets.js'
import { portable, downloadHTML } from '../../../../public/portable.js'

const $ = (id) => document.getElementById(id)
const data = JSON.parse($('records').textContent)
const { base, local } = data.weights
const infer = makeLocal(base, local)
const examples = data.examples
const node = (tag, text, cls) => {
  const n = document.createElement(tag)
  if (text != null) n.textContent = text
  if (cls) n.className = cls
  return n
}
const put = (id, text) => ($(id).textContent = text)
const t = (k, e) => (ko ? k : e)
const press = (el, yes) => el.setAttribute('aria-pressed', String(yes))
const options = (id, pairs, value) => {
  $(id).replaceChildren(...Object.entries(pairs).map(([k, label]) => new Option(label, k)))
  $(id).value = value
}
const labels = () => ({
  published: t('공개 Flow', 'Released Flow'),
  projected: t('연산 함께 선택', 'Joint selection'),
  corpus: t('문장 분류', 'Sentence'),
  plus: t('문장 + 표현', 'Sentence + phrases'),
  pooled: t('위치별 분류', 'Position model'),
  aligned: t('위치 표시 학습', 'Marked cues'),
})
const metric = () => ({
  sum: t('합계', 'Sum'),
  mean: t('평균', 'Mean'),
  min: t('최솟값', 'Min'),
  max: t('최댓값', 'Max'),
  count: t('건수', 'Count'),
  group: t('이름별', 'Grouped'),
})
const names = () => ({
  pass: t('통과', 'Pass'),
  wrong: t('오답', 'Wrong'),
  declined: t('거절', 'Declined'),
  blocked: t('거절 성공', 'Abstained'),
  emitted: t('범위 밖 출력', 'Unsupported'),
  live: t('검증 전', 'Unverified'),
  empty: t('입력 대기', 'Ready'),
})
const issue = () => ({
  action: t('요청한 추가 동작을 만들지 못했습니다.', 'The add-record action is missing.'),
  fields: t('숫자 입력 항목의 수나 위치가 다릅니다.', 'Unexpected numeric fields.'),
  unit: t('기록 항목을 잘못 골랐습니다.', 'Wrong quantity.'),
  metric: t('집계 선택이 틀렸습니다.', 'Wrong set of aggregates.'),
  scope: t('어떤 기록을 묶을지 잘못 골랐습니다.', 'Wrong grouping.'),
  condition: t('조건을 빠뜨렸거나 다르게 해석했습니다.', 'Missing or incorrect filter.'),
  threshold: t('경계값을 잘못 적용했습니다.', 'Wrong threshold.'),
  execution: t('실행 검사에 실패했습니다.', 'Execution failed.'),
  numeric: t('입력 후 결과가 다릅니다.', 'Wrong result after editing.'),
})
let ko = true,
  live = location.hash !== '#archive',
  study = 'local',
  selected = 'M23',
  filter = 'all',
  method = 'aligned'
let current = null,
  pending = 0
const record = () => data.archive[study]
const goal = () => record().goals.find((g) => g.id === selected)
const codeName = (r, g) => (g?.external && r.verdict === 'declined' ? 'blocked' : r.verdict)
const badge = (el, state) => {
  el.textContent = names()[state]
  el.dataset.state = state
}
const expected = (g) => {
  if (g.external)
    return t(
      '외부 서비스 연동이 필수이므로 거절해야 합니다.',
      'Requires an external service. Expected to decline.'
    )
  return [
    g.unit,
    g.scope === 'group' ? metric().group : t('전체', 'All'),
    g.condition ? (g.condition === 'ge' ? '≥ ' : '> ') + g.threshold : null,
    g.metrics.map((k) => metric()[k]).join(' + '),
  ]
    .filter(Boolean)
    .join(' · ')
}
function group(key) {
  return record().goals.filter((g) => {
    if (key === 'external') return g.external
    if (key === 'double') return !g.external && g.metrics.length === 2
    if (key === 'held') return !!g.condition
    if (key === 'wins' || key === 'losses') {
      const rows = record().rows[g.id]
      const best = rows[study === 'local' ? 'aligned' : 'plus'].verdict === 'pass'
      const first = rows.published.verdict === 'pass'
      return !g.external && (key === 'wins' ? best && !first : !best && first)
    }
    if (key === 'wrong') return !g.external && record().rows[g.id][method].verdict === 'wrong'
    return true
  })
}

function browse() {
  const menu = {
    all: t('전체', 'All'),
    wins: t('새로 통과', 'Gains'),
    losses: t('놓친 정답', 'Losses'),
    double: t('집계 두 가지', 'Two metrics'),
    held: t('학습 제외 조합', 'Held pairs'),
    external: t('외부 연동', 'External'),
    wrong: t('선택 모델 오답', 'Model errors'),
  }
  const counts = {}
  for (const [k, v] of Object.entries(menu)) {
    const n = group(k).length
    if (n) counts[k] = v + ' · ' + n
  }
  if (!Object.hasOwn(counts, filter)) filter = 'all'
  options('filter', counts, filter)
  const items = group(filter)
  const g = items.find((x) => x.id === selected) ?? items[0]
  selected = g.id
  options(
    'choice',
    Object.fromEntries(items.map((x) => [x.id, x.id + ' · ' + (x.unit ?? t('외부', 'API'))])),
    selected
  )
  $('prev').disabled = $('next').disabled = items.length < 2
  put('goal', g.text)
  put('truth', t('정답 · ', 'Expected · ') + expected(g))
  $('methods').replaceChildren(
    ...Object.entries(record().counts).map(([id, s]) => {
      const hit = record().rows[g.id][id]
      const btn = node('button')
      btn.dataset.method = id
      const state = node('span', '', 'badge')
      badge(state, codeName(hit, g))
      btn.append(
        node('span', labels()[id]),
        node('small', (hit.ns / 1e6).toFixed(2) + ' ms'),
        state
      )
      press(btn, method === id)
      btn.onclick = () => {
        method = id
        if (filter === 'wrong') filter = 'all'
        update()
        $('methods').querySelector('[aria-pressed=true]').focus({ preventScroll: true })
      }
      return btn
    })
  )
  return record().rows[g.id][method]
}

function liveAnswer() {
  const text = $('request').value
  if (!text.trim()) return { verdict: 'empty', nodes: [] }
  const app = infer(text)
  if (!app) return { verdict: 'declined', nodes: [] }
  return {
    source: app.source,
    verdict: 'live',
    nodes: app.nodes.filter((n) => n.op !== 'none').map((n) => [n.op, n.unit, n.scope, n.value]),
  }
}

function describe(nodes) {
  const m = metric()
  const fields = nodes
    .filter(([op]) => op === 'input')
    .map(([, unit]) => unit)
    .join(' + ')
  const metrics = nodes.filter(([op]) => op !== 'group' && Object.hasOwn(m, op))
  const cmp = { gt: '>', ge: '≥', lt: '<', le: '≤' }
  const op = nodes.find(([k]) => Object.hasOwn(cmp, k))?.[0]
  const literal = nodes.find(([k]) => k === 'fixed')?.[3]
  const rows = [
    [t('기록할 항목', 'Quantity'), fields || '—'],
    [
      t('집계 범위', 'Scope'),
      !metrics.length ? '—' : metrics[0][2] === 'group' ? m.group : t('전체', 'All records'),
    ],
    [
      t('포함 조건', 'Filter'),
      op ? [fields, cmp[op], literal].join(' ') : t('제한 없음', 'No cutoff'),
    ],
    [t('표시할 결과', 'Outputs'), metrics.map(([k]) => m[k]).join(' + ') || '—'],
  ]
  $('facts').replaceChildren(
    ...rows.map(([caption, value]) => {
      const block = node('div')
      block.append(node('dt', caption), node('dd', value))
      return block
    })
  )
}

function anchors(text) {
  // The model has no token-level explanation guarantees. Show the exact
  // strongest center, without painting a whole word with guessed boundaries.
  const signals = evidence(local, text).filter((x) =>
    x.name === 'group' ? x.probability > cutoffs.scope : x.probability >= cutoffs.metrics
  )
  const compactText = compact(text)
  const marked = $('marked')
  marked.replaceChildren()
  let at = 0
  for (const piece of text.normalize('NFC').match(/\d+(?:\.\d+)?|./gu) ?? []) {
    const length = compact(piece).length
    const keys = signals.filter((x) => length && x.at === at)
    if (keys.length) {
      const mark = node('mark', piece)
      mark.title = keys.map((x) => metric()[x.name]).join(' · ')
      marked.append(mark)
    } else marked.append(piece)
    at += length
  }
  $('alignment').hidden = !signals.length || at !== compactText.length
  put(
    'marks',
    t(
      '밑줄은 모델이 각 집계나 그룹 구분에 가장 큰 점수를 준 글자입니다.',
      'Underlines show each selected aggregate or grouping signal’s highest-scoring character.'
    )
  )
}

function fillSample(ctx, example) {
  const root = ctx.shadow
  const inputs = [...root.querySelectorAll('input')]
  const field = (name) => inputs.find((x) => x.dataset.variable === name)
  const add = [...root.querySelectorAll('button')].find((x) => x.textContent.trim() === '추가')
  const input = (name, value) => {
    const el = field(name)
    el.value = String(value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }
  ctx.inserting = true
  try {
    for (const [name, x] of example.entries) {
      if (name !== null) input('이름', name)
      input(example.unit, x)
      if (add.disabled) throw Error('Example cannot be added')
      add.click()
    }
    ctx.sample = example
  } finally {
    ctx.inserting = false
  }
}
function guide() {
  const ex = live && examples.find((x) => x.text === $('request').value)
  const sample = $('sample')
  sample.hidden = !(current?.renderer && ex && !current.manual)
  if (!sample.hidden) {
    put(
      'sample',
      current.sample ? t('빈 앱으로 시작', 'Start empty') : t('예시 값 채우기', 'Try sample values')
    )
    put(
      'guideText',
      current.sample
        ? t(
            '예시 ' + ex.entries.length + '건을 넣었습니다. 조건을 바꿔 보세요.',
            'Loaded ' + ex.entries.length + ' sample rows. Try editing a value.'
          )
        : t('직접 기록하거나 예시 값을 넣어 보세요.', 'Enter a record or try sample values.')
    )
  } else
    put(
      'guideText',
      live
        ? t(
            '모델이 해석한 단위와 조건을 확인해 주세요.',
            'Check the predicted quantity, filter and outputs.'
          )
        : t(
            '기록된 첫 답을 표시합니다. 다시 생성하지 않습니다.',
            'Showing the saved first answer without new inference.'
          )
    )
}
function why(state, reason) {
  if (state === 'empty')
    return [
      t('무엇을 기록할까요?', 'What will you track?'),
      t(
        '한국어로 목적을 적거나 예시를 골라 보세요.',
        'Enter a Korean request or choose an example.'
      ),
    ]
  if (state === 'declined')
    return [
      t('앱을 만들지 못했습니다.', 'No app generated.'),
      live
        ? t(
            '한 종류의 숫자와 보고 싶은 통계를 적어 보세요. 지원하는 통계는 합계, 평균, 최솟값, 최댓값, 건수입니다.',
            'Try one numeric quantity and up to two results from sum, mean, min, max or count.'
          )
        : t(
            '모델이 응답을 거절했습니다. 이 요청은 기록 앱으로 풀 수 있습니다.',
            'The model abstained on a supported recording request.'
          ),
    ]
  if (state === 'blocked')
    return [
      t('외부 연동이 필요한 요청입니다.', 'Requires an external service.'),
      t(
        '이 모델이 프로그램을 내놓지 않아 거절 검사에 통과했습니다.',
        'The model did not return an app. This counts as a correct abstention.'
      ),
    ]
  if (state === 'emitted')
    return [
      t('외부 연동을 처리할 수 없습니다.', 'Required external service missing.'),
      t(
        '모델이 범위 밖 요청에 앱을 내놓았습니다. 실제 연동은 없습니다.',
        'The model produced an app for an unsupported task. No service is connected.'
      ),
    ]
  return [
    issue()[reason] ?? t('검사 실패', 'Failed'),
    t(
      '정답과 모델이 선택한 내용을 비교해 보세요. 생성된 코드는 아래에서 확인할 수 있습니다.',
      'Compare the prediction with the reference and inspect the source.'
    ),
  ]
}

function mount(r, initial) {
  const state = codeName(r, live ? null : goal())
  const valid = state === 'pass' || state === 'live'
  const key = live ? 'live:' + r.source : 'archive:' + selected + ':' + method
  const card = $('stage')
  badge($('state'), state)
  card.dataset.state = state
  const area = $('preview')
  if (
    !current ||
    current.key !== key ||
    (live && current.sample && current.sample.text !== $('request').value)
  ) {
    current?.renderer?.destroy()
    area.replaceChildren()
    current = { key }
    $('source').open = false
    if (valid) {
      const host = node('div')
      const shadow = host.attachShadow({ mode: 'open' })
      const stage = node('div')
      shadow.append(node('style', $('widget-css').textContent), stage)
      area.append(host)
      const renderer = createRenderer(stage, { language: 'ko' })
      renderer.render([{ type: 'program', source: r.source }])
      Object.assign(current, { renderer, shadow })
      const ctx = current
      const mark = () => {
        if (!ctx.inserting) {
          ctx.manual = true
          ctx.sample = null
          guide()
        }
      }
      shadow.addEventListener('input', mark, true)
      shadow.addEventListener(
        'click',
        (e) => {
          if (e.target.closest('button')) mark()
        },
        true
      )
      if (live && initial) fillSample(ctx, initial)
    }
  }
  if (!valid) {
    const [a, b] = why(state, r.reason)
    const error = node('div', '', 'blank')
    error.append(node('strong', a), node('span', b))
    area.replaceChildren(error)
  }
  $('source').hidden = !r.source
  $('source').querySelector('pre').textContent = r.source ?? ''
  const save = card.querySelector('.download')
  save.hidden = !valid
  save.textContent = t('HTML 저장', 'Save HTML')
  $('saveNote').hidden = !valid
  put(
    'saveNote',
    t(
      '저장한 파일은 빈 기록으로 시작합니다. 이 화면의 입력값은 포함하지 않습니다.',
      'The saved app starts empty. Entries and edits here are excluded.'
    )
  )
  save.onclick = async () => {
    if (!valid) return
    try {
      downloadHTML(await portable([{ type: 'program', source: r.source }], 'ko'))
    } catch {
      put('saveNote', t('저장할 수 없습니다.', 'Export failed.'))
    }
  }
  guide()
}

function summary() {
  const trial = live ? 'local' : study
  const group = data.archive[trial]
  const arm = live ? 'aligned' : method
  const stats = group.counts[arm]
  put('headline', labels()[arm] + t(' · 첫 시도 결과', ' · First attempts'))
  put(
    'set',
    trial === 'local'
      ? t('마지막 시험 · L, M', 'Final trial · L, M')
      : t('이전 시험 · J, K', 'Earlier trial · J, K')
  )
  const list = [
    [t('기록 앱 통과', 'Passed'), stats.pass + ' / 64'],
    [t('오답 · 거절', 'Wrong · Declined'), stats.wrong + ' · ' + stats.declined],
    [t('생성 중앙값', 'Median to decision'), stats.timing.p50ms.toFixed(2) + ' ms'],
    [t('범위 밖 요청에 출력', 'Out-of-scope apps'), stats.external + ' / 16'],
  ]
  $('counts').replaceChildren(
    ...list.map(([caption, value]) => {
      const group = node('div')
      group.append(node('span', caption), node('strong', value))
      return group
    })
  )
  put(
    'limits',
    t(
      '독립적인 AI 작성자가 만든 한국어 기록 요청 64개와 외부 연동이 필요한 요청 16개를 따로 검사했습니다. 시간은 거절을 포함해 Node에서 문장을 읽고 프로그램을 만들기까지입니다. 화면 표시와 음성 인식은 제외했습니다.',
      'Independent AI authors wrote 64 Korean log requests and 16 separate requests requiring external services. Node timings include declines and compilation. They exclude rendering and speech.'
    )
  )
  $('repository').href =
    'https://github.com/goonbamm/Daero/tree/research/scale/research/scale/' + trial
}
function update(initial = null) {
  const record = live ? liveAnswer() : browse()
  const has = !!record.nodes.length
  $('inspector').hidden = !has && !record.source
  $('logic').hidden = !has
  if (has) {
    put('label', labels()[live ? 'aligned' : method])
    describe(record.nodes)
    $('alignment').hidden = !live
    if (live) anchors($('request').value)
  }
  mount(record, initial)
  summary()
}
function render(initial = null) {
  document.documentElement.lang = ko ? 'ko' : 'en'
  $('lang').lang = ko ? 'en' : 'ko'
  put('lang', t('English', '한국어'))
  put('offline', t('내 기기에서 실행', 'On device'))
  put(
    'title',
    live
      ? t('한 문장으로 만드는 기록 앱', 'Turn a goal into a record app')
      : t('같은 요청, 네 가지 답', 'One goal, four answers')
  )
  put(
    'lead',
    live
      ? t(
          '무엇을 기록하고 어떤 결과를 보고 싶은지 적어 보세요.',
          'Type a Korean goal and see how the model reads it.'
        )
      : t(
          '문항과 모델을 골라 첫 답을 직접 확인해 보세요.',
          'Choose a goal and inspect the first answer from each model.'
        )
  )
  put('live', t('직접 만들기', 'Create'))
  put('archive', t('시험 결과 비교', 'Compare trials'))
  press($('live'), live)
  press($('archive'), !live)
  $('write').hidden = !live
  $('browse').hidden = live
  $('mode').setAttribute('aria-label', t('모드', 'Mode'))
  put('ask', t('한국어로 요청하기', 'Your request in Korean'))
  put('clear', t('비우기', 'Clear'))
  put('toApp', t('기록 앱으로 이동 ↓', 'Go to the app ↓'))
  put('toGoal', t('요청으로 돌아가기 ↑', 'Back to the goal ↑'))
  $('request').placeholder = t(
    '예를 들어 모임에서 지금까지 나온 최고 점수를 알려 줘.',
    'Enter a short goal…'
  )
  $('examples').replaceChildren(
    ...examples.map((ex) => {
      const btn = node('button', t(...ex.name))
      press(btn, ex.text === $('request').value)
      btn.onclick = () => {
        $('request').value = ex.text
        current?.renderer?.destroy()
        current = null
        render(ex)
      }
      return btn
    })
  )
  put(
    'privacy',
    t(
      '네트워크로 보내지 않습니다. 개인 정보는 쓰지 마세요. 앱을 바꾸거나 닫으면 기록이 사라집니다.',
      'No data is sent. Avoid private details. Changing apps or closing this page clears entries.'
    )
  )
  put('compare', t('시험 선택', 'Study'))
  options(
    'study',
    {
      local: t('마지막 80개 · L, M', 'Final 80 · L, M'),
      factors: t('이전 80개 · J, K', 'Earlier 80 · J, K'),
    },
    study
  )
  for (const [id, k, e] of [
    ['filter', '문항 필터', 'Filter goals'],
    ['choice', '문항 선택', 'Select goal'],
    ['prev', '이전 문항', 'Previous goal'],
    ['next', '다음 문항', 'Next goal'],
    ['methods', '모델 선택', 'Select model'],
  ])
    $(id).setAttribute('aria-label', t(k, e))
  put('models', t('모델별 결과', 'Compare answers'))
  put('hint', t('첫 시도 1회', 'First attempt'))
  put(
    'times',
    t(
      '개선·손실 필터는 각 시험의 마지막 모델과 공개 Flow를 비교합니다.',
      'Gains and losses compare the last model of each study with released Flow.'
    )
  )
  put('reading', t('모델이 읽은 뜻', 'Model interpretation'))
  put('code', t('생성된 프로그램', 'Generated program'))
  put('view', t('기록 앱', 'App preview'))
  put('how', t('모델의 원리와 한계', 'How it works and where it fails'))
  $('info').replaceChildren(
    ...[
      t(
        '직접 만들기는 기록 전용 실험 모델을 사용합니다. 문장을 한 글자씩 훑으며 여러 길이의 글자 조각으로 통계 종류와 이름별 구분을 판단합니다. 별도 분류기가 단위와 비교 기호를 고릅니다.',
        'Create runs an experimental model specialized for records. Learned weights for character fragments vote at each position for aggregates and grouping. Another classifier predicts units and comparisons.'
      ),
      t(
        '모델이 찾은 요소와 문장의 숫자를 정해진 규칙에 따라 16개 연산 자리에 연결합니다. Daero가 이를 실행하고 기존 화면 구성 요소를 그립니다. 준비된 예시를 누르면 예시 기록도 함께 넣습니다.',
        'A fixed compiler connects those decisions and one number in a 16-slot graph. Daero runs it and renders standard controls. Example buttons also load sample entries.'
      ),
      t(
        '한 종류의 숫자와 최대 두 가지 집계만 다룹니다. 기록에 포함된 숫자를 기준값으로 오해할 수 있고, 조건이나 통계를 놓칠 수 있습니다. 외부 서비스 연결이나 임의 코드 실행은 지원하지 않습니다.',
        'Supports one measured quantity and up to two aggregates. Numbers can be mistaken for cutoffs. A condition or statistic may be lost. There is no external service access or arbitrary code execution.'
      ),
      t(
        '시험 결과 탭은 두 표본을 섞지 않습니다. 범위 밖 요청은 거절해야 성공입니다. 직접 만든 앱은 자동으로 채점하지 않으니 실제로 값을 추가하고 계산을 확인하세요.',
        'The two studies stay separate. External requests should be declined. Live apps are ungraded. Add values and check the results before relying on them.'
      ),
    ].map((x) => node('p', x))
  )
  put('credit', t('Daero · 기록 전용 연구 데모 · MIT', 'Daero · Records experiment · MIT'))
  put('repository', t('코드와 전체 결과 ↗', 'Code and results ↗'))
  update(initial)
}
function refresh() {
  for (const [i, b] of [...$('examples').children].entries())
    press(b, $('request').value === examples[i].text)
  update()
}
$('request').oninput = () => {
  cancelAnimationFrame(pending)
  pending = requestAnimationFrame(() => {
    if (live) refresh()
  })
}
$('clear').onclick = () => {
  $('request').value = ''
  refresh()
  $('request').focus()
}
$('sample').onclick = () => {
  const ex = examples.find((x) => x.text === $('request').value)
  if (!live || !ex || current.manual) return
  if (current.sample) {
    current.renderer.destroy()
    current = null
    update()
  } else {
    fillSample(current, ex)
    guide()
  }
}
$('lang').onclick = () => {
  ko = !ko
  render()
}
$('live').onclick = () => {
  live = true
  render()
  $('request').focus()
}
$('archive').onclick = () => {
  live = false
  render()
}
$('study').onchange = () => {
  study = $('study').value
  filter = 'all'
  selected = study === 'local' ? 'M23' : 'J06'
  method = study === 'local' ? 'aligned' : 'plus'
  update()
}
$('filter').onchange = () => {
  filter = $('filter').value
  update()
}
$('choice').onchange = () => {
  selected = $('choice').value
  update()
}
function step(n) {
  const items = group(filter)
  selected = items[(items.findIndex((x) => x.id === selected) + n + items.length) % items.length].id
  update()
}
$('next').onclick = () => step(1)
$('prev').onclick = () => step(-1)
// Keep the first usable control close to the prompt on phones. Move the
// explanation in DOM order as well, so keyboard navigation follows the layout.
const narrow = matchMedia('(max-width: 820px)')
function positionDetails() {
  const box = $('inspector')
  box.classList.toggle('card', narrow.matches)
  document.querySelector(narrow.matches ? '.split' : '.side').append(box)
}
narrow.addEventListener('change', positionDetails)
positionDetails()
$('request').value = examples[0].text
render(live ? examples[0] : null)

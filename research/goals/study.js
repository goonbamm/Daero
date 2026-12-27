import { createRenderer } from '../../public/widgets.js'
import { icon } from '../../public/icons.js'
import { markProposal } from '../../public/schema.js'
const $ = (id) => document.getElementById(id)
const sets = JSON.parse($('data').textContent)
const category = (g) => (g.summary.entries ? 3 : g.questions ? 2 : g.speech ? 0 : 1)
const duration = (ms) =>
  ms == null ? '—' : ms < 1000 ? Number(ms.toFixed(1)) + 'ms' : (ms / 1000).toFixed(2) + '초'
const delta = (n) =>
  n == null ? '미통과' : n === 0 ? '말끝과 동시' : duration(Math.abs(n)) + (n < 0 ? ' 전' : ' 후')
const seconds = (n) => (n / 1000).toFixed(2) + '초'
const routes = {
  other: '기본 도구 또는 미처리',
  local: '브라우저 설계',
  formula: '모델 · 식 한 줄',
  retry: '모델 · 전체 생성 재시도',
  full: '모델 · 전체 생성',
}
const range = $('time')
const node = (tag, text = '', cls = '') => {
  const el = document.createElement(tag)
  el.textContent = text
  el.className = cls
  return el
}
let group, trial, renderer, shown, frameId, playing, clock, last

function button(text, selected, action) {
  const b = node('button', text)
  b.setAttribute('aria-pressed', String(selected))
  b.onclick = action
  return b
}
function status(label, cls = '') {
  if (trial?.mismatch && label === '동작 검사 통과') {
    label = '수치만 통과'
    cls = 'bad'
  }
  $('badge').textContent = label
  $('badge').className = cls
}
function stop() {
  playing = false
  cancelAnimationFrame(frameId)
  $('play').replaceChildren(icon('play'), clock >= trial.final ? '다시 재생' : '재생')
}
function reset() {
  renderer?.destroy()
  renderer = createRenderer($('view'), { language: 'ko' })
  shown = null
}
function show(specs, stable) {
  const has = specs.length > 0
  $('blank').hidden = has
  $('blank').textContent =
    group.speech && clock < trial.final
      ? '목적을 알아볼 단서를 기다리고 있어요.'
      : '실행 가능한 앱이 완성되지 않았습니다.'
  renderer.render(specs, stable ? specs : [], {
    sameTurn: !!group.speech,
    turn: group.speech ? { id: 1, phase: stable ? 'committed' : 'preview' } : undefined,
  })
  $('code').textContent = has
    ? specs.map((s) => s.source ?? JSON.stringify(s, null, 2)).join('\n')
    : '—'
}
function paint(ms) {
  if (ms < clock) reset()
  clock = ms
  range.value = ms
  $('clock').textContent = seconds(ms)
  range.setAttribute('aria-valuetext', seconds(ms))
  const frame = trial.frames.findLast((f) => f.time <= ms)
  const verified = trial.passed && ms >= trial.finished
  const final = ms >= trial.final
  const specs = frame?.specs ?? []
  if (verified || final) {
    status(trial.passed ? '동작 검사 통과' : '미통과', trial.passed ? '' : 'bad')
  } else if (trial.entry != null && ms >= trial.entry) status('기록 가능 · 순위 확인 중', 'wait')
  else
    status(
      ms >= trial.done
        ? '검사 중'
        : ms >= trial.asrEnd
          ? '모델 생성 중'
          : specs.length
            ? '미리보기'
            : '듣는 중',
      'wait'
    )
  if (frame === shown) return
  shown = frame
  $('heard').textContent = frame?.text || '첫 인식 결과를 기다리는 중'
  $('step').textContent = ms >= trial.asrEnd ? '최종 문장' : '인식 중'
  show(frame?.design ? markProposal(specs, frame.design) : specs, final)
}
function play(now) {
  if (!playing) return
  const speed = trial.model && clock >= trial.asrEnd ? 8 : 1
  paint(Math.min(trial.final, clock + (now - last) * speed))
  last = now
  if (clock >= trial.final) stop()
  else frameId = requestAnimationFrame(play)
}
function go(ms) {
  paint(ms)
  stop()
}

function select(index) {
  trial = group.cases[index]
  stop()
  reset()
  for (const [i, b] of Array.from($('cases').children).entries())
    b.setAttribute('aria-pressed', String(i === index))
  const { request, lead, passed, source, speaker } = trial
  $('counter').textContent = index + 1 + ' / ' + group.cases.length
  $('request').textContent = request
  $('judge').hidden = !trial.contract
  $('criterion').textContent = trial.contract
  $('interpretation').hidden = !trial.mismatch
  $('interpretation').textContent = trial.mismatch || ''
  const alternatives = sets.filter(
    (g) =>
      g !== group &&
      (!!g.speech === !!group.speech || (g.everyday && group.everyday)) &&
      g.cases[index]?.id === trial.id &&
      g.cases[index].request === request
  )
  const prior = group.suite?.replace(/^(?:words|tail)-/, '')
  const match =
    alternatives.find((g) => prior && g.suite === prior) ??
    (group.speakers || group.suite === 'fresh-full' || group.suite?.startsWith('guarded-')
      ? alternatives.at(-1)
      : alternatives[0])
  const compare = $('compare')
  compare.hidden = !match
  if (match) {
    const v = match.cases[index]
    compare.textContent =
      match.name +
      ' 보기 · ' +
      (match.summary.entries
        ? group.questions === 'ending' || group.suite.includes('tail-')
          ? '순위 ' + delta(v.lead)
          : '기록 ' + delta(v.entered)
        : v.mismatch
          ? '수치만 통과'
          : match.speech
            ? delta(v.lead)
            : v.passed
              ? duration(v.finished)
              : '미통과') +
      ' ↗'
    compare.onclick = () => {
      choose(sets.indexOf(match), index)
      compare.focus()
    }
  }
  $('player').hidden = !group.speech
  $('entry').hidden = trial.entry == null
  $('decoded').hidden = !trial.raw
  $('raw').textContent = trial.raw ?? ''
  const stats = group.speech
    ? [
        ...(group.summary.entries
          ? [
              ['세 건 기록 완료', delta(trial.entered)],
              ['요청한 순위 확인', delta(lead)],
            ]
          : [['말끝 기준 동작 확인', delta(lead)]]),
        ['인식 확정 시점', delta(trial.asrEnd - trial.end)],
        ...(trial.model ? [['서버 모델 대기', duration(trial.final - trial.asrEnd)]] : []),
        ...(group.summary.entries ? [] : [['중간 동작 검사 실패', trial.wrong + '회']]),
        ...(group.suite?.includes('tail-') ? [['끝소리 후보 채택', trial.tails + '회']] : []),
        ['조작 상태가 바뀐 횟수', trial.lost + '회'],
      ]
    : [
        [group.questions ? '검사 전 화면 확인' : '첫 조작 가능', duration(trial.first)],
        ...(group.questions ? [] : [['생성 종료', duration(trial.done)]]),
        ['동작 확인', passed ? duration(trial.finished) : '미통과'],
      ]
  $('stats').replaceChildren(...stats.flatMap(([k, v]) => [node('dt', k), node('dd', v)]))
  if (trial.displayed)
    $('stats').append(node('dt', '기기 추정 · 최종 규칙'), node('dd', delta(trial.displayed[1])))
  if (group.speech) {
    $('kind').textContent = '합성 화자 ' + speaker
    $('duration').textContent = '발화 ' + seconds(trial.end)
    range.max = trial.final
    const marks = trial.frames.map((f) => {
      const tick = node('i')
      tick.style.left = (f.time / trial.final) * 100 + '%'
      return tick
    })
    const end = node('i', '', 'end')
    end.style.left = Math.min(100, (trial.end / trial.final) * 100) + '%'
    end.append(node('span', '말끝'))
    $('ticks').replaceChildren(...marks, end)
    $('outcome').textContent =
      (trial.entered != null
        ? '말끝 ' + delta(trial.entered) + '에 기록한 세 건이 끝까지 유지됐습니다. '
        : '') +
      (trial.mismatch
        ? '말끝 ' + delta(lead) + '에 수치 검사를 마쳤습니다.'
        : passed
          ? '말끝 ' + delta(lead) + '에 동작 확인을 마쳤습니다.'
          : '최종 결과가 동작 검사를 통과하지 못했습니다. 요청과 인식 문장을 비교해 보세요.') +
      (trial.original
        ? ' 당시 문장 점수로 다른 후보를 채택했습니다. 처음 들은 문장은 “' +
          trial.original +
          '”입니다. 이후에는 측정값 이름의 마지막 글자가 바뀌는 교체를 막았습니다.'
        : trial.review
          ? ' 두 번째 인식 결과를 채택했습니다.'
          : '') +
      (trial.refined ? ' Whisper로 한 번 더 인식했습니다.' : '') +
      (trial.model ? ' 음성 확정 후 모델 대기 구간은 8배속으로 재생하고 최종 앱만 표시합니다.' : '')
    go(trial.final)
  } else {
    $('kind').textContent = routes[trial.stage]
    $('duration').textContent = '텍스트 입력'
    status(passed ? '동작 검사 통과' : '미통과', passed ? '' : 'bad')
    $('outcome').textContent = trial.blocked
      ? '요청 금액이 생성된 식에서 확인되지 않아 적용을 보류했습니다.'
      : trial.mismatch
        ? '생성한 규칙과 요청을 비교해 보세요.'
        : passed
          ? '기록된 동작을 통과했습니다. 입력값이나 버튼을 바꿔 직접 확인하세요.'
          : trial.stage === 'other'
            ? '기본 도구가 선택됐거나 처리가 보류되어 생성된 프로그램이 없습니다.'
            : source
              ? '화면은 생성됐지만 검사에서 기대한 결과와 달랐습니다.'
              : '생성이 중단됐거나 실행할 수 없는 규칙을 받았습니다.'
    show(source ? [{ type: 'program', source }] : [], true)
  }
}

function choose(index, selected = 0) {
  group = sets[index]
  const { speech, summary: s } = group
  const family = category(group)
  for (const [i, b] of Array.from($('families').children).entries())
    b.setAttribute('aria-pressed', String(i === family))
  for (const [i, b] of Array.from($('sets').children).entries()) {
    b.setAttribute('aria-pressed', String(i === index))
    b.hidden = category(sets[i]) !== family
  }
  $('sets').dataset.count = sets.filter((g) => category(g) === family).length
  const metrics = s.entries
    ? [
        ['말끝까지 세 건 기록', s.entries.byEnd + ' / ' + s.n],
        ['말끝까지 순위 확인', s.byEnd + ' / ' + s.n],
        ['최종 순위 통과', s.passed + ' / ' + s.n],
        ['기록 시점 중앙값', delta(s.entries.when.p50)],
      ]
    : [
        [group.everyday ? '자동 검사 통과' : '동작 검사 통과', s.passed + ' / ' + s.n],
        ...(speech
          ? [
              ['말끝까지 통과', s.byEnd + ' / ' + s.n],
              ['말끝 0.5초 내 누적', s.within500 + ' / ' + s.n],
              ['통과 시점 중앙값', delta(s.verified.p50)],
            ]
          : [
              ['0.25초 내 통과', s.within250 + ' / ' + s.n],
              ...(group.questions
                ? [
                    ['통과 시간 중앙값', duration(s.verified.p50)],
                    ['통과 시간 95백분위', duration(s.verified.p95)],
                  ]
                : [
                    ['생성 종료 중앙값', duration(s.done.p50)],
                    ['생성 종료 95백분위', duration(s.done.p95)],
                  ]),
            ]),
      ]
  $('summary').replaceChildren(
    ...metrics.map(([k, v]) => {
      const stat = node('div', '', 'stat')
      stat.append(node('span', k), node('strong', v))
      return stat
    })
  )
  $('soon').textContent = speech ? '말끝까지 통과' : '0.25초 내 통과'
  $('miss').textContent = group.cases.some((r) => r.mismatch) ? '미통과·의미 오류' : '미통과'
  $('cases').replaceChildren(
    ...group.cases.map((r, i) => {
      const b = button(String(i + 1).padStart(2, '0'), false, () => select(i))
      b.className =
        r.mismatch || !r.passed ? 'miss' : (speech ? r.lead <= 0 : r.finished <= 250) ? 'soon' : ''
      b.title = (r.speaker ? r.speaker + ' · ' : '') + r.request
      b.setAttribute(
        'aria-label',
        b.textContent +
          ' ' +
          b.title +
          ' · ' +
          (r.mismatch
            ? '수치만 통과'
            : speech
              ? delta(r.lead)
              : r.passed
                ? duration(r.finished)
                : '미통과')
      )
      return b
    })
  )
  if (s.entries) {
    $('method').textContent =
      (group.questions === 'ending'
        ? '끝소리 기능을 구현한 뒤에 쓴 새 질문 12개를 다른 합성 화자 네 명이 읽었습니다. '
        : '처음 4건은 카페 질문을 합성 화자 네 명이 읽었고 다음 8건은 다른 질문입니다. ') +
      (group.suite.startsWith('words-')
        ? '실패 사례를 보고 최상급 표현과 두 인식 문장의 선택 방식을 수정해 같은 음성으로 다시 측정했습니다. '
        : '') +
      '먼저 기록하기는 정렬 방향을 듣는 동안 양쪽 결과를 함께 보여 줍니다. 끝소리 미리 읽기는 현재까지의 소리로 방향을 한 번 더 확인합니다. 이미 열린 표의 입력과 계산이 일치해야 임시 순위를 표시합니다. 세 건을 입력해 표가 끝까지 맞는지 확인한 시각과 요청한 방향으로 순위가 맞은 시각을 따로 쟀습니다. 기록 시점 중앙값은 세 건이 유지된 경우만 포함합니다. 여기서는 빈 표를 직접 조작할 수 있습니다.'
    select(selected)
    return
  }
  if (group.questions) {
    $('method').textContent =
      (group.questions === 'pilot'
        ? '개발 중에 확인한 연습 문장입니다. '
        : group.suite.startsWith('guarded-')
          ? '같은 녹음으로 명사가 끝날 때까지 표시를 미룬 효과를 확인했습니다. '
          : group.questions === 'more'
            ? '모델과 표시 규칙을 고정한 뒤 새로 쓴 질문입니다. '
            : group.retest
              ? '같은 질문의 실패를 보고 개선한 뒤 다시 검사했습니다. '
              : '생성기를 고정한 뒤 만든 새 질문입니다. ') +
      '브라우저 안에서 앱을 설계했습니다. 이름과 값을 입력하고 결과 표와 순위, 삭제, 실행 취소까지 확인했습니다. 통과 시간은 성공한 경우만 포함합니다.' +
      (speech
        ? ' 말끝 이전까지 조작이 바뀐 뒤 최종 시점까지 유지되지 않았다면 그 첫 시점은 인정하지 않습니다. 중간 동작 검사에 실패한 경우는 ' +
          s.wrong +
          '건, 입력값이나 화면 구성이 바뀐 경우는 ' +
          s.lost +
          '건입니다.'
        : '')
    select(selected)
    return
  }
  if (group.everyday) {
    $('method').textContent =
      '판정 기준을 먼저 고정하고 새 목표 16개를 각각 한 번씩 시험했습니다. 익숙한 목적 8개, 계산 응용 4개, 새 계산 4개입니다. ' +
      (speech
        ? '합성 화자 네 명이 번갈아 읽었습니다. 시간은 마지막 소리를 기준으로 동작 확인을 마치고 결과가 유지된 경우만 집계합니다. 인식 중 검사 실패는 ' +
          s.wrong +
          '건, 조작 상태 변경은 ' +
          s.lost +
          '건입니다. '
        : '문장을 한 번에 입력했습니다. 생성 종료 시간에는 실패한 시도도 포함합니다. 서버로 넘어간 요청은 ' +
          group.slow.n +
          '건입니다. ') +
      '같은 번호의 글과 음성을 오가며 결과를 확인하세요. 두 방식의 시간 기준이 다릅니다. ' +
      (group.cases.some((r) => r.mismatch)
        ? '12번은 수식이 맞아도 표시한 값의 의미가 틀렸습니다.'
        : '')
    select(selected)
    return
  }
  $('method').textContent = speech
    ? '말끝 기준 통과 시점의 중앙값은 최종 동작이 맞은 경우만 포함합니다. ' +
      (group.field
        ? (group.speakers
            ? '같은 문장을 다른 합성 화자 두 명이 번갈아 읽었습니다. 기기 추정 시간은 마지막으로 큰 소리가 난 시점부터 최종 규칙과 같은 화면을 조작할 수 있을 때까지입니다. 동작 검사와 기준이 다릅니다. '
            : group.retest
              ? '첫 실험의 실패를 분석하고 개선한 뒤 같은 녹음으로 재검사했습니다. 앞선 두 인식에서 앱을 만들 수 없을 때만 Whisper로 다시 들었습니다. '
              : '설계를 고정한 뒤 새 문장을 다른 합성 화자 두 명이 번갈아 읽었습니다. ') +
          '브라우저가 해석하지 못한 요청은 서버 모델까지 실행했습니다.'
        : '같은 개발 문장을 합성 화자 두 명이 한 번씩 읽었습니다. ' +
          (index === 0
            ? '한국어는 Zipformer 두 개로 동시에 인식했습니다.'
            : '영어는 Vosk를 사용했습니다.')) +
      ' 최종 확정 전에 한 번이라도 동작 검사에 실패한 경우는 ' +
      s.wrong +
      '건, 조작한 값이나 화면 구성이 달라진 경우는 ' +
      s.lost +
      '건입니다.'
    : (group.previous
        ? '같은 20개의 이전 직접 생성 실험에서는 모델 응답 종료 중앙값이 ' +
          duration(group.previous) +
          '였습니다. 이번에는 문장들을 보고 개선한 뒤 서버 모델을 끄고 브라우저에서 측정했습니다. '
        : group.suite === 'fresh-full'
          ? '마지막 20문장에 매번 AI로 생성을 눌렀습니다. 브라우저에서 해결할 수 있어도 4B 모델에 전체 프로그램을 요청했습니다. '
          : group.suite === 'fresh'
            ? '생성기를 고정한 뒤 마지막으로 만든 20문장입니다. 앞 8개는 익숙한 목적, 4개는 새로운 계산 조합, 마지막 8개는 더 어려운 요청입니다. '
            : group.suite.endsWith('-retest')
              ? '첫 결과와 실패 원인을 확인하고 개선한 뒤 같은 문장으로 다시 측정했습니다. '
              : '모델과 생성 규칙을 고정한 뒤 시도한 문장입니다. 앞 12개는 익숙한 목적의 변형이고 나머지 12개는 새 계산 문제입니다. ') +
      '생성 종료에는 실패한 시도도 포함합니다.' +
      (group.slow.n
        ? ' 서버 모델로 넘어간 ' +
          group.slow.n +
          '건의 종료 중앙값은 ' +
          duration(group.slow.done.p50) +
          '입니다. 모델을 미리 불러온 상태에서 실행했습니다.'
        : '')
  select(selected)
}
$('families').replaceChildren(
  ...['목적만 말하기', '생성 속도 비교', '그룹별 비교 질문', '기록 시작 시점'].map((name, family) =>
    button(name, false, () => choose(sets.findIndex((s) => category(s) === family)))
  )
)
$('sets').replaceChildren(
  ...sets.map((s, i) =>
    button(s.name, false, () => {
      const j = group?.cases.indexOf(trial) ?? -1
      choose(i, j >= 0 && s.cases[j]?.request === trial.request ? j : 0)
    })
  )
)
$('play').onclick = () => {
  if (playing) return stop()
  if (clock >= trial.final) paint(0)
  playing = true
  $('play').replaceChildren(icon('pause'), '일시 정지')
  last = performance.now()
  frameId = requestAnimationFrame(play)
}
$('end').onclick = () => go(Math.min(trial.end, trial.final))
$('entry').onclick = () => go(trial.entry)
$('final').onclick = () => go(trial.final)
range.oninput = () => go(range.valueAsNumber)
choose(0)

import report from './report.json'
import summary from '../squeeze/summary.json'
import { compile } from '../compact/compiler.mjs'
import { programView } from '../../public/program-view.js'
const $ = (id) => document.getElementById(id)
const models = { smol: 'SmolLM2 135M', q25: 'Qwen2.5 0.5B', q3: 'Qwen3 0.6B', gemma: 'Gemma 3 1B' }
const sec = (v) => (v == null ? '—' : v.toFixed(2) + '초')
function row(host, values) {
  const tr = document.createElement('tr')
  for (const v of values) {
    const td = document.createElement('td')
    td.textContent = v
    tr.append(td)
  }
  $(host).append(tr)
}
for (const [k, label] of Object.entries({
  pilot: '기존 1,016개',
  devGPT: 'GPT 개발 20개',
  blindGPT: 'GPT 평가 20개',
})) {
  const x = summary[k]
  row('pack', [label, x.tokens.mean, x.actions.mean, x.le100 + '/' + x.n])
}
for (const [k, v] of Object.entries(models)) $('model').add(new Option(v, k))
let prefix = ''
function show() {
  const x = report[prefix + $('model').value + '.jsonl'].rows[+$('case').value]
  $('src').textContent = x.src
  $('goal').textContent = x.goal
  $('speed').textContent = '첫 텍스트 ' + sec(x.ttft) + ' · 출력 종료 ' + sec(x.seconds)
  $('status').textContent = x.passed
    ? '동작 통과'
    : (x.compiled ? '동작 실패' : '컴파일 실패') + ' · ' + x.issue
  const host = $('view')
  host.replaceChildren()
  if (!x.compiled) {
    host.textContent = '실행 가능한 화면이 없습니다.'
    return
  }
  const el = document.createElement('div')
  el.className = 'program'
  host.append(el)
  programView(el, { source: compile(x.src) }, true)
}
function mode(isShort) {
  prefix = isShort ? 'short/' : 'full/'
  $('results').replaceChildren()
  for (const [k, v] of Object.entries(models)) {
    const s = report[prefix + k + '.jsonl'].stats
    row('results', [
      v,
      sec(s.medianFirst),
      sec(s.medianSeconds),
      s.compiled + '/' + s.n,
      s.passed + '/' + s.n,
    ])
  }
  $('free').setAttribute('aria-pressed', !isShort)
  $('short').setAttribute('aria-pressed', isShort)
  $('hint').textContent = isShort
    ? '제한 문법 · 96토큰 · 제목은 공통으로 추가했습니다. 별도 단순 과제라 자유 생성과 점수를 직접 비교할 수 없습니다.'
    : '단순 2개와 복합 4개 · 192토큰 · 빈 줄에서도 생성을 이어갑니다. 제목만 출력해도 시간에 포함됩니다.'
  $('case').replaceChildren()
  const names = isShort
    ? ['삼각형 넓이', '증가 버튼', '최종 가격']
    : ['삼각형 넓이', '탁구 점수판', '필름 현상액', '증가 버튼', '야간 작업 수당', '택배 요금']
  names.forEach((x, i) => $('case').add(new Option(x, i)))
  if (isShort) $('case').value = '2'
  show()
}
$('model').onchange = $('case').onchange = show
$('short').onclick = () => mode(true)
$('free').onclick = () => mode(false)
$('model').value = 'q3'
mode(true)

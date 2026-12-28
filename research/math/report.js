import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { audit, saved, names, pass } from './audit.js'
import { hash } from './source.js'
const args = process.argv.slice(2)
const option = (name) => args.find((x) => x.startsWith('--' + name + '='))?.slice(name.length + 3)
const typedOnly = args.includes('--typed')
const prefix = option('prefix') ?? saved
const checking = args.includes('--check')
if (checking) assert.ok(!typedOnly && prefix === saved)
const study = audit(prefix, option('data'), typedOnly)
const { rows, primary, info, spoken, ui, screen, voice } = study
const external = info.kind === 'external'
const count = (items, condition) => items.filter(condition).length
const percent = (value, n) => (n ? ((100 * value) / n).toFixed(1) + '%' : '—')
const ratio = (items, test) => count(items, test) + '/' + items.length
const pct = (values, p = 0.5) =>
  values.length
    ? [...values].sort((a, b) => a - b)[Math.ceil(values.length * p) - 1].toFixed(2)
    : '—'
const safe = (s) => s.replace(/[|\x60\\[\]<>*]/g, (c) => '&#' + c.charCodeAt(0) + ';')
const titles = {
  planner: 'Daero 기본 해석기',
  nearest: '유사 문항 검색',
  learned: '수량 관계 모델',
}
const result = []
const lines = (...parts) => result.push(...parts)
const n = primary.length
const wins = count(primary, (r) => pass(r) && !pass(r, 'nearest'))
const lost = count(primary, (r) => !pass(r) && pass(r, 'nearest'))
const successes = count(primary, (r) => pass(r))
const timings = (name) => primary.flatMap((r) => r.ms[name])
const p95 = pct(timings('learned'), 0.95)
const textGoal = successes >= n * 0.7
const speedGoal = Number(p95) < 50
lines(
  '# ' + (external ? '외부 한국어 문장으로 만든 계산기' : '학습 자료 내부의 개발 비교'),
  '',
  '[실험 계획](PLAN.md) · [데모](../../demo/Daero-math.zip?raw=true) · [채점 코드](check.js) · [DMath 라이선스](DMATH-LICENSE)',
  '',
  '## 첫 번째 식이 맞았나',
  '',
  '중복을 제외한 ' +
    n +
    '문항 중 첫 식이 정답과 동등하고 입력을 바꿔도 동작한 앱은 **' +
    successes +
    '개(' +
    percent(successes, n) +
    ')**였다. 정확도 70% 목표는 ' +
    (textGoal ? '달성했다.' : '달성하지 못했다.') +
    ' 준비된 상태에서 생성 시간 95백분위는 **' +
    p95 +
    'ms**였다. 50ms 미만 목표는 ' +
    (speedGoal ? '달성했다.' : '달성하지 못했다.'),
  '',
  '| 같은 질문을 받은 방식 | 첫 값과 모든 편집 통과 | 식까지 검증 | 생성 중앙값 | 95백분위 |',
  '| --- | ---: | ---: | ---: | ---: |'
)
for (const a of names) {
  const ts = timings(a)
  lines(
    '| ' +
      titles[a] +
      ' | ' +
      ratio(primary, (r) => !r.check[a].reason) +
      ' | ' +
      (a === 'planner' ? '—' : ratio(primary, (r) => !r.check[a].reason && r.check[a].identity)) +
      ' | ' +
      pct(ts) +
      ' ms | ' +
      pct(ts, 0.95) +
      ' ms |'
  )
}
lines(
  '',
  '세 방식 모두 원문에 있는 수량을 편집할 수 있어야 한다. 정답을 한 번 표시하고 멈춘 앱은 실패다. 각 숫자를 두 번씩, 모든 숫자를 함께 두 번 바꿨다. 수량 관계 모델과 검색 방식은 계산식의 수학적 동등성도 별도로 검사했다. 기존 해석기는 내장 도구를 포함해 출력 유형이 달라 조작으로 비교했다.',
  '',
  '수량 관계 모델만 맞힌 문항은 검색과 짝지어 보면 ' +
    wins +
    '개, 검색만 맞힌 문항은 ' +
    lost +
    '개다. 제시한 세 식 중 하나라도 맞은 경우는 ' +
    ratio(primary, (r) => r.check.rank > 0) +
    '다. 사용자가 다른 식을 골라야 하는 경우는 첫 선택 성공에서 제외했다.',
  '',
  'Node.js ' +
    info.node +
    ' · ' +
    info.cpu +
    '. 준비용 한 차례 뒤 ' +
    info.passes +
    '회씩 실행했다. 실패까지 포함해 측정값을 모은 뒤 가까운 순위 방식으로 백분위수를 구했다. 문장 처리와 실행기 생성까지의 시간이다. 모델 로딩, 화면 표시, 음성, 채점은 별개다. 초기 거절도 짧은 실행 시간으로 잡힌다.',
  '',
  '## 무엇을 처음 보았나',
  '',
  '공식 ' +
    (external ? '평가' : '학습 내 개발') +
    ' 자료 ' +
    info.total +
    '건 중 ' +
    rows.length +
    '건(' +
    percent(rows.length, info.total) +
    ')이 정수 2~6개를 각각 한 번씩 쓰는 조건을 충족했다. 숫자를 가린 뒤 학습 자료와 일치한 ' +
    count(rows, (r) => r.group === 'train') +
    '건, 같은 묶음에서 앞선 문장과 일치한 ' +
    count(rows, (r) => r.group === 'duplicate') +
    '건을 주 지표에서 제외했다. 전부 포함하면 ' +
    ratio(rows, (r) => pass(r)) +
    '다.',
  '',
  '| 구분 | 문항 | 기본 해석기 | 검색 | 수량 관계 모델 | 후보 세 개 중 하나 |',
  '| --- | ---: | ---: | ---: | ---: | ---: |'
)
const display = (name, set) => {
  if (set.length)
    lines(
      '| ' +
        name +
        ' | ' +
        set.length +
        ' | ' +
        names.map((a) => count(set, (r) => pass(r, a))).join(' | ') +
        ' | ' +
        count(set, (r) => r.check.rank > 0) +
        ' |'
    )
}
display(
  '학습에서 본 식 구조',
  primary.filter((r) => r.seen)
)
display(
  '학습에 없던 식 구조',
  primary.filter((r) => !r.seen)
)
display(
  '직접적인 연산 표현 있음',
  primary.filter((r) => r.cue)
)
display(
  '해당 연산 표현 없음',
  primary.filter((r) => !r.cue)
)
for (let k = 2; k <= 6; k++)
  display(
    '수량 ' + k + '개',
    primary.filter((r) => r.values.length === k)
  )
for (const category of [...new Set(primary.map((r) => r.category))].sort())
  display(
    safe(category),
    primary.filter((r) => r.category === category)
  )
lines(
  '',
  '식 구조는 수가 등장한 순서를 변수로 삼아 유리식을 전개한 결과로 구분했다. 같은 연산을 다른 어순으로 표현하면 별도 구조가 될 수 있다. [연산 표현 목록](selection.js)은 더하기·나누기 같은 어휘를 찾는 보조 분류다. 이 구분으로 사람이 느끼는 난이도를 알 수는 없다. 각 구분은 서로 겹친다. 이 실험은 짧은 한국어 수학 문장에 한정된다.'
)
if (!typedOnly) {
  const uiPass = ui.filter((r) => !r.reason)
  const by = (t) => count(spoken, (r) => r.ready !== null && r.ready <= t)
  const success = spoken.filter((r) => !r.reason)
  const q = spoken.length
  const t250 = Math.ceil(q / 2),
    t2 = Math.ceil(q * 0.8)
  lines(
    '',
    '## 브라우저에서 직접 입력했을 때',
    '',
    '동일한 데모 HTML을 오프라인 Chromium ' +
      screen.version +
      '에서 열었다. 텍스트를 넣고 두 번의 화면 갱신 콜백을 기다려 보이는 결과를 읽었다. 이 간격의 중앙값은 ' +
      pct(ui.map((r) => r.ready)) +
      'ms, 95백분위는 ' +
      pct(
        ui.map((r) => r.ready),
        0.95
      ) +
      'ms다. 실제 디스플레이에 도달하는 시간은 측정하지 않았다.',
    '',
    '입력란과 계산식을 확인하고, 실제 화면에서 편집해 동작한 앱은 **' +
      uiPass.length +
      '/' +
      ui.length +
      '**다. 통과한 앱에서 ' +
      uiPass.reduce((s, t) => s + t.edits, 0) +
      '번의 유효한 값 변경을 확인했다. Node 검사와 브라우저 판정이 달랐던 항목은 ' +
      count(ui, (t, i) => !t.reason !== pass(primary[i])) +
      '개다.',
    '',
    '## 말이 끝나는 시점',
    '',
    '주 지표 중 74자 이내 문장에서 사전에 정한 해시 순서로 ' +
      q +
      '개를 뽑았다. 같은 HTML에 Supertonic 2의 한국어 합성 음성을 실시간으로 흘려보냈다. 로컬 Zipformer 두 모델을 사용했다. 기존 사용자 목소리와 기기 마이크 품질을 반영하지 않는다.',
    '',
    '| 기준 | 발화 끝 | +250ms | +2초 | 최종 | 같은 문장 입력 |',
    '| --- | ---: | ---: | ---: | ---: | ---: |',
    '| 조작까지 통과 | ' +
      [by(0), by(250), by(2000), success.length, count(spoken, (r) => r.typed)]
        .map((v) => v + '/' + q)
        .join(' | ') +
      ' |',
    '',
    '250ms 안에 ' +
      t250 +
      '개 목표는 ' +
      (by(250) >= t250 ? '달성했다.' : '달성하지 못했다.') +
      ' 2초 안에 ' +
      t2 +
      '개 목표는 ' +
      (by(2000) >= t2 ? '달성했다.' : '달성하지 못했다.') +
      ' 최종 화면에서 모든 수량이 순서대로 맞은 항목은 ' +
      count(spoken, (r) => r.numberMatch) +
      '개다. 수량이 맞아도 식이나 조작에서 실패한 항목은 ' +
      count(spoken, (r) => r.numberMatch && r.reason) +
      '개다.',
    '',
    '브라우저는 파형만 전달받는다. 최종 앱의 입력란과 식, 초기 결과가 중간에 사라지거나 달라지지 않고 유지된 첫 화면을 기록한다. 음성 끝은 합성한 소리의 마지막 유효 샘플 시각과 브라우저 재생 종료 알림 중 이른 쪽이다. 음수는 발화가 끝나기 전에 이미 쓸 수 있었다는 뜻이다. 그 뒤 실제 입력란을 바꾸고 결과를 확인했다. 나눗셈이 정의되지 않는 편집은 화면 검사에서 빼고, 독립 실행기에서는 다음 유효한 값으로 대체했다. 재생 종료 직후에만 맞았던 임시 식은 성공으로 세지 않는다.',
    '',
    '| ID | 원문 수량 | 화면 수량 | 글 | 음성 | 편집 확인 |',
    '| --- | --- | --- | --- | --- | ---: |'
  )
  const note = {
    recognizer: '인식 실패',
    quantities: '수량 불일치',
    formula: '식 불일치',
    behavior: '동작 실패',
    display: '표시 실패',
    'live edit': '편집 실패',
    'no edits': '편집 없음',
  }
  for (const r of spoken)
    lines(
      '| ' +
        r.id +
        ' | ' +
        r.values.join(', ') +
        ' | ' +
        (r.controls.join(', ') || '—') +
        ' | ' +
        (r.typed ? '성공' : '실패') +
        ' | ' +
        (r.reason ? note[r.reason] : r.ready + ' ms') +
        ' | ' +
        r.edits +
        ' |'
    )
  const rev = readFileSync(option('rev') ?? new URL('math.rev', import.meta.url), 'utf8').trim()
  assert.match(rev, /^[0-9a-f]{40}$/)
  lines(
    '',
    '## 재현 기록',
    '',
    '[고정한 코드 ' +
      rev.slice(0, 7) +
      '](https://github.com/goonbamm/realtime-genapp/tree/' +
      rev +
      ') · [학습과 실행 방법](README.md) · [원본 DMath](https://github.com/JiwooKimAR/dmath/tree/149a7403619ac1bd6ed10f50694ad82699d5cc03)',
    '',
    'Chromium ' +
      voice.version +
      ' · ' +
      voice.cpu +
      '. 학습 파일 SHA-256은 `' +
      info.trainDigest +
      '`, 평가 파일은 `' +
      info.corpus +
      '`이다. 계산 모델은 `' +
      info.weights +
      '`, 단일 HTML은 `' +
      screen.artifact +
      '`이다.',
    '',
    '| 저장한 자료 | SHA-256 |',
    '| --- | --- |'
  )
  for (const [key, title] of [
    ['typed', '입력과 모든 시도'],
    ['screen', '브라우저 조작'],
    ['speech', '발음과 난수 시드'],
    ['voice', '음성 인식과 표시 기록'],
  ]) {
    const name = 'dmath-' + key + '.jsonl'
    lines(
      '| [' +
        title +
        '](../results/math/' +
        name +
        ') | `' +
        hash(readFileSync(prefix + '-' + key + '.jsonl')) +
        '` |'
    )
  }
}
const report = result.join('\n') + '\n'
if (checking) {
  assert.equal(readFileSync(new URL('RESULTS.md', import.meta.url), 'utf8'), report)
  console.log(
    'Replayed ' +
      rows.length +
      ' typed, ' +
      ui.length +
      ' screen and ' +
      spoken.length +
      ' voice records'
  )
} else process.stdout.write(report)

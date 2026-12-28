import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { compare, changes, by, count, metrics, locked, stored } from './ear-audit.js'
import { hash } from './source.js'

const args = process.argv.slice(2)
const arg = (name) => args.find((s) => s.startsWith('--' + name + '='))?.slice(name.length + 3)
const checking = args.includes('--check')
const folder = arg('folder') ?? stored
if (checking) assert.equal(folder, stored)
const study = compare({
  folder,
  data: arg('data'),
  firstWav: arg('first-wav'),
  nextWav: arg('next-wav'),
})
const lines = []
const add = (...xs) => lines.push(...xs)
const fmt = (n) => (n > 0 ? '+' : '') + n + ' ms'
const status = (r) =>
  r.ready != null
    ? fmt(r.ready)
    : r.reason === 'quantities'
      ? '수량 오류'
      : r.reason === 'formula'
        ? '식 오류'
        : r.reason === 'recognizer'
          ? '인식 실패'
          : '동작 오류'
const safe = (s) => s.replace(/[|<>&\[\]_*~\x60]/g, (c) => '&#' + c.charCodeAt(0) + ';')
const overall = (group) => {
  const a = metrics(group, 'ordinary'),
    b = metrics(group, 'numeric')
  return { a, b, n: group.length, typed: count(group, (r) => r.typed) }
}
const { fresh, replay } = study
const s = overall(fresh),
  t = overall(replay)
const goal = (n, target) => (n >= target ? '달성했다' : target - n + '건 부족했다')
const result = (v) =>
  v.quarter >= 20 && v.two >= 32
    ? '두 목표 모두 달성했다'
    : '250ms 목표는 ' + goal(v.quarter, 20) + '. 2초 목표는 ' + goal(v.two, 32)
assert.equal(t.a.end, 14)
assert.equal(t.a.quarter, 16)
assert.equal(t.a.two, 17)
assert.equal(t.a.final, 17)
assert.equal(t.a.numbers, 22)
assert.equal(t.typed, 36)
add(
  '# 말이 끝날 때 쓸 수 있는 한국어 계산기',
  '',
  '[계획과 재현](EAR-PLAN.md) · [측정 전 고정한 코드](https://github.com/goonbamm/realtime-genapp/tree/' +
    locked +
    ') · [직접 비교하기](../../demo/Daero-math-results.zip?raw=true) · [첫 평가](RESULTS.md)',
  '',
  '글로만 평가했던 다음 40문항을 처음 음성으로 합성해 두 방식에 들려줬다. **말끝 250ms 안에** 올바른 입력과 계산식이 유지된 앱은 기존 인식 ' +
    s.a.quarter +
    '개, 숫자 보조 ' +
    s.b.quarter +
    '개였다. **2초 안에는 ' +
    s.a.two +
    '개와 ' +
    s.b.two +
    '개**였다. 같은 문장을 글로 넣었을 때는 ' +
    s.typed +
    '개가 통과했다.',
  '',
  '숫자 보조는 발화 중에 수량과 연산 단서를 읽고 먼저 계산기를 제시한다. 두 방식이 쓰는 식 모델은 동일하다. 모두 합성 음성이며 한국어 산술 조건을 만족하는 짧은 질문에 한정된다. 사람의 음성이나 임의의 앱을 처음 만들어 내는 성공률로 일반화할 수 없다.',
  '',
  '## 같은 녹음에 두 방식을 적용한 결과',
  '',
  '| 문항 40개씩 | 방식 | 최종 수량 일치 | 말끝까지 | +250ms | +2초 | 최종 | 통과한 앱에서 확인한 편집 |',
  '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |'
)
for (const [key, group] of [
  ['새 녹음', s],
  ['기존 녹음', t],
]) {
  for (const [name, v] of [
    ['기존 인식', group.a],
    ['숫자 보조', group.b],
  ]) {
    add('| ' + [key, name, v.numbers, v.end, v.quarter, v.two, v.final, v.edits].join(' | ') + ' |')
  }
}
add(
  '',
  '- **새 녹음**에서 숫자 보조는 ' +
    result(s.b) +
    '. 글로 평가한 적이 있는 문항을 정해진 순서대로 골랐다. 두 가지 합성 목소리 F1과 M1에서 각각 열 번씩 기존 인식을 먼저, 열 번씩 숫자 보조를 먼저 실행했다.',
  '- **기존 녹음**에서 숫자 보조는 ' +
    result(t.b) +
    '. 첫 결과를 보고 고친 뒤 같은 녹음으로 재시험했다. 같은 질문을 글로 풀면 ' +
    t.typed +
    '건이 통과했다.',
  '',
  '목표는 묶음별로 40개 중 250ms 안에 20개, 2초 안에 32개다. 두 묶음을 합쳐 판정하지 않는다. 말끝 이전에 성공한 경우도 포함한다.',
  '',
  '## 같은 문항에서 바뀐 결과',
  '',
  '| 묶음 | 기준 | 둘 다 성공 | 숫자 보조만 성공 | 기존만 성공 | 둘 다 실패 |',
  '| --- | --- | ---: | ---: | ---: | ---: |'
)
for (const [title, group] of [
  ['새 녹음', fresh],
  ['기존 녹음', replay],
]) {
  for (const [name, test] of [
    ['수량', (r) => r.numberMatch],
    ['말끝', (r) => by(r, 'end')],
    ['+250ms', (r) => by(r, 'quarter')],
    ['+2초', (r) => by(r, 'two')],
    ['최종', (r) => by(r, 'final')],
  ]) {
    const { both, gained, lost, neither } = changes(group, test)
    add('| ' + [title, name, both, gained.length, lost.length, neither].join(' | ') + ' |')
  }
}
add(
  '',
  '최종 수량 일치는 원문의 숫자와 화면 입력란의 수가 등장 순서대로 전부 같다는 뜻이다. 수량이 맞아도 계산식이 다르면 실패다.',
  '',
  '| 묶음 | 숫자 보조에서 최종 단서 채택 | 수량 불일치 | 수량 일치 후 실패 | 글만 최종 성공 | 음성만 최종 성공 |',
  '| --- | ---: | ---: | ---: | ---: | ---: |'
)
for (const [title, group] of [
  ['새 녹음', fresh],
  ['기존 녹음', replay],
]) {
  const b = metrics(group, 'numeric')
  add(
    '| ' +
      [
        title,
        b.used,
        b.n - b.numbers,
        b.numbers - b.final,
        count(group, (r) => r.typed && !by(r.numeric, 'final')),
        count(group, (r) => !r.typed && by(r.numeric, 'final')),
      ].join(' | ') +
      ' |'
  )
}
add(
  '',
  '원문과 다른 수량이 들어가면 답이 우연히 일치해도 실패다. 수량이 전부 맞더라도 단위나 관계를 잘못 읽을 수 있다.',
  ...(folder === stored
    ? [
        '',
        '예를 들어 새 녹음 1570번에서 기존 인식은 293을 200과 93으로 나누고 답을 443으로 표시했다. 숫자 보조는 세 입력값 293, 392, 541을 모두 찾아 식 (541 − 392) + 293과 답 442를 표시했다. 반면 1215번에서는 21이 22로 들어가 답이 26에서 25로 어긋났다. 사용자는 입력값과 식을 고칠 수 있지만 이 경우는 실패로 남는다.',
      ]
    : []),
  '',
  '## 마지막 인식 응답까지의 대기 시간',
  '',
  '| 묶음 | 방식 | 중앙값 | 95백분위 | 인식 오류 |',
  '| --- | --- | ---: | ---: | ---: |'
)
for (const [title, group] of [
  ['새 녹음', s],
  ['기존 녹음', t],
]) {
  for (const [name, r] of [
    ['기존 인식', group.a],
    ['숫자 보조', group.b],
  ])
    add('| ' + [title, name, fmt(r.median), fmt(r.p95), r.recogErrors].join(' | ') + ' |')
}
add(
  '',
  '이 표는 마지막 인식 이후 두 번째 화면 갱신까지다. 잘못된 결과도 포함하며 마지막 응답이 없는 인식 오류는 시간 계산에서만 제외한다. 발화 중 계산기를 이미 쓸 수 있어도 마이크는 중간 쉼을 구분하려고 잠시 더 기다린다.',
  '',
  '## 검증 방법',
  '',
  '1. 두 방식 모두 Chromium ' +
    study.live.version +
    '과 ' +
    study.live.cpu +
    '에서 실행했다. 모델을 준비한 뒤 한국어 합성 음성을 실제 속도로 재생했다. 페이지로 들어간 정보는 파형뿐이다. 마이크 권한 처리, 모델 로딩, 발화 자체의 길이는 말끝 이후 지연에 들어가지 않는다.',
  '2. 녹음 재생 길이와 종료 이벤트 중 이른 시각을 기준으로 삼는다. 브라우저의 두 번째 화면 갱신 콜백에서 입력란, 식, 결과를 남긴다. 최종 프로그램과 입력, 결과가 계속 맞았던 첫 시점부터 인정한다. 사용자가 다른 후보를 고른 점수는 없다.',
  '3. 각 입력을 두 번씩, 모든 입력을 동시에 두 번 바꾼다. 정답이 정의되지 않은 DOM 변경은 편집 수에서 제외한다. 별도 실행기로 유한한 대체 입력도 검사하고 다항식 교차 곱으로 계산식이 동등한지 확인한다.',
  '4. 숫자 보조는 새로운 인식 층 외에 중간 단서 표시, 쉼 감지, 재검사 횟수도 바꾼다. 따라서 수치는 전체 구현의 비교다. 같은 특징을 두 방식에 준 [개발 비교](EAR-PLAN.md#development-only)는 별도로 기록했다.',
  '',
  '## 문항별 기록',
  '',
  '음수는 말이 끝나기 전에 조작할 수 있었던 시간이다. 실패한 문항도 그대로 남겼다. [오프라인 뷰어](../../demo/Daero-math-results.zip?raw=true)에서 **음성 비교**를 누르면 같은 녹음에서 두 방식이 만든 식과 화면을 시점별로 볼 수 있다.'
)
for (const [title, group] of [
  ['새 녹음', fresh],
  ['기존 녹음', replay],
]) {
  add(
    '',
    '<details>',
    '<summary>' + title + ' 40건 보기</summary>',
    '',
    '| 번호 | 질문 | 목소리 | 글 | 기존 인식 | 숫자 보조 | 보조의 최종 수량 |',
    '| --- | --- | --- | --- | --- | --- | --- |'
  )
  for (const r of group)
    add(
      '| ' +
        [
          r.row.id,
          safe(r.row.request),
          r.speaker,
          r.typed ? '성공' : '실패',
          status(r.ordinary),
          status(r.numeric),
          r.numeric.controls.join(', ') || '없음',
        ].join(' | ') +
        ' |'
    )
  add('', '</details>')
}
add(
  '',
  '## 원본과 재현',
  '',
  '[음성 체크](ear-audit.js) · [동작과 시간](voice-check.js) · [DMath 라이선스](DMATH-LICENSE)',
  '',
  '| 원본 | SHA-256 |',
  '| --- | --- |'
)
for (const file of [
  'dmath-voice',
  'ear-repeat',
  'ear-next',
  'ear-ordinary',
  'ear-numeric',
  'ear-development',
]) {
  const path = join(
    ['ear-repeat', 'ear-ordinary', 'ear-numeric'].includes(file) ? folder : stored,
    file + '.jsonl'
  )
  add('| [' + file + '](../results/math/' + file + '.jsonl) | @' + hash(readFileSync(path)) + '@ |')
}
add(
  '',
  '@npm run report:ear@로 위 기록을 다시 채점한다. 두 공식 데이터 파일을 준비하면 @npm run report:ear -- --data="$DATA"@로 문항 선정까지 확인한다. 녹음 파일은 @--first-wav="$FIRST" --next-wav="$NEXT"@로 해시를 대조한다. 별도 실험은 [계획](EAR-PLAN.md)에 따라 생성한 뒤 @node research/math/ear-report.js --folder="$out"@으로 구분해 확인한다.'
)
const report = lines.join('\n').replaceAll('@', String.fromCharCode(96)) + '\n'
if (checking) {
  assert.equal(readFileSync(new URL('./EAR-RESULTS.md', import.meta.url), 'utf8'), report)
  console.log(
    'Audited 40 exposed and 40 new speech pairs, 160 browser traces, all recorded controls and edits'
  )
} else process.stdout.write(report)

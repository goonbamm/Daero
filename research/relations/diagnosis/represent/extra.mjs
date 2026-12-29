// Algorithms beyond the packet experiment. Only the ordinary public VM runs
// the emitted text. Neither algorithm sees the evaluation corpus.
import { binding } from './translate.mjs'

const localTime = [
  'app 서울에서 뉴욕으로',
  'section 2007년 이후 미국의 현행 일광 절약 규칙을 2099년까지 가정합니다',
  'date 서울_날짜 = ""',
  'time 서울_시각 = ""',
  'let 연도 = slice(서울_날짜,0,4)',
  'let 유효 = 서울_날짜!="" && 서울_시각!="" && number(연도)>=2007 && number(연도)<=2099',
  'let 날짜 = 유효 ? dayNumber(서울_날짜) : 1',
  'let 분 = 유효 ? minuteNumber(서울_시각) : 0',
  // Second Sunday in March at 07:00 UTC. First Sunday in November at 06:00 UTC.
  'let 봄 = 유효 ? dayNumber(연도+"-03-08") : 1',
  'let 가을 = 유효 ? dayNumber(연도+"-11-01") : 1',
  'let 시작 = 봄+(7-봄%7)%7',
  'let 종료 = 가을+(7-가을%7)%7',
  'let 여름 = (날짜>시작 || (날짜==시작 && 분>=960)) && (날짜<종료 || (날짜==종료 && 분<900))',
  'let 현지 = 분-(여름 ? 780 : 840)',
  'let 일자 = 유효 ? 날짜+floor(현지/1440) : 1',
  'let 요일 = ["일","월","화","수","목","금","토"]',
  'show 뉴욕 = 유효 ? dateText(일자)+" "+요일[일자%7]+"요일 "+clockText(현지) : "서울 날짜와 시각을 확인하세요"',
].join('\n')

// Enumerate perfect pairings of indices, independent of names and exclusions.
// Pad an odd group with an unnamed sixth, fourth or second participant.
// No JS runs inside the app and no pairing depends on the example roster.
const pairs = []
for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) pairs.push([i, j])
function pairings([a, ...xs]) {
  if (a === undefined) return [[]]
  return xs.flatMap((b) => {
    const idx = pairs.findIndex(([i, j]) => i === a && j === b)
    return pairings(xs.filter((x) => x !== b)).map((rest) => [idx, ...rest])
  })
}
const options = (n) => JSON.stringify(pairings(Array.from({ length: n }, (_, i) => i)))
const partners = [
  'app 둘씩 짝 짓기',
  'section 서로 다른 이름을 한 줄에 한 명씩 2~6명 넣으세요. 이름에 쉼표는 빼 주세요.',
  'paragraph 명단 = ""',
  'section 피할 짝은 한 줄에 하나씩 두 이름을 쉼표로 나누세요. 빈칸도 됩니다.',
  'paragraph 피할_짝 = ""',
  'let 학생 = filter(map(split(명단,"\\n"),trim(it)),it!="")',
  'let 수 = len(학생)',
  'let 준비 = 수>=2 && 수<=6 && len(unique(학생))==수 && !includes(명단,",")',
  'let 줄 = filter(split(피할_짝,"\\n"),trim(it)!="")',
  'let 금지 = map(줄,map(split(it,","),trim(it)))',
  'let 유효 = 준비 && len(줄)<=15 && count(금지,len(it)==2 && it[0]!=it[1] && includes(학생,it[0]) && includes(학생,it[1]))==len(줄)',
  'let 기피 = map(금지,join(it,","))',
  'let 쌍 = map(' + JSON.stringify(pairs) + ',[학생[it[0]],학생[it[1]]])',
  'let 가능 = map(쌍,!includes(기피,join(it,",")) && !includes(기피,join(reverse(it),",")))',
  'let 조합 = 수<=2 ? ' + options(2) + ' : 수<=4 ? ' + options(4) + ' : ' + options(6),
  'let 위치 = 유효 ? find(조합,count(it,!가능[it])==0) : -1',
  'let 짝 = 위치<0 ? [] : map(조합[위치],쌍[it])',
  'show 편성 = !유효 ? "입력을 확인하세요" : 위치<0 ? "가능한 짝이 없습니다" : join(map(짝,it[1]=="" ? it[0]+" 혼자" : join(it," + "))," · ")',
].join('\n')

function time(t, other) {
  const set = (day, hour, result) => {
    if (day) t.set('서울_날짜', day)
    if (hour) t.set('서울_시각', hour)
    t.expect('뉴욕', result)
  }
  if (other) {
    set('2024-11-03', '14:59', '2024-11-03 일요일 01:59')
    set(null, '15:00', '2024-11-03 일요일 01:00')
    set('2024-03-01', '00:30', '2024-02-29 목요일 10:30')
    return
  }
  set('2026-01-12', '09:00', '2026-01-11 일요일 19:00')
  t.checkpoint()
  set('2026-07-13', null, '2026-07-12 일요일 20:00')
  t.checkpoint()
  set('2026-03-08', '15:59', '2026-03-08 일요일 01:59')
  set(null, '16:00', '2026-03-08 일요일 03:00')
  t.checkpoint()
}
function pair(t, other) {
  if (other) {
    t.set('명단', '돌\n말\n별\n해\n콩\n달')
    t.set('피할_짝', '말, 돌\n달,콩\n돌,해')
    t.expect('편성', '돌 + 별 · 말 + 콩 · 해 + 달')
    t.set('피할_짝', '돌,말\n돌,별\n돌,해\n돌,콩\n돌,달')
    t.expect('편성', '가능한 짝이 없습니다')
    return
  }
  const four = '가람\n나래\n다미\n라온'
  t.set('명단', four)
  t.set('피할_짝', '가람,나래\n가람,다미')
  t.expect('편성', '가람 + 라온 · 나래 + 다미')
  t.checkpoint()
  t.set('명단', four + '\n마루')
  t.expect('편성', '가람 + 라온 · 나래 + 다미 · 마루 혼자')
  t.checkpoint()
  t.set('명단', four)
  t.set('피할_짝', '가람,다미\n가람,라온')
  t.expect('편성', '가람 + 나래 · 다미 + 라온')
  t.checkpoint()
}
export function extraCases() {
  return [
    [
      'A07',
      localTime,
      time,
      '2007~2099년에 미국의 2007년 규칙과 서울 UTC+9가 유지된다고 가정한다. 법령 변경이나 다른 도시에는 적용하지 않는다.',
    ],
    [
      'A12',
      partners,
      pair,
      '서로 다른 이름 2~6개와 쉼표로 구분한 금지 쌍 15개까지 모든 짝을 탐색한다. 홀수면 한 명이 혼자 남는다.',
    ],
  ].map(([id, source, test, scope]) => {
    const a = binding(id, scope),
      b = binding(id, scope)
    test(a, false)
    test(b, true)
    return { id, source, scope, vm: a.vm, ui: a.ui, coverage: a.coverage, extra: b.vm }
  })
}

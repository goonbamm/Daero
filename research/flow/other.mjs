// Handwritten probes. The direct programs are separate from graph construction.
// Both implementations are checked through visible outputs on a single live machine.
import assert from 'node:assert/strict'

function set(vm, values) {
  for (const [name, value] of Object.entries(values)) assert.ok(vm.set(name, value))
}
function check(vm, expected) {
  const observed = {}
  for (const label of Object.keys(expected)) {
    const view = vm.view.find(
      (v) => ['table', 'show', 'list'].includes(v.kind) && v.label === label
    )
    assert.ok(view, label)
    observed[label] = view.value
  }
  assert.deepEqual(observed, expected)
  return observed
}
const at = (index, value = '$it') => ['at', value, index]
const array = (...items) => ['array', ...items]
const both = (x, ...ys) => ys.reduce((a, b) => ['&&', a, b], x)
const integer = (x, min = 0) => both(['>=', x, min], ['==', ['floor', x], x])
const minute = (time) => ['minuteNumber', time]
const padTime = (t) => ['+', ['+', ['dateText', ['floor', ['/', t, 1440]]], ' '], ['clockText', t]]

const K07 = {
  graph: {
    title: '비행기 출발 준비',
    nodes: [
      ['date', '탑승일', '2026-01-01'],
      ['time', '이륙', '12:00'],
      ['num', '여유분', 90],
      ['num', '이동분', 30],
      ['num', '준비분', 20],
      [
        'let',
        '유효',
        both(
          ['!=', '$탑승일', ''],
          ['!=', '$이륙', ''],
          integer('$여유분'),
          integer('$이동분'),
          integer('$준비분')
        ),
      ],
      [
        'let',
        '도착',
        ['-', ['+', ['*', ['dayNumber', '$탑승일'], 1440], minute('$이륙')], '$여유분'],
      ],
      ['let', '출발', ['-', '$도착', '$이동분']],
      ['let', '기상', ['-', '$출발', '$준비분']],
      ['let', '계산가능', both('$유효', ['>=', '$기상', 1440])],
      ['show', '일어날 때', ['if', '$계산가능', padTime('$기상'), '입력 확인']],
      ['show', '집에서 나갈 때', ['if', '$계산가능', padTime('$출발'), '입력 확인']],
    ],
  },
  source: `app 비행기 출발 준비
date 탑승일 = "2026-01-01"
time 이륙 = "12:00"
num 여유분 = 90
num 이동분 = 30
num 준비분 = 20
let 시간들 = [여유분,이동분,준비분]
let 유효 = 탑승일!="" && 이륙!="" && count(시간들,it<0 || floor(it)!=it)==0
let 출발 = minuteNumber(이륙)-여유분-이동분
let 기상 = 출발-준비분
let 날짜 = dayNumber(탑승일)
let 계산가능 = 유효 && 날짜+floor(기상/1440)>=1
show 일어날 때 = 계산가능 ? dateText(날짜+floor(기상/1440))+" "+clockText(기상) : "입력 확인"
show 집에서 나갈 때 = 계산가능 ? dateText(날짜+floor(출발/1440))+" "+clockText(출발) : "입력 확인"`,
  run(vm) {
    const times = (wake, leave) => check(vm, { '일어날 때': wake, '집에서 나갈 때': leave })
    set(vm, { 탑승일: '2026-05-10', 이륙: '03:10', 여유분: 120, 이동분: 50, 준비분: 35 })
    const original = times('2026-05-09 23:45', '2026-05-10 00:20')
    set(vm, { 이동분: 80 })
    const changed = times('2026-05-09 23:15', '2026-05-09 23:50')
    set(vm, { 탑승일: '2024-03-01', 이륙: '00:00', 여유분: 0, 이동분: 0, 준비분: 1 })
    const leap = times('2024-02-29 23:59', '2024-03-01 00:00')
    set(vm, { 이륙: '' })
    times('입력 확인', '입력 확인')
    return { original, changed, leap }
  },
}

const seconds = (t) => ['+', ['*', 60, t], '$종료초']
const twoDigits = (t) => ['slice', ['+', '0', ['%', t, 60]], -2]
const C01 = {
  graph: {
    title: '낭독회 순서',
    nodes: [
      ['time', '종료', '20:00'],
      ['num', '종료초', 0],
      ['num', '정리초', 0],
      ['text', '작품', ''],
      ['num', '분', 0],
      ['num', '초', 0],
      ['state', '순서', array()],
      ['state', '선택', -1],
      ['let', '길이', ['+', ['*', 60, '$분'], '$초']],
      [
        'let',
        '유효',
        both(
          ['!=', ['trim', '$작품'], ''],
          integer('$분'),
          integer('$초'),
          ['<', '$초', 60],
          ['>', '$길이', 0]
        ),
      ],
      ['let', '항목', array('$작품', '$길이')],
      [
        'button',
        '추가',
        '$유효',
        [
          ['순서', ['append', '$순서', '$항목']],
          ['선택', -1],
        ],
      ],
      [
        'list',
        '수정할 작품',
        ['map', '$순서', at(0)],
        [
          ['선택', '$i'],
          ['작품', '$it'],
          ['분', ['floor', ['/', at(1, at('$i', '$순서')), 60]]],
          ['초', ['%', at(1, at('$i', '$순서')), 60]],
        ],
      ],
      [
        'button',
        '수정',
        both(['>=', '$선택', 0], '$유효'),
        [
          ['순서', ['set', '$순서', '$선택', '$항목']],
          ['선택', -1],
        ],
      ],
      [
        'let',
        '계산가능',
        both(['!=', '$종료', ''], integer('$종료초'), ['<', '$종료초', 60], integer('$정리초')),
      ],
      ['let', '마감', seconds(minute('$종료'))],
      ['let', '간격', ['map', '$순서', ['+', at(1), '$정리초']]],
      [
        'let',
        '시작',
        ['map', '$순서', ['-', ['+', '$마감', '$정리초'], ['sum', ['slice', '$간격', '$i']]]],
      ],
      [
        'let',
        '시각',
        [
          'map',
          '$시작',
          [
            '+',
            ['+', ['clockText', ['floor', ['/', '$it', 60]]], ':'],
            twoDigits(['+', ['%', '$it', 60], 60]),
          ],
        ],
      ],
      ['alert', ['!', '$계산가능'], '종료 시각과 정리 시간을 확인하세요'],
      [
        'table',
        '낭독 시간표',
        ['작품', '시작 시각'],
        ['if', '$계산가능', ['map', '$순서', array(at(0), at('$i', '$시각'))], array()],
      ],
    ],
  },
  source: `app 낭독회 순서
time 종료 = "20:00"
num 종료초 = 0
num 정리초 = 0
text 작품 = ""
num 분 = 0
num 초 = 0
state 순서 = []
state 선택 = -1
let 길이 = 분*60+초
let 유효 = trim(작품)!="" && 분>=0 && floor(분)==분 && 초>=0 && 초<60 && floor(초)==초 && 길이>0
button 추가 if 유효 => 순서 = append(순서,[작품,길이]); 선택 = -1
list 수정할 작품 = map(순서,it[0]) => 선택=i; 작품=it; 분=floor(순서[i][1]/60); 초=순서[i][1]%60
button 수정 if 유효 && 선택>=0 => 순서=set(순서,선택,[작품,길이]); 선택=-1
let 계산가능 = 종료!="" && 종료초>=0 && 종료초<60 && 종료초==floor(종료초) && 정리초>=0 && 정리초==floor(정리초)
let 마감 = minuteNumber(종료)*60+종료초
let 소요 = map(순서,it[1])
let 시작 = map(순서,마감-sum(slice(소요,i))-(len(순서)-i-1)*정리초)
let 시각 = map(시작,clockText(floor(it/60))+":"+slice("0"+((it%60+60)%60),-2))
alert !계산가능 => "종료 시각과 정리 시간을 확인하세요"
table 낭독 시간표 = ["작품","시작 시각"], 계산가능 ? map(순서,[it[0],시각[i]]) : []`,
  run(vm) {
    set(vm, { 종료: '19:00', 종료초: 0, 정리초: 30 })
    for (const [작품, 분, 초] of [
      ['봄', 4, 20],
      ['여름', 2, 50],
      ['가을', 5, 10],
    ]) {
      set(vm, { 작품, 분, 초 })
      assert.ok(vm.press('추가'))
      if (작품 === '봄') check(vm, { '낭독 시간표': [['봄', '18:55:40']] })
    }
    const schedule = (a, b, c) =>
      check(vm, {
        '낭독 시간표': [
          ['봄', a],
          ['여름', b],
          ['가을', c],
        ],
      })
    const original = schedule('18:46:40', '18:51:30', '18:54:50')
    assert.ok(vm.press('수정할 작품', 1))
    assert.equal(vm.read('작품'), '여름')
    set(vm, { 분: 3, 초: 30 })
    assert.ok(vm.press('수정'))
    const changed = schedule('18:46:00', '18:50:50', '18:54:50')
    set(vm, { 종료: '00:00', 종료초: 5, 정리초: 0 })
    const midnight = schedule('23:47:05', '23:51:25', '23:54:55')
    return { original, changed, midnight }
  },
}

const C05 = {
  graph: {
    title: '냉동 만두 꺼내기',
    nodes: [
      ['text', '봉지', ''],
      ['date', '기한', '2026-01-01'],
      ['num', '수량', 1],
      ['state', '재고', array()],
      [
        'button',
        '추가',
        both(['!=', ['trim', '$봉지'], ''], ['!=', '$기한', ''], integer('$수량')),
        [['재고', ['append', '$재고', array('$봉지', ['dayNumber', '$기한'], '$수량')]]],
      ],
      [
        'list',
        '재고 · 누르면 삭제',
        ['map', '$재고', ['join', array(at(0), ['dateText', at(1)], ['+', at(2), '개']), ' · ']],
        [['재고', ['remove', '$재고', '$i']]],
      ],
      ['date', '먹을날', '2026-01-01'],
      ['num', '필요량', 1],
      ['let', '유효', both(['!=', '$먹을날', ''], integer('$필요량'))],
      [
        'let',
        '대상',
        [
          'orderBy',
          ['filter', '$재고', both('$유효', ['>=', at(1), ['dayNumber', '$먹을날']])],
          1,
          false,
        ],
      ],
      ['let', '개수', ['map', '$대상', at(2)]],
      [
        'let',
        '배정',
        [
          'map',
          '$대상',
          array(at(0), ['clamp', ['-', '$필요량', ['sum', ['slice', '$개수', 0, '$i']]], 0, at(2)]),
        ],
      ],
      ['table', '꺼낼 만두', ['봉지', '사용량'], ['filter', '$배정', ['>', at(1), 0]]],
      [
        'show',
        '부족분',
        ['if', '$유효', ['max', 0, ['-', '$필요량', ['sum', '$개수']]], '입력 확인'],
      ],
    ],
  },
  source: `app 냉동 만두 꺼내기
text 봉지 = ""
date 기한 = "2026-01-01"
num 수량 = 1
state 재고 = []
button 추가 if trim(봉지)!="" && 기한!="" && 수량>=0 && 수량==floor(수량) => 재고=append(재고,[봉지,기한,수량])
list 재고 · 누르면 삭제 = map(재고,it[0]+" · "+it[1]+" · "+it[2]+"개") => 재고=remove(재고,i)
date 먹을날 = "2026-01-01"
num 필요량 = 1
let 유효 = 먹을날!="" && 필요량>=0 && 필요량==floor(필요량)
let 대상 = filter(재고,유효 && dayNumber(it[1])>=dayNumber(먹을날))
let 순서 = orderBy(map(대상,[it[0],dayNumber(it[1]),it[2]]),1,false)
let 개수 = map(순서,it[2])
let 배정 = map(순서,[it[0],min(it[2],max(0,필요량-sum(slice(개수,0,i))))])
table 꺼낼 만두 = ["봉지","사용량"],filter(배정,it[1]>0)
show 부족분 = 유효 ? 필요량-sum(map(배정,it[1])) : "입력 확인"`,
  run(vm) {
    for (const [봉지, 기한, 수량] of [
      ['A', '2026-06-12', 3],
      ['B', '2026-06-09', 5],
      ['C', '2026-06-10', 4],
    ]) {
      set(vm, { 봉지, 기한, 수량 })
      assert.ok(vm.press('추가'))
    }
    set(vm, { 먹을날: '2026-06-10', 필요량: 6 })
    const original = check(vm, {
      '꺼낼 만두': [
        ['C', 4],
        ['A', 2],
      ],
      부족분: 0,
    })
    set(vm, { 필요량: 10 })
    const changed = check(vm, {
      '꺼낼 만두': [
        ['C', 4],
        ['A', 3],
      ],
      부족분: 3,
    })
    set(vm, { 먹을날: '2026-06-13' })
    const expired = check(vm, { '꺼낼 만두': [], 부족분: 10 })
    set(vm, { 먹을날: '2026-06-09', 필요량: 0 })
    check(vm, { '꺼낼 만두': [], 부족분: 0 })
    return { original, changed, expired }
  },
}

// reduce([candidate], candidate, ...) binds the outer value to acc during a nested count.
// The available ranges for each person are merged before counting people at a candidate.
const last = at(-1, '$acc')
const merge = [
  'reduce',
  '$it',
  array(),
  [
    'if',
    ['||', ['==', ['len', '$acc'], 0], ['>', at(1), at(2, last)]],
    ['append', '$acc', '$it'],
    [
      'set',
      '$acc',
      ['-', ['len', '$acc'], 1],
      array(at(0), at(1, last), ['max', at(2, last), at(2)]),
    ],
  ],
]
const covers = both(['<=', at(1), '$acc'], ['>=', at(2), ['+', '$acc', '$연습분']])
const C06 = {
  graph: {
    title: '합주 시간 찾기',
    nodes: [
      ['text', '멤버', ''],
      ['time', '시작', '10:00'],
      ['time', '끝', '12:00'],
      ['state', '등록', array()],
      [
        'button',
        '추가',
        both(
          ['!=', ['trim', '$멤버'], ''],
          ['!=', '$시작', ''],
          ['!=', '$끝', ''],
          ['<', minute('$시작'), minute('$끝')]
        ),
        [['등록', ['append', '$등록', array(['trim', '$멤버'], minute('$시작'), minute('$끝'))]]],
      ],
      [
        'list',
        '가능 시간 · 누르면 삭제',
        ['map', '$등록', ['join', array(at(0), ['clockText', at(1)], ['clockText', at(2)]), ' ']],
        [['등록', ['remove', '$등록', '$i']]],
      ],
      ['num', '연습분', 30],
      ['let', '개인별', ['groupBy', ['orderBy', '$등록', 1, false], 1]],
      ['let', '병합', ['map', '$개인별', merge]],
      ['let', '전체', ['reduce', '$병합', array(), ['concat', '$acc', '$it']]],
      ['let', '후보', ['sort', ['unique', ['map', '$전체', at(1)]]]],
      [
        'let',
        '가능',
        [
          'filter',
          '$후보',
          ['reduce', array('$it'), '$it', ['==', ['count', '$전체', covers], ['len', '$개인별']]],
        ],
      ],
      ['let', '최초', at(0, '$가능')],
      [
        'show',
        '합주',
        [
          'if',
          both(integer('$연습분', 1), ['>', ['len', '$가능'], 0]),
          ['join', array(['clockText', '$최초'], ['clockText', ['+', '$최초', '$연습분']]), '~'],
          '불가능',
        ],
      ],
    ],
  },
  source: `app 합주 시간 찾기
text 멤버 = ""
time 시작 = "10:00"
time 끝 = "12:00"
state 등록 = []
button 추가 if trim(멤버)!="" && 시작!="" && 끝!="" && minuteNumber(시작)<minuteNumber(끝) => 등록=append(등록,[trim(멤버),minuteNumber(시작),minuteNumber(끝)])
list 가능 시간 · 누르면 삭제 = map(등록,it[0]+" "+clockText(it[1])+" "+clockText(it[2])) => 등록=remove(등록,i)
num 연습분 = 30
let 개인별 = groupBy(등록,1)
let 병합 = map(개인별,reduce(orderBy(it,1,false),[],len(acc)==0 || acc[-1][1]<it[1] ? append(acc,[it[1],it[2]]) : set(acc,len(acc)-1,[acc[-1][0],max(acc[-1][1],it[2])])))
let 전체 = reduce(병합,[],concat(acc,it))
let 후보 = unique(sort(map(전체,it[0])))
let 위치 = find(후보,reduce([it],it,count(전체,it[0]<=acc && acc+연습분<=it[1])==len(개인별)))
let 최초 = 후보[위치]
show 합주 = 위치>=0 && 연습분>=1 && floor(연습분)==연습분 ? clockText(최초)+"~"+clockText(최초+연습분) : "불가능"`,
  run(vm) {
    function add(멤버, 시작, 끝) {
      set(vm, { 멤버, 시작, 끝 })
      assert.ok(vm.press('추가'))
    }
    add('나래', '17:00', '19:00')
    add('나래', '20:00', '22:00')
    add('준', '17:30', '19:20')
    add('준', '20:30', '22:00')
    add('수아', '17:00', '18:30')
    add('수아', '20:00', '22:30')
    function test(연습분, 합주) {
      set(vm, { 연습분 })
      return check(vm, { 합주 })
    }
    const original = test(120, '불가능')
    const evening = test(90, '20:30~22:00')
    const earliest = test(60, '17:30~18:30')
    add('수아', '18:30', '19:10')
    const adjacent = test(90, '17:30~19:00')
    add('준', '17:40', '18:00')
    test(91, '불가능')
    return { original, evening, earliest, adjacent }
  },
}

const close = (n) => ['<=', ['abs', ['-', at(n), at(n, '$acc')]], at(2)]
const validCell = both(
  integer('$행', 1),
  integer('$열', 1),
  ['<=', '$행', '$행수'],
  ['<=', '$열', '$열수']
)
const cell = (radius) => array('$행', '$열', radius)
const matching = both(['==', at(0), '$행'], ['==', at(1), '$열'])
const C07 = {
  graph: {
    title: '텃밭에 심을 자리',
    nodes: [
      ['num', '행수', 4],
      ['num', '열수', 4],
      ['num', '행', 1],
      ['num', '열', 1],
      ['state', '배치', array()],
      ['state', '선택', -1],
      [
        'let',
        '범위',
        both(integer('$행수', 1), integer('$열수', 1), ['<=', ['*', '$행수', '$열수'], 256]),
      ],
      ['let', '빈칸', both('$범위', validCell, ['==', ['count', '$배치', matching], 0])],
      ['button', '모종 놓기', '$빈칸', [['배치', ['append', '$배치', cell(1)]]]],
      ['button', '돌 놓기', '$빈칸', [['배치', ['append', '$배치', cell(0)]]]],
      [
        'list',
        '옮기거나 치울 대상',
        ['map', '$배치', ['join', array(['if', at(2), '모종', '돌'], at(0), at(1)), ' ']],
        [['선택', '$i']],
      ],
      [
        'button',
        '옮기기',
        both(['>=', '$선택', 0], '$빈칸'),
        [
          ['배치', ['set', '$배치', '$선택', cell(at(2, at('$선택', '$배치')))]],
          ['선택', -1],
        ],
      ],
      [
        'button',
        '치우기',
        ['>=', '$선택', 0],
        [
          ['배치', ['remove', '$배치', '$선택']],
          ['선택', -1],
        ],
      ],
      ['let', '안쪽', ['filter', '$배치', both(['<=', at(0), '$행수'], ['<=', at(1), '$열수'])]],
      [
        'let',
        '전체',
        [
          'if',
          '$범위',
          [
            'map',
            ['range', ['*', '$행수', '$열수']],
            array(['+', 1, ['floor', ['/', '$it', '$열수']]], ['+', 1, ['%', '$it', '$열수']]),
          ],
          array(),
        ],
      ],
      [
        'let',
        '가능',
        [
          'filter',
          '$전체',
          ['reduce', array('$it'), '$it', ['!', ['count', '$안쪽', both(close(0), close(1))]]],
        ],
      ],
      ['alert', ['!', '$범위'], '전체 256칸 이내의 양의 정수를 입력하세요'],
      ['table', '심을 자리', ['행', '열'], '$가능'],
      ['show', '칸 수', ['len', '$가능']],
    ],
  },
  source: `app 텃밭에 심을 자리
num 행수 = 4
num 열수 = 4
num 행 = 1
num 열 = 1
state 배치 = []
state 선택 = -1
let 범위 = 행수>=1 && 행수==floor(행수) && 열수>=1 && 열수==floor(열수) && 행수*열수<=256
let 빈칸 = 범위 && 행>=1 && 열>=1 && 행==floor(행) && 열==floor(열) && 행<=행수 && 열<=열수 && !count(배치,it[0]==행 && it[1]==열)
button 모종 놓기 if 빈칸 => 배치=append(배치,[행,열,1])
button 돌 놓기 if 빈칸 => 배치=append(배치,[행,열,0])
list 옮기거나 치울 대상 = map(배치,(it[2]?"모종 ":"돌 ")+it[0]+" "+it[1]) => 선택=i
button 옮기기 if 선택>=0 && 빈칸 => 배치=set(배치,선택,[행,열,배치[선택][2]]); 선택=-1
button 치우기 if 선택>=0 => 배치=remove(배치,선택); 선택=-1
let 안쪽 = filter(배치,it[0]<=행수 && it[1]<=열수)
let 전체 = 범위 ? map(range(행수*열수),[floor(it/열수)+1,it%열수+1]) : []
let 가능 = reduce(안쪽,전체,reduce([acc],it,filter(it,max(abs(it[0]-acc[0]),abs(it[1]-acc[1]))>acc[2])))
alert !범위 => "전체 256칸 이내의 양의 정수를 입력하세요"
table 심을 자리 = ["행","열"],가능
show 칸 수 = len(가능)`,
  run(vm) {
    const cells = (expected) => check(vm, { '심을 자리': expected, '칸 수': expected.length })
    set(vm, { 행수: 3, 열수: 4, 행: 2, 열: 2 })
    assert.ok(vm.press('모종 놓기'))
    set(vm, { 행: 1, 열: 4 })
    assert.ok(vm.press('돌 놓기'))
    const original = cells([
      [2, 4],
      [3, 4],
    ])
    assert.ok(vm.press('옮기거나 치울 대상', 0))
    assert.equal(vm.press('옮기기'), false)
    set(vm, { 행: 3, 열: 4 })
    assert.ok(vm.press('옮기기'))
    const moved = cells([
      [1, 1],
      [1, 2],
      [1, 3],
      [2, 1],
      [2, 2],
      [3, 1],
      [3, 2],
    ])
    assert.ok(vm.press('옮기거나 치울 대상', 1))
    assert.ok(vm.press('치우기'))
    const removed = cells([
      [1, 1],
      [1, 2],
      [1, 3],
      [1, 4],
      [2, 1],
      [2, 2],
      [3, 1],
      [3, 2],
    ])
    set(vm, { 행수: 1, 열수: 1, 행: 1, 열: 1 })
    cells([[1, 1]])
    assert.ok(vm.press('돌 놓기'))
    cells([])
    return { original, moved, removed }
  },
}
export const cases = { K07, C01, C05, C06, C07 }

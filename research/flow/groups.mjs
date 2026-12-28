import assert from 'node:assert/strict'

// Only the hand-authored graphs use these constructors. The VM controls below
// are written separately, and both paths must pass the same public UI actions.
const row = (...cells) => ['array', ...cells]
const at = (list, index) => ['at', list, index]
const cell = (n) => at('$it', n)
const column = (list, n) => ['map', list, cell(n)]
const nonempty = (ref) => ['!=', ['trim', ref], '']
const all = (...tests) => tests.reduce((a, b) => ['&&', a, b])
const whole = (n) => ['==', ['floor', n], n]
const save = (list, index, value) => [
  'if',
  ['<', index, 0],
  ['append', list, value],
  ['set', list, index, value],
]
const leaders = (list, best) => column(['filter', list, ['==', cell(1), best]], 0)
const click = (vm, label, values = {}) => {
  for (const [field, value] of Object.entries(values)) assert.ok(vm.set(field, value))
  assert.ok(vm.press(label), label)
}
function undoAndReplay(vm, button, label, previous, index = 0) {
  const updated = vm.view
  assert.ok(vm.undo())
  check(vm, label, previous)
  assert.ok(vm.press(button, index))
  assert.deepEqual(vm.view, updated)
}
function check(vm, label, expected) {
  const actual = vm.view.find((v) => v.label === label)?.value
  assert.deepEqual(actual, expected, label)
  return actual
}

const K01 = {
  graph: {
    title: '세탁 묶음',
    nodes: [
      ['text', '옷', ''],
      ['text', '색', ''],
      ['text', '코스', ''],
      ['num', '최고온도', 30],
      ['state', '옷장', row()],
      ['state', '선택', -1],
      [
        'button',
        '저장',
        all(nonempty('$옷'), nonempty('$색'), nonempty('$코스'), ['>', '$최고온도', 0]),
        [
          ['옷장', save('$옷장', '$선택', row('$색', '$코스', '$옷', '$최고온도'))],
          ['선택', -1],
          ['옷', ''],
        ],
      ],
      [
        'list',
        '눌러서 수정',
        ['map', '$옷장', ['join', '$it', ' · ']],
        [
          ['선택', '$i'],
          ...['색', '코스', '옷', '최고온도'].map((key, n) => [key, at(at('$옷장', '$i'), n)]),
        ],
      ],
      ['let', '묶음', ['groupBy', '$옷장', 2]],
      [
        'table',
        '함께 세탁',
        ['색', '코스', '옷', '최고 온도(°C)'],
        [
          'map',
          '$묶음',
          row(
            at(cell(0), 0),
            at(cell(0), 1),
            ['join', column('$it', 2)],
            ['min', column('$it', 3)]
          ),
        ],
      ],
    ],
  },
  source: `app 세탁 묶음
text 옷 = ""
text 색 = ""
text 코스 = ""
num 최고온도 = 30
state 옷장 = []
state 선택 = -1
let 새옷 = [색,코스,옷,최고온도]
button 저장 if trim(옷)!="" && trim(색)!="" && trim(코스)!="" && 최고온도>0 => 옷장 = 선택<0 ? append(옷장,새옷) : set(옷장,선택,새옷); 선택=-1; 옷=""
list 눌러서 수정 = map(옷장,join(it," · ")) => 선택=i; 색=옷장[i][0]; 코스=옷장[i][1]; 옷=옷장[i][2]; 최고온도=옷장[i][3]
table 함께 세탁 = ["색","코스","옷","최고 온도(°C)"],map(groupBy(옷장,2),[it[0][0],it[0][1],join(map(it,it[2])),min(map(it,it[3]))])`,
  run(vm) {
    check(vm, '함께 세탁', [])
    const put = (옷, 색, 코스, 최고온도) => click(vm, '저장', { 옷, 색, 코스, 최고온도 })
    put('흰 셔츠', '흰옷', '표준', 40)
    put('수건', '흰옷', '표준', 60)
    put('청바지', '색깔 옷', '표준', 30)
    put('흰 니트', '흰옷', '울', 30)
    const jeans = ['색깔 옷', '표준', '청바지', 30]
    const before = check(vm, '함께 세탁', [
      ['흰옷', '표준', '흰 셔츠, 수건', 40],
      jeans,
      ['흰옷', '울', '흰 니트', 30],
    ])
    assert.ok(vm.press('눌러서 수정', 0))
    click(vm, '저장', { 코스: '울' })
    const after = check(vm, '함께 세탁', [
      ['흰옷', '울', '흰 셔츠, 흰 니트', 30],
      ['흰옷', '표준', '수건', 60],
      jeans,
    ])
    undoAndReplay(vm, '저장', '함께 세탁', before)
    put('가', 'a/b', 'c', 20)
    put('나', 'a', 'b/c', 50)
    check(vm, '함께 세탁', [...after, ['a/b', 'c', '가', 20], ['a', 'b/c', '나', 50]])
    return { before, after }
  },
}

const K06 = {
  graph: {
    title: '카드 게임 점수',
    nodes: [
      ['text', '이름', ''],
      ['state', '참가자', row()],
      [
        'button',
        '참가',
        all(nonempty('$이름'), ['!', ['includes', '$참가자', '$이름']]),
        [['참가자', ['append', '$참가자', '$이름']]],
      ],
      ['num', '판', 1],
      ['num', '점수', 0],
      ['state', '기록', row()],
      ['let', '위치', ['find', '$기록', all(['==', cell(0), '$판'], ['==', cell(1), '$이름'])]],
      [
        'button',
        '점수 저장',
        all(['includes', '$참가자', '$이름'], ['>', '$판', 0], whole('$판')),
        [['기록', save('$기록', '$위치', row('$판', '$이름', '$점수'))]],
      ],
      ['table', '판별 내역', ['판', '이름', '점수'], '$기록'],
      [
        'let',
        '합계',
        [
          'sumBy',
          ['+', ['repeat', 0, ['len', '$참가자']], column('$기록', 2)],
          ['+', '$참가자', column('$기록', 1)],
        ],
      ],
      ['table', '누계', ['이름', '점수'], '$합계'],
      ['show', '선두', ['join', leaders('$합계', ['max', column('$합계', 1)])]],
    ],
  },
  source: `app 카드 게임 점수
text 이름 = ""
state 참가자 = []
button 참가 if trim(이름)!="" && !includes(참가자,이름) => 참가자=append(참가자,이름)
num 판 = 1
num 점수 = 0
state 기록 = []
let 행 = find(기록,it[1]==이름 && it[0]==판)
let 결과 = [판,이름,점수]
button 점수 저장 if includes(참가자,이름) && 판>0 && floor(판)==판 => 기록=행<0 ? append(기록,결과) : set(기록,행,결과)
table 판별 내역 = ["판","이름","점수"],기록
let 합계 = sumBy(repeat(0,len(참가자))+map(기록,it[2]),참가자+map(기록,it[1]))
table 누계 = ["이름","점수"],합계
let 최고 = len(합계) ? max(map(합계,it[1])) : 0
show 선두 = join(map(filter(합계,it[1]==최고),it[0]))`,
  run(vm) {
    check(vm, '선두', '')
    const names = ['수아', '준', '현']
    for (const 이름 of names) click(vm, '참가', { 이름 })
    assert.equal(vm.press('참가'), false)
    const score = (판, 이름, 점수) => click(vm, '점수 저장', { 판, 이름, 점수 })
    const rounds = [
      [8, 5, 4],
      [3, 6, 5],
    ].flatMap((r, i) => r.map((v, j) => [i + 1, names[j], v]))
    for (const r of rounds) score(...r)
    check(vm, '판별 내역', rounds)
    const before = [
      check(vm, '누계', [
        ['수아', 11],
        ['준', 11],
        ['현', 9],
      ]),
      check(vm, '선두', '수아, 준'),
    ]
    score(1, '현', 7)
    rounds[2][2] = 7
    check(vm, '판별 내역', rounds)
    const after = [
      check(vm, '누계', [
        ['수아', 11],
        ['준', 11],
        ['현', 12],
      ]),
      check(vm, '선두', '현'),
    ]
    undoAndReplay(vm, '점수 저장', '누계', before[0])
    score(1, '현', 6)
    check(vm, '선두', '수아, 준, 현')
    return { before, after }
  },
}

const K08 = {
  graph: {
    title: '함께 볼 영화',
    nodes: [
      ['text', '이름', ''],
      ['text', '영화', ''],
      ['state', '참석자', row()],
      ['state', '선택', row()],
      [
        'button',
        '참석',
        all(nonempty('$이름'), ['!', ['includes', '$참석자', '$이름']]),
        [['참석자', ['append', '$참석자', '$이름']]],
      ],
      ['list', '눌러서 불참', '$참석자', [['참석자', ['remove', '$참석자', '$i']]]],
      ['let', '기존', ['find', '$선택', all(['==', cell(0), '$이름'], ['==', cell(1), '$영화'])]],
      [
        'button',
        '영화 추가',
        all(nonempty('$이름'), nonempty('$영화'), ['<', '$기존', 0]),
        [['선택', ['append', '$선택', row('$이름', '$영화')]]],
      ],
      ['table', '선택 내역', ['이름', '영화'], '$선택'],
      ['let', '유효표', ['filter', '$선택', ['includes', '$참석자', cell(0)]]],
      ['let', '득표', ['sumBy', ['repeat', 1, ['len', '$유효표']], column('$유효표', 1)]],
      ['let', '최다', ['if', ['len', '$득표'], ['max', column('$득표', 1)], 0]],
      [
        'show',
        '전원 공통',
        ['if', all(['>', '$최다', 0], ['==', '$최다', ['len', '$참석자']]), '있음', '없음'],
      ],
      ['table', '추천', ['제목', '득표'], ['filter', '$득표', ['==', cell(1), '$최다']]],
    ],
  },
  source: `app 함께 볼 영화
text 이름 = ""
text 영화 = ""
state 참석자 = []
state 선택 = []
button 참석 if trim(이름)!="" && !includes(참석자,이름) => 참석자=append(참석자,이름)
list 눌러서 불참 = 참석자 => 참석자=remove(참석자,i)
button 영화 추가 if trim(이름)!="" && trim(영화)!="" && !count(선택,it[0]==이름 && it[1]==영화) => 선택=append(선택,[이름,영화])
table 선택 내역 = ["이름","영화"],선택
let 표 = map(filter(선택,includes(참석자,it[0])),it[1])
let 집계 = sumBy(repeat(1,len(표)),표)
let 최고 = len(표)>0 ? max(map(집계,it[1])) : 0
show 전원 공통 = 최고>0 && 최고==len(참석자) ? "있음" : "없음"
table 추천 = ["제목","득표"],filter(집계,it[1]==최고)`,
  run(vm) {
    check(vm, '추천', [])
    check(vm, '전원 공통', '없음')
    for (const [이름, ...movies] of [
      ['예나', '별', '바다'],
      ['윤호', '바다', '숲'],
      ['현지', '별', '숲'],
    ]) {
      click(vm, '참석', { 이름 })
      for (const 영화 of movies) click(vm, '영화 추가', { 영화 })
      assert.equal(vm.press('영화 추가'), false)
    }
    check(vm, '전원 공통', '없음')
    const before = check(vm, '추천', [
      ['별', 2],
      ['바다', 2],
      ['숲', 2],
    ])
    assert.ok(vm.press('눌러서 불참', 2))
    check(vm, '전원 공통', '있음')
    const after = check(vm, '추천', [['바다', 2]])
    undoAndReplay(vm, '눌러서 불참', '추천', before, 2)
    click(vm, '영화 추가', { 이름: '윤호', 영화: '별' })
    check(vm, '추천', [
      ['별', 2],
      ['바다', 2],
    ])
    assert.ok(vm.press('눌러서 불참', 1))
    assert.ok(vm.press('눌러서 불참', 0))
    check(vm, '추천', [])
    return { before, after }
  },
}
const C03 = {
  graph: {
    title: '빵 공동 주문',
    nodes: [
      ['text', '빵', ''],
      ['num', '단가', 0],
      ['state', '가격', row()],
      ['let', '품번', ['index', column('$가격', 0), '$빵']],
      [
        'button',
        '가격 저장',
        all(nonempty('$빵'), ['>', '$단가', 0], whole('$단가')),
        [['가격', save('$가격', '$품번', row('$빵', '$단가'))]],
      ],
      ['table', '가격표', ['종류', '단가'], '$가격'],
      ['text', '이름', ''],
      ['num', '개수', 0],
      ['state', '주문', row()],
      ['let', '위치', ['find', '$주문', all(['==', cell(0), '$이름'], ['==', cell(1), '$빵'])]],
      [
        'button',
        '수량 저장',
        all(nonempty('$이름'), ['>=', '$품번', 0], ['>=', '$개수', 0], whole('$개수')),
        [['주문', save('$주문', '$위치', row('$이름', '$빵', '$개수'))]],
      ],
      ['table', '주문 내역', ['이름', '빵', '개수'], '$주문'],
      ['let', '종류', column('$가격', 0)],
      [
        'let',
        '금액',
        ['map', '$주문', ['*', cell(2), at(at('$가격', ['index', '$종류', cell(1)]), 1)]],
      ],
      ['let', '개인별', ['sumBy', '$금액', column('$주문', 0)]],
      ['let', '인원', ['count', '$개인별', ['>', cell(1), 0]]],
      ['let', '합계', ['sum', '$금액']],
      ['let', '배송비', ['if', all(['>', '$인원', 0], ['<', '$합계', 20000]), 3000, 0]],
      ['show', '빵값 합계', '$합계'],
      ['show', '배송비 합계', '$배송비'],
      [
        'table',
        '받을 금액',
        ['이름', '빵값', '총액'],
        [
          'map',
          '$개인별',
          row(cell(0), cell(1), ['if', cell(1), ['+', cell(1), ['/', '$배송비', '$인원']], 0]),
        ],
      ],
    ],
  },
  source: `app 빵 공동 주문
text 빵 = ""
num 단가 = 0
state 가격 = []
let 번호 = find(가격,it[0]==빵)
button 가격 저장 if trim(빵)!="" && 단가>0 && 단가==floor(단가) => 가격=번호<0 ? append(가격,[빵,단가]) : set(가격,번호,[빵,단가])
table 가격표 = ["종류","단가"],가격
text 이름 = ""
num 개수 = 0
state 주문 = []
let 행 = find(주문,it[0]==이름 && it[1]==빵)
button 수량 저장 if trim(이름)!="" && 번호>=0 && 개수>=0 && floor(개수)==개수 => 주문=행<0 ? append(주문,[이름,빵,개수]) : set(주문,행,[이름,빵,개수])
table 주문 내역 = ["이름","빵","개수"],주문
let 종류 = map(가격,it[0])
let 단가표 = map(가격,it[1])
let 내역 = sumBy(map(주문,it[2]*단가표[index(종류,it[1])]),map(주문,it[0]))
let 총액 = sum(map(내역,it[1]))
let 인원 = count(내역,it[1]>0)
let 운임 = 총액>0 && 총액<20000 ? 3000 : 0
show 빵값 합계 = 총액
show 배송비 합계 = 운임
table 받을 금액 = ["이름","빵값","총액"],map(내역,[it[0],it[1],it[1]>0 ? it[1]+운임/인원 : 0])`,
  run(vm) {
    click(vm, '가격 저장', { 빵: '소금빵', 단가: 3200 })
    click(vm, '가격 저장', { 빵: '모닝빵', 단가: 1800 })
    const order = (이름, 빵, 개수) => click(vm, '수량 저장', { 이름, 빵, 개수 })
    const invoice = (total, fee, amounts) => [
      check(vm, '빵값 합계', total),
      check(vm, '배송비 합계', fee),
      check(vm, '받을 금액', amounts),
    ]
    order('민지', '소금빵', 0)
    invoice(0, 0, [['민지', 0, 0]])
    for (const [name, a, b] of [
      ['민지', 2, 1],
      ['영호', 1, 3],
      ['다은', 0, 0],
    ]) {
      order(name, '소금빵', a)
      order(name, '모닝빵', b)
    }
    const before = invoice(16800, 3000, [
      ['민지', 8200, 9700],
      ['영호', 8600, 10100],
      ['다은', 0, 0],
    ])
    order('민지', '소금빵', 3)
    const after = invoice(20000, 0, [
      ['민지', 11400, 11400],
      ['영호', 8600, 8600],
      ['다은', 0, 0],
    ])
    undoAndReplay(vm, '수량 저장', '받을 금액', before[2])
    check(vm, '주문 내역', [
      ['민지', '소금빵', 3],
      ['민지', '모닝빵', 1],
      ['영호', '소금빵', 1],
      ['영호', '모닝빵', 3],
      ['다은', '소금빵', 0],
      ['다은', '모닝빵', 0],
    ])
    click(vm, '가격 저장', { 빵: '소금빵', 단가: 3199 })
    check(vm, '빵값 합계', 19996)
    check(vm, '배송비 합계', 3000)
    return { before, after }
  },
}

const K03 = {
  graph: {
    title: '캠핑 장비 대여',
    nodes: [
      ['text', '품목', ''],
      ['num', '보유량', 1],
      ['state', '장비', row()],
      ['let', '종류', column('$장비', 0)],
      [
        'button',
        '등록',
        all(
          nonempty('$품목'),
          ['!', ['includes', '$종류', '$품목']],
          ['>', '$보유량', 0],
          whole('$보유량')
        ),
        [['장비', ['append', '$장비', row('$품목', '$보유량')]]],
      ],
      ['table', '보유 장비', ['품목', '보유량'], '$장비'],
      ['text', '친구', ''],
      ['num', '수량', 1],
      ['state', '거래', row()],
      [
        'let',
        '집',
        [
          'sumBy',
          ['+', column('$장비', 1), ['map', '$거래', ['-', 0, cell(2)]]],
          ['+', '$종류', column('$거래', 1)],
        ],
      ],
      [
        'let',
        '개인별',
        [
          'map',
          ['groupBy', '$거래', 2],
          row(at(cell(0), 0), at(cell(0), 1), ['sum', column('$it', 2)]),
        ],
      ],
      [
        'let',
        '잔량',
        [
          'sum',
          column(['filter', '$개인별', all(['==', cell(0), '$친구'], ['==', cell(1), '$품목'])], 2),
        ],
      ],
      [
        'let',
        '유효',
        all(nonempty('$친구'), ['includes', '$종류', '$품목'], ['>', '$수량', 0], whole('$수량')),
      ],
      [
        'button',
        '빌려주기',
        all('$유효', ['<=', '$수량', at(at('$집', ['index', '$종류', '$품목']), 1)]),
        [['거래', ['append', '$거래', row('$친구', '$품목', '$수량')]]],
      ],
      [
        'button',
        '돌려받기',
        all('$유효', ['<=', '$수량', '$잔량']),
        [['거래', ['append', '$거래', row('$친구', '$품목', ['-', 0, '$수량'])]]],
      ],
      ['table', '거래 내역', ['친구', '품목', '대여(+) 반납(-)'], '$거래'],
      [
        'table',
        '돌려받을 장비',
        ['친구', '품목', '수량'],
        ['filter', '$개인별', ['>', cell(2), 0]],
      ],
      ['table', '집에 있는 장비', ['품목', '수량'], '$집'],
    ],
  },
  source: `app 캠핑 장비 대여
text 품목 = ""
num 보유량 = 1
state 장비 = []
let 종류 = map(장비,it[0])
button 등록 if trim(품목)!="" && !includes(종류,품목) && 보유량>0 && floor(보유량)==보유량 => 장비=append(장비,[품목,보유량])
table 보유 장비 = ["품목","보유량"],장비
text 친구 = ""
num 수량 = 1
state 거래 = []
let 집 = sumBy(map(장비,it[1])+map(거래,-it[2]),종류+map(거래,it[1]))
let 대여중 = sum(map(filter(거래,it[0]==친구 && it[1]==품목),it[2]))
let 유효 = trim(친구)!="" && includes(종류,품목) && 수량>0 && floor(수량)==수량
button 빌려주기 if 유효 && 수량<=집[index(종류,품목)][1] => 거래=append(거래,[친구,품목,수량])
button 돌려받기 if 유효 && 수량<=대여중 => 거래=append(거래,[친구,품목,-수량])
table 거래 내역 = ["친구","품목","대여(+) 반납(-)"],거래
let 미반납 = map(groupBy(거래,2),[it[0][0],it[0][1],sum(map(it,it[2]))])
table 돌려받을 장비 = ["친구","품목","수량"],filter(미반납,it[2]>0)
table 집에 있는 장비 = ["품목","수량"],집`,
  run(vm) {
    click(vm, '등록', { 품목: '의자', 보유량: 6 })
    click(vm, '등록', { 품목: '랜턴', 보유량: 3 })
    const move = (친구, 품목, 수량) =>
      click(vm, 수량 > 0 ? '빌려주기' : '돌려받기', { 친구, 품목, 수량: Math.abs(수량) })
    const balances = (chairs, lights, pending) => [
      check(vm, '집에 있는 장비', [
        ['의자', chairs],
        ['랜턴', lights],
      ]),
      check(vm, '돌려받을 장비', pending),
    ]
    move('지수', '의자', 3)
    move('지수', '랜턴', 1)
    move('민호', '의자', 2)
    assert.equal(vm.press('빌려주기'), false)
    const before = balances(1, 2, [
      ['지수', '의자', 3],
      ['지수', '랜턴', 1],
      ['민호', '의자', 2],
    ])
    move('지수', '의자', -1)
    move('지수', '랜턴', -1)
    assert.equal(vm.press('돌려받기'), false)
    const after = balances(2, 3, [
      ['지수', '의자', 2],
      ['민호', '의자', 2],
    ])
    undoAndReplay(vm, '돌려받기', '집에 있는 장비', [
      ['의자', 2],
      ['랜턴', 2],
    ])
    move('민호', '의자', -2)
    move('지수', '의자', -2)
    balances(6, 3, [])
    return { before, after }
  },
}

// For each bill, split whole won in entry order. The overlaps of the two
// cumulative amount sequences give the individual debtor-to-creditor transfers.
const base = ['floor', ['/', cell(2), ['len', cell(3)]]]
const extra = ['%', cell(2), ['len', cell(3)]]
const intervals = (list) => [
  'map',
  list,
  row(
    cell(0),
    ['sum', column(['slice', list, 0, '$i'], 1)],
    ['sum', column(['slice', list, 0, ['+', '$i', 1]], 1)]
  ),
]
const K04 = {
  graph: {
    title: '여행비 정산',
    nodes: [
      ['text', '항목', ''],
      ['text', '결제자', ''],
      ['num', '금액', 0],
      ['text', '사용자', ''],
      ['state', '명단', row()],
      [
        'button',
        '함께 쓴 사람 추가',
        all(nonempty('$사용자'), ['!', ['includes', '$명단', '$사용자']]),
        [
          ['명단', ['append', '$명단', '$사용자']],
          ['사용자', ''],
        ],
      ],
      ['list', '눌러서 제외', '$명단', [['명단', ['remove', '$명단', '$i']]]],
      ['state', '지출', row()],
      ['state', '선택', -1],
      [
        'button',
        '저장',
        all(nonempty('$결제자'), ['>', '$금액', 0], whole('$금액'), ['>', ['len', '$명단'], 0]),
        [
          ['지출', save('$지출', '$선택', row('$항목', '$결제자', '$금액', '$명단'))],
          ['선택', -1],
          ['명단', row()],
          ['항목', ''],
          ['금액', 0],
        ],
      ],
      ['let', '요약', ['map', '$지출', row(cell(0), cell(1), cell(2), ['join', cell(3)])]],
      ['table', '내역', ['항목', '결제자', '금액', '사용자'], '$요약'],
      [
        'list',
        '눌러서 수정',
        ['map', '$요약', ['join', '$it', ' · ']],
        [
          ['선택', '$i'],
          ...['항목', '결제자', '금액', '명단'].map((key, n) => [key, at(at('$지출', '$i'), n)]),
        ],
      ],
      ['let', '사람', ['reduce', '$지출', ['array'], ['+', '$acc', cell(3)]]],
      [
        'let',
        '부담',
        [
          'reduce',
          '$지출',
          row(),
          [
            '+',
            '$acc',
            [
              '+',
              ['repeat', ['-', 0, ['+', base, 1]], extra],
              ['repeat', ['-', 0, base], ['-', ['len', cell(3)], extra]],
            ],
          ],
        ],
      ],
      [
        'let',
        '잔액',
        ['sumBy', ['+', column('$지출', 2), '$부담'], ['+', column('$지출', 1), '$사람']],
      ],
      [
        'let',
        '보낼',
        ['map', ['filter', '$잔액', ['<', cell(1), 0]], row(cell(0), ['-', 0, cell(1)])],
      ],
      ['let', '받을', ['filter', '$잔액', ['>', cell(1), 0]]],
      ['let', '왼쪽', intervals('$보낼')],
      ['let', '오른쪽', intervals('$받을')],
      ['let', '수', ['len', '$받을']],
      [
        'let',
        '쌍',
        [
          'map',
          ['range', ['*', ['len', '$보낼'], '$수']],
          row(at('$왼쪽', ['floor', ['/', '$it', '$수']]), at('$오른쪽', ['%', '$it', '$수'])),
        ],
      ],
      [
        'let',
        '송금',
        [
          'map',
          '$쌍',
          row(at(cell(0), 0), at(cell(1), 0), [
            '-',
            ['min', at(cell(0), 2), at(cell(1), 2)],
            ['max', at(cell(0), 1), at(cell(1), 1)],
          ]),
        ],
      ],
      ['table', '정산', ['보낼 사람', '받을 사람', '금액'], ['filter', '$송금', ['>', cell(2), 0]]],
    ],
  },
  source: `app 여행비 정산
text 항목 = ""
text 결제자 = ""
num 금액 = 0
text 사용자 = ""
state 명단 = []
button 함께 쓴 사람 추가 if trim(사용자)!="" && !includes(명단,사용자) => 명단=append(명단,사용자); 사용자=""
list 눌러서 제외 = 명단 => 명단=remove(명단,i)
state 지출 = []
state 선택 = -1
let 추가 = [항목,결제자,금액,명단]
button 저장 if trim(결제자)!="" && 금액>0 && floor(금액)==금액 && len(명단)>0 => 지출=선택<0 ? append(지출,추가) : set(지출,선택,추가); 선택=-1; 명단=[]; 항목=""; 금액=0
let 요약 = map(지출,[it[0],it[1],it[2],join(it[3])])
table 내역 = ["항목","결제자","금액","사용자"],요약
list 눌러서 수정 = map(요약,join(it," · ")) => 선택=i; 항목=지출[i][0]; 결제자=지출[i][1]; 금액=지출[i][2]; 명단=지출[i][3]
let 분할 = map(지출,[floor(it[2]/len(it[3])),it[2]%len(it[3]),len(it[3])])
let 비용 = reduce(분할,[],acc+repeat(-it[0]-1,it[1])+repeat(-it[0],it[2]-it[1]))
let 잔액 = sumBy(map(지출,it[2])+비용,map(지출,it[1])+reduce(지출,[],acc+it[3]))
let 빚 = filter(잔액,it[1]<0)
let 받을 = filter(잔액,it[1]>0)
let 출금 = map(빚,-it[1])
let 입금 = map(받을,it[1])
let 왼쪽 = map(빚,[it[0],sum(slice(출금,0,i)),sum(slice(출금,0,i+1))])
let 오른쪽 = map(받을,[it[0],sum(slice(입금,0,i)),sum(slice(입금,0,i+1))])
let 쌍 = map(range(len(빚)*len(받을)),[왼쪽[floor(it/len(받을))],오른쪽[it%len(받을)]])
let 송금 = map(쌍,[it[0][0],it[1][0],min(it[0][2],it[1][2])-max(it[0][1],it[1][1])])
table 정산 = ["보낼 사람","받을 사람","금액"],filter(송금,it[2]>0)`,
  run(vm) {
    const add = (사용자) => click(vm, '함께 쓴 사람 추가', { 사용자 })
    const bill = (항목, 결제자, 금액, ...people) => {
      people.forEach(add)
      click(vm, '저장', { 항목, 결제자, 금액 })
    }
    check(vm, '정산', [])
    bill('밥값', '가영', 36000, '가영', '보라', '다희')
    bill('택시비', '보라', 12000, '가영', '보라')
    const before = check(vm, '정산', [
      ['보라', '가영', 6000],
      ['다희', '가영', 12000],
    ])
    assert.ok(vm.press('눌러서 수정', 1))
    add('다희')
    click(vm, '저장')
    check(vm, '내역', [
      ['밥값', '가영', 36000, '가영, 보라, 다희'],
      ['택시비', '보라', 12000, '가영, 보라, 다희'],
    ])
    const after = check(vm, '정산', [
      ['보라', '가영', 4000],
      ['다희', '가영', 16000],
    ])
    undoAndReplay(vm, '저장', '정산', before)
    bill('입장료', '보라', 12001, '가영', '다희')
    check(vm, '정산', [
      ['다희', '가영', 13999],
      ['다희', '보라', 8001],
    ])
    return { before, after }
  },
}
export const cases = { K01, K03, K04, K06, K08, C03 }

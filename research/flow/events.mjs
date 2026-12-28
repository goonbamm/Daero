import assert from 'node:assert/strict'

// Tests operate exclusively on rendered values, field edits and button events.
// A rejected press must leave the entire displayed state untouched.
function display(vm, ...labels) {
  return labels.map((label) => {
    const item = vm.view.find((v) => v.label === label)
    assert.ok(item, label)
    return item.value
  })
}
function press(vm, label, times = 1) {
  for (let i = 0; i < times; i++) assert.equal(vm.press(label), true, label)
}
function blocked(vm, label) {
  const before = vm.view
  assert.equal(vm.press(label), false, label)
  assert.deepEqual(vm.view, before)
}

const K02 = {
  graph: {
    title: '목도리 뜨기',
    nodes: [
      ['num', '목표', 10],
      ['state', '단', 0],
      ['let', '남음', ['max', 0, ['-', ['floor', '$목표'], '$단']]],
      ['button', '한 단 완료', ['>', '$남음', 0], [['단', ['+', '$단', 1]]]],
      ['button', '되돌리기', ['>', '$단', 0], [['단', ['-', '$단', 1]]]],
      ['show', '완료한 단수', '$단'],
      ['show', '다음 단', ['if', '$남음', ['+', '$단', 1], '']],
      [
        'show',
        '다음 작업',
        [
          'if',
          '$남음',
          ['at', ['array', '겉뜨기', '겉뜨기', '안뜨기', '무늬뜨기'], ['%', '$단', 4]],
          '완료',
        ],
      ],
      ['show', '남은 단수', '$남음'],
    ],
  },
  source: `app 목도리 뜨기
num 목표 = 10
state 단 = 0
let 끝 = 단 >= floor(목표)
button 한 단 완료 if !끝 => 단 += 1
button 되돌리기 if 단 > 0 => 단 -= 1
show 완료한 단수 = 단
show 다음 단 = 끝 ? "" : 단 + 1
show 다음 작업 = 끝 ? "완료" : 단 % 4 < 2 ? "겉뜨기" : 단 % 4 == 2 ? "안뜨기" : "무늬뜨기"
show 남은 단수 = 끝 ? 0 : floor(목표) - 단`,
  run(vm) {
    const steps = []
    function check(...expected) {
      const result = display(vm, '완료한 단수', '다음 단', '다음 작업', '남은 단수')
      assert.deepEqual(result, expected)
      steps.push(result)
    }
    blocked(vm, '되돌리기')
    check(0, 1, '겉뜨기', 10)
    press(vm, '한 단 완료', 6)
    check(6, 7, '안뜨기', 4)
    press(vm, '한 단 완료')
    check(7, 8, '무늬뜨기', 3)
    press(vm, '되돌리기')
    check(6, 7, '안뜨기', 4)
    press(vm, '한 단 완료', 4)
    check(10, '', '완료', 0)
    blocked(vm, '한 단 완료')
    vm.set('목표', 13)
    check(10, 11, '안뜨기', 3)
    press(vm, '되돌리기')
    check(9, 10, '겉뜨기', 4)
    vm.set('목표', 0)
    check(9, '', '완료', 0)
    return steps
  },
}

const C02 = {
  graph: {
    title: '끝말잇기',
    nodes: [
      ['text', '낱말', ''],
      ['state', '기록', ['array']],
      ['let', '말', ['trim', '$낱말']],
      ['let', '첫글자', ['at', ['at', '$기록', -1], -1]],
      ['let', '중복', ['includes', '$기록', '$말']],
      ['let', '이어짐', ['||', ['==', '$첫글자', ''], ['==', ['at', '$말', 0], '$첫글자']]],
      [
        'button',
        '잇기',
        ['&&', ['!=', '$말', ''], ['&&', '$이어짐', ['!', '$중복']]],
        [
          ['기록', ['append', '$기록', '$말']],
          ['낱말', ''],
        ],
      ],
      ['button', '무르기', ['>', ['len', '$기록'], 0], [['기록', ['slice', '$기록', 0, -1]]]],
      ['alert', '$중복', '이미 쓴 말입니다'],
      ['alert', ['&&', ['!=', '$말', ''], ['!', '$이어짐']], '첫 글자를 확인하세요'],
      ['show', '다음 글자', '$첫글자'],
      ['table', '사용한 말', ['순서', '낱말'], ['map', '$기록', ['array', ['+', '$i', 1], '$it']]],
    ],
  },
  source: `app 끝말잇기
text 낱말 = ""
state 기록 = []
let 말 = trim(낱말)
let 끝 = slice(기록[-1], -1)
let 틀림 = len(기록) > 0 && len(말) > 0 && 말[0] != 끝
button 잇기 if len(말) > 0 && !틀림 && !includes(기록, 말) => 기록 = append(기록, 말); 낱말 = ""
button 무르기 if len(기록) > 0 => 기록 = remove(기록, len(기록) - 1)
alert includes(기록, 말) => "이미 쓴 말입니다"
alert 틀림 => "첫 글자를 확인하세요"
show 다음 글자 = 끝
table 사용한 말 = ["순서","낱말"], map(기록, [i + 1, it])`,
  run(vm) {
    const steps = []
    function check(next, ...words) {
      const result = display(vm, '다음 글자', '사용한 말')
      assert.deepEqual(result, [next, words.map((w, i) => [i + 1, w])])
      steps.push(result)
    }
    function add(...words) {
      for (const word of words) {
        vm.set('낱말', word)
        press(vm, '잇기')
      }
    }
    blocked(vm, '무르기')
    blocked(vm, '잇기')
    add('기차', '차고', '고기')
    check('기', '기차', '차고', '고기')
    for (const [word, reason] of [
      ['기차', '이미 쓴 말입니다'],
      ['차표', '첫 글자를 확인하세요'],
    ]) {
      vm.set('낱말', word)
      blocked(vm, '잇기')
      assert.deepEqual(
        vm.view.filter((v) => v.kind === 'alert' && v.enabled).map((v) => v.value),
        [reason]
      )
      check('기', '기차', '차고', '고기')
    }
    press(vm, '무르기')
    check('고', '기차', '차고')
    add('고기', '기린')
    check('린', '기차', '차고', '고기', '기린')
    press(vm, '무르기', 4)
    check('')
    add('  달  ', '달빛', '빛깔')
    check('깔', '달', '달빛', '빛깔')
    return steps
  },
}

// Each stripe stores its first offset. Searching for a different color also
// handles adjacent equal stripes and a run crossing the cycle boundary.
const C04 = {
  graph: {
    title: '줄무늬 목도리',
    nodes: [
      ['num', '목표', 10],
      ['text', '색', ''],
      ['num', '단수', 1],
      ['state', '무늬', ['array']],
      ['state', '완료', 0],
      ['let', '주기', ['sum', ['map', '$무늬', ['at', '$it', 1]]]],
      ['let', '유효', ['&&', ['>', '$단수', 0], ['==', ['floor', '$단수'], '$단수']]],
      [
        'button',
        '색 추가',
        ['&&', ['==', '$완료', 0], ['&&', '$유효', ['!=', ['trim', '$색'], '']]],
        [
          ['무늬', ['append', '$무늬', ['array', ['trim', '$색'], '$단수', '$주기']]],
          ['색', ''],
        ],
      ],
      [
        'button',
        '마지막 색 삭제',
        ['&&', ['==', '$완료', 0], ['>', '$주기', 0]],
        [['무늬', ['slice', '$무늬', 0, -1]]],
      ],
      ['table', '반복 순서', ['색', '단수'], ['map', '$무늬', ['slice', '$it', 0, 2]]],
      ['let', '여분', ['max', 0, ['-', ['floor', '$목표'], '$완료']]],
      [
        'button',
        '뜨기',
        ['&&', ['>', '$여분', 0], ['>', '$주기', 0]],
        [['완료', ['+', '$완료', 1]]],
      ],
      ['button', '풀기', ['>', '$완료', 0], [['완료', ['-', '$완료', 1]]]],
      ['let', '위치', ['%', '$완료', ['max', 1, '$주기']]],
      [
        'let',
        '현재',
        ['at', ['at', ['filter', '$무늬', ['<=', ['at', '$it', 2], '$위치']], -1], 0],
      ],
      ['let', '다른색', ['filter', '$무늬', ['!=', ['at', '$it', 0], '$현재']]],
      ['let', '이후', ['filter', '$다른색', ['>', ['at', '$it', 2], '$위치']]],
      [
        'let',
        '경계',
        [
          'if',
          ['len', '$이후'],
          ['at', ['at', '$이후', 0], 2],
          ['if', ['len', '$다른색'], ['+', '$주기', ['at', ['at', '$다른색', 0], 2]], '$여분'],
        ],
      ],
      ['show', '완료한 단수', '$완료'],
      ['show', '다음 색', ['if', '$여분', ['if', '$주기', '$현재', '색을 추가하세요'], '완성']],
      [
        'show',
        '연속 단수',
        [
          'if',
          '$주기',
          ['if', ['len', '$다른색'], ['min', '$여분', ['-', '$경계', '$위치']], '$여분'],
          0,
        ],
      ],
    ],
  },
  source: `app 줄무늬 목도리
num 목표 = 10
text 색 = ""
num 단수 = 1
state 무늬 = []
state 완료 = 0
let 주기 = sum(map(무늬, it[1]))
button 색 추가 if 완료 == 0 && trim(색) != "" && 단수 > 0 && floor(단수) == 단수 => 무늬 = append(무늬, [trim(색), 단수, 주기]); 색 = ""
button 마지막 색 삭제 if 완료 == 0 && 주기 > 0 => 무늬 = slice(무늬, 0, -1)
table 반복 순서 = ["색","단수"], map(무늬, [it[0], it[1]])
let 남음 = max(0, floor(목표) - 완료)
button 뜨기 if 남음 > 0 && 주기 > 0 => 완료 += 1
button 풀기 if 완료 > 0 => 완료 -= 1
let 위치 = 주기 ? 완료 % 주기 : 0
let 지금 = 무늬[find(무늬, it[2] + it[1] > 위치)][0]
let 변경점 = filter(무늬, it[0] != 지금)
let 거리 = map(변경점, it[2] > 위치 ? it[2] - 위치 : 주기 - 위치 + it[2])
show 완료한 단수 = 완료
show 다음 색 = 남음 == 0 ? "완성" : 주기 ? 지금 : "색을 추가하세요"
show 연속 단수 = 주기 ? min(append(거리, 남음)) : 0`,
  run(vm) {
    const steps = []
    function stripe(color, n) {
      vm.set('색', color)
      vm.set('단수', n)
      press(vm, '색 추가')
    }
    function check(...expected) {
      const result = display(vm, '완료한 단수', '다음 색', '연속 단수')
      assert.deepEqual(result, expected)
      steps.push(result)
    }
    blocked(vm, '뜨기')
    blocked(vm, '풀기')
    vm.set('색', '주황')
    vm.set('단수', 0)
    blocked(vm, '색 추가')
    stripe('빨강', 2)
    stripe('파랑', 3)
    stripe('흰색', 1)
    assert.deepEqual(display(vm, '반복 순서')[0], [
      ['빨강', 2],
      ['파랑', 3],
      ['흰색', 1],
    ])
    press(vm, '뜨기', 4)
    check(4, '파랑', 1)
    press(vm, '뜨기')
    check(5, '흰색', 1)
    press(vm, '뜨기')
    check(6, '빨강', 2)
    press(vm, '뜨기', 2)
    check(8, '파랑', 2)
    press(vm, '뜨기', 2)
    check(10, '완성', 0)
    blocked(vm, '뜨기')
    press(vm, '풀기')
    check(9, '파랑', 1)
    press(vm, '풀기', 9)
    press(vm, '마지막 색 삭제', 3)
    vm.set('목표', 17)
    stripe('노랑', 1)
    check(0, '노랑', 17)
    stripe('노랑', 2)
    stripe('초록', 1)
    stripe('노랑', 1)
    check(0, '노랑', 3)
    press(vm, '뜨기', 4)
    check(4, '노랑', 4)
    return steps
  },
}

// The graph consumes a queue. The handwritten program advances a cursor.
// Both keep registration fields empty during practice and clear the reveal
// flag on every grade, including the last card of a round.
function cards(title, known, missed, pairs, rounds) {
  const advance = [
    ['대기', ['slice', '$대기', 1]],
    ['공개', false],
  ]
  return {
    graph: {
      title,
      nodes: [
        ['text', '낱말', ''],
        ['text', '풀이', ''],
        ['state', '대기', ['array']],
        ['state', '복습', ['array']],
        ['state', '시작', false],
        ['state', '공개', false],
        ['let', '입력됨', ['&&', ['!=', ['trim', '$낱말'], ''], ['!=', ['trim', '$풀이'], '']]],
        [
          'button',
          '등록',
          ['&&', ['!', '$시작'], '$입력됨'],
          [
            ['대기', ['append', '$대기', ['array', ['trim', '$낱말'], ['trim', '$풀이']]]],
            ['낱말', ''],
            ['풀이', ''],
          ],
        ],
        [
          'button',
          '연습 시작',
          ['&&', ['!', '$시작'], ['>', ['len', '$대기'], 0]],
          [
            ['시작', true],
            ['낱말', ''],
            ['풀이', ''],
          ],
        ],
        ['let', '진행중', ['&&', '$시작', ['>', ['len', '$대기'], 0]]],
        [
          'show',
          '상태',
          [
            'if',
            ['!', '$시작'],
            '등록 중',
            ['if', '$진행중', '연습 중', ['if', ['len', '$복습'], '복습 대기', '연습 완료']],
          ],
        ],
        ['show', '남은 단어', ['len', '$대기']],
        ['show', '단어', ['if', '$진행중', ['at', ['at', '$대기', 0], 0], '']],
        ['show', '뜻', ['if', '$공개', ['at', ['at', '$대기', 0], 1], '']],
        ['button', '뜻 확인', ['&&', '$진행중', ['!', '$공개']], [['공개', true]]],
        ['button', known, '$공개', advance],
        [
          'button',
          missed,
          '$공개',
          [['복습', ['append', '$복습', ['at', '$대기', 0]]], ...advance],
        ],
        ['show', '복습할 단어 수', ['len', '$복습']],
        [
          'button',
          '복습 시작',
          ['&&', ['!', '$진행중'], ['>', ['len', '$복습'], 0]],
          [
            ['대기', '$복습'],
            ['복습', ['array']],
          ],
        ],
      ],
    },
    source: `app ${title}
text 낱말 = ""
text 풀이 = ""
state 목록 = []
state 차례 = -1
state 오답 = []
state 공개 = false
button 등록 if 차례 < 0 && trim(낱말) != "" && trim(풀이) != "" => 목록 = append(목록, [trim(낱말), trim(풀이)]); 낱말 = ""; 풀이 = ""
button 연습 시작 if 차례 < 0 && len(목록) > 0 => 차례 = 0; 낱말 = ""; 풀이 = ""
let 진행 = 차례 >= 0 && 차례 < len(목록)
show 상태 = 차례 < 0 ? "등록 중" : 진행 ? "연습 중" : len(오답) ? "복습 대기" : "연습 완료"
show 남은 단어 = len(목록) - max(0, 차례)
show 단어 = 진행 ? 목록[차례][0] : ""
show 뜻 = 공개 ? 목록[차례][1] : ""
button 뜻 확인 if 진행 && !공개 => 공개 = true
button ${known} if 공개 => 차례 += 1; 공개 = false
button ${missed} if 공개 => 오답 = append(오답, 목록[차례]); 차례 += 1; 공개 = false
show 복습할 단어 수 = len(오답)
button 복습 시작 if 차례 == len(목록) && len(오답) > 0 => 목록 = 오답; 오답 = []; 차례 = 0`,
    run(vm) {
      const steps = []
      function visible(...expected) {
        // Search every view, including edit controls and any list or table.
        const values = JSON.stringify(vm.view.map((v) => v.value))
        for (const text of pairs.flat())
          assert.equal(values.includes(text), expected.includes(text), text)
      }
      blocked(vm, '연습 시작')
      blocked(vm, '등록')
      blocked(vm, '뜻 확인')
      for (const [word, meaning] of pairs) {
        vm.set('낱말', word)
        blocked(vm, '등록')
        vm.set('풀이', meaning)
        press(vm, '등록')
        visible()
      }
      for (const [n, round] of rounds.entries()) {
        press(vm, n ? '복습 시작' : '연습 시작')
        const seen = []
        let errors = 0
        for (const [i, [index, right]] of round.entries()) {
          const [word, meaning] = pairs[index]
          assert.deepEqual(display(vm, '단어', '뜻', '남은 단어'), [word, '', round.length - i])
          visible(word)
          blocked(vm, known)
          blocked(vm, missed)
          blocked(vm, '복습 시작')
          press(vm, '뜻 확인')
          assert.deepEqual(display(vm, '단어', '뜻'), [word, meaning])
          visible(word, meaning)
          seen.push(word)
          press(vm, right ? known : missed)
          if (!right) errors++
          assert.deepEqual(display(vm, '뜻', '복습할 단어 수'), ['', errors])
        }
        visible()
        blocked(vm, '뜻 확인')
        assert.deepEqual(display(vm, '상태', '남은 단어'), [errors ? '복습 대기' : '연습 완료', 0])
        steps.push({ seen, errors })
      }
      blocked(vm, '복습 시작')

      // A changed single-card deck can finish without a review round.
      vm.reset()
      vm.set('낱말', 'sunrise')
      vm.set('풀이', '해돋이')
      press(vm, '등록')
      press(vm, '연습 시작')
      assert.deepEqual(display(vm, '단어', '뜻'), ['sunrise', ''])
      assert.ok(!JSON.stringify(vm.view).includes('해돋이'))
      press(vm, '뜻 확인')
      assert.deepEqual(display(vm, '뜻'), ['해돋이'])
      press(vm, known)
      assert.deepEqual(display(vm, '상태', '단어', '뜻'), ['연습 완료', '', ''])
      blocked(vm, '복습 시작')
      return steps
    },
  }
}

const K05 = cards(
  '제주말 연습',
  '맞음',
  '틀림',
  [
    ['하르방', '할아버지'],
    ['혼저', '어서'],
    ['감저', '고구마'],
  ],
  [
    [
      [0, true],
      [1, false],
      [2, false],
    ],
    [
      [1, true],
      [2, false],
    ],
    [[2, true]],
  ]
)
const C08 = cards(
  '외국어 연습',
  '아는 말',
  '헷갈림',
  [
    ['apple', '사과'],
    ['river', '강'],
    ['cloud', '구름'],
  ],
  [
    [
      [0, false],
      [1, true],
      [2, false],
    ],
    [
      [0, true],
      [2, false],
    ],
    [[2, true]],
  ]
)

export const cases = { K02, K05, C02, C04, C08 }

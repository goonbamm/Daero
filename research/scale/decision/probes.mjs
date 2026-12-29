// Regression fixtures only. These graphs implement PUBLIC goals by hand.
// No prompt matching, model inference, slot encoding or changes to the runtime.
// Constructors expand to ordinary JSON for the existing compileFlow interface.
const row = (...cells) => ['array', ...cells]
const at = (x, n) => ['at', x, n]
const cell = (n) => at('$it', n)
const col = (xs, n) => ['map', xs, cell(n)]
const len = (xs) => ['len', xs]
const group = (xs) => ['groupBy', xs, 1]
const first = at(cell(0), 0)
const date = (name) => ['date', name, '']
const time = (name) => ['time', name, '00:00']
const text = (name) => ['text', name, '']
const num = (name, value = 0) => ['num', name, value]
const state = (name) => ['state', name, row()]
const filled = (x) => ['!=', x, '']
const and = (...terms) => terms.reduce((a, b) => ['&&', a, b])
const positive = (x) => ['>', x, 0]
const set = (xs, i, value) => ['set', xs, i, value]
const put = (xs, i, value) => ['if', ['<', i, 0], ['append', xs, value], set(xs, i, value)]
const byName = (xs, x) => ['find', xs, ['==', cell(0), x]]
const save = (xs, key, ...rest) => put(xs, byName(xs, key), row(key, ...rest))
const mins = (t) => ['minuteNumber', t]
const day = (d) => ['dayNumber', d]
const readDay = (d) => ['if', filled(d), day(d), 1]
const sum = (a) => ['sum', a]
const total = (xs, n) => sum(col(xs, n))
const top = (xs, n) => ['if', len(xs), ['max', col(xs, n)], 0]
const divide = (a, b) => ['/', a, b]
const inc = (a, b) => ['+', a, b]
const sub = (a, b) => ['-', a, b]
const mul = (a, b) => ['*', a, b]
const yes = (c, x, y) => ['if', c, x, y]
const graph = (title, ...nodes) => ({ title, nodes })

// Shared shift calculation for two public regression tests.
// A date is a row attribute, never an assumption that shifts are unique per day.
function shifts(pay) {
  const columns = pay ? ['출근', '퇴근', '휴게'] : ['근무일', '출근', '퇴근', '휴게']
  const elapsed = sub(mins('$퇴근'), mins('$출근'))
  const duration = sub(inc('$차이', yes(['<', '$차이', 0], 1440, 0)), '$휴게')
  return graph(
    pay ? '근무 수당' : '근무 시간',
    ...(pay ? [num('시급')] : [date('근무일')]),
    time('출근'),
    time('퇴근'),
    num('휴게'),
    state('기록'),
    ['state', '선택', -1],
    ['let', '차이', elapsed],
    ['let', '유급', duration],
    [
      'button',
      '저장',
      and(...(pay ? [] : [filled('$근무일')]), ['>=', '$휴게', 0], ['>=', '$유급', 0]),
      [
        ['기록', put('$기록', '$선택', row(...columns.map((x) => '$' + x), '$유급'))],
        ['선택', -1],
      ],
    ],
    ['list', '수정', '$기록', [['선택', '$i'], ...columns.map((x, i) => [x, cell(i)])]],
    ['table', '근무별', [...columns, '실근무분'], '$기록'],
    ['let', '누적', total('$기록', columns.length)],
    ['show', '총분', '$누적'],
    ...(pay ? [['show', '수당', divide(mul('$누적', '$시급'), 60)]] : [])
  )
}

// Weekday count up to and including an ordinal. Day 1 is Monday.
// This avoids depending on an array as long as the date interval.
const weekdays = (d) => inc(mul(5, ['floor', divide(d, 7)]), ['min', ['%', d, 7], 5])
const schedule = [
  time('첫차'),
  time('막차'),
  time('도착'),
  num('간격', 1),
  ['let', '첫분', mins('$첫차')],
  ['let', '도착분', mins('$도착')],
  [
    'let',
    '대상',
    yes(
      positive('$간격'),
      inc('$첫분', mul('$간격', ['max', 0, ['ceil', divide(sub('$도착분', '$첫분'), '$간격')]])),
      0
    ),
  ],
  [
    'let',
    '시각들',
    yes(
      positive('$간격'),
      [
        'filter',
        ['map', ['range', 3], inc('$대상', mul('$it', '$간격'))],
        ['<=', '$it', mins('$막차')],
      ],
      row()
    ),
  ],
  [
    'table',
    '다음 편',
    ['출발', '대기분'],
    ['map', '$시각들', row(['clockText', '$it'], sub('$it', '$도착분'))],
  ],
]

export const dates = {
  R03: graph(
    '급수 일정',
    date('오늘'),
    text('화분'),
    date('마지막'),
    num('간격', 1),
    state('화분들'),
    [
      'button',
      '저장',
      and(filled('$화분'), filled('$마지막'), positive('$간격')),
      [['화분들', save('$화분들', '$화분', day('$마지막'), '$간격')]],
    ],
    ['let', '다음', ['map', '$화분들', row(cell(0), inc(cell(1), cell(2)))]],
    ['table', '예정', ['화분', '다음 날짜'], ['map', '$다음', row(cell(0), ['dateText', cell(1)])]],
    ['let', '할일', ['filter', '$다음', ['<=', cell(1), readDay('$오늘')]]],
    [
      'let',
      '할일행',
      ['filter', ['range', len('$다음')], ['<=', at(at('$다음', '$it'), 1), readDay('$오늘')]],
    ],
    ['state', '대상', -1],
    [
      'list',
      '물 주기',
      col('$할일', 0),
      [
        ['대상', at('$할일행', '$i')],
        ['화분들', set('$화분들', '$대상', set(at('$화분들', '$대상'), 1, day('$오늘')))],
      ],
    ]
  ),
  R04: graph(
    '독서 계획',
    date('오늘'),
    date('마감'),
    num('총쪽수'),
    num('읽음'),
    ['let', '시작전', sub(readDay('$오늘'), 1)],
    ['let', '끝', readDay('$마감')],
    ['let', '일수', ['max', 0, sub(weekdays('$끝'), weekdays('$시작전'))]],
    ['show', '평일', '$일수'],
    [
      'show',
      '하루',
      yes(
        positive('$일수'),
        ['ceil', divide(['max', 0, sub('$총쪽수', '$읽음')], '$일수')],
        '평일 없음'
      ),
    ]
  ),
  R10: shifts(true),
  R12: graph(
    '출발 역산',
    date('출발일'),
    time('출발'),
    num('이동'),
    num('여유'),
    ['let', '분', sub(sub(mins('$출발'), '$이동'), '$여유')],
    [
      'show',
      '나갈 날',
      yes(filled('$출발일'), ['dateText', inc(day('$출발일'), ['floor', divide('$분', 1440)])], ''),
    ],
    ['show', '나갈 시각', ['clockText', '$분']]
  ),
  S02: shifts(false),
  S05: graph('셔틀', ...schedule),
  S06: graph(
    '기한 확인',
    date('오늘'),
    text('식품'),
    date('기한'),
    state('식품들'),
    [
      'button',
      '추가',
      and(filled('$식품'), filled('$기한')),
      [['식품들', ['append', '$식품들', row('$식품', day('$기한'))]]],
    ],
    ['let', '기준', readDay('$오늘')],
    ['list', '지남', col(['filter', '$식품들', ['<', cell(1), '$기준']], 0)],
    [
      'list',
      '임박',
      col(
        ['filter', '$식품들', and(['>=', cell(1), '$기준'], ['<=', cell(1), inc('$기준', 2)])],
        0
      ),
    ],
    [
      'list',
      '다 먹음',
      ['map', '$식품들', row(cell(0), ['dateText', cell(1)])],
      [['식품들', ['remove', '$식품들', '$i']]],
    ]
  ),
  S13: graph(
    '대여 관리',
    date('오늘'),
    text('공구'),
    text('대여자'),
    date('기한'),
    state('장부'),
    ['let', '행', byName('$장부', '$공구')],
    ['let', '빈공구', row('$공구', '', 0)],
    [
      'button',
      '등록',
      and(filled('$공구'), ['<', '$행', 0]),
      [['장부', ['append', '$장부', '$빈공구']]],
    ],
    [
      'button',
      '대여',
      and(
        ['>=', '$행', 0],
        ['==', at(at('$장부', '$행'), 1), ''],
        filled('$대여자'),
        filled('$기한')
      ),
      [['장부', set('$장부', '$행', row('$공구', '$대여자', day('$기한')))]],
    ],
    [
      'button',
      '반납',
      and(['>=', '$행', 0], filled(at(at('$장부', '$행'), 1))),
      [['장부', set('$장부', '$행', '$빈공구')]],
    ],
    ['list', '가능', col(['filter', '$장부', ['==', cell(1), '']], 0)],
    [
      'table',
      '연체',
      ['공구', '대여자'],
      [
        'map',
        ['filter', '$장부', and(filled(cell(1)), ['<', cell(2), readDay('$오늘')])],
        row(cell(0), cell(1)),
      ],
    ],
    [
      'table',
      '대여 중',
      ['공구', '대여자', '기한'],
      ['map', ['filter', '$장부', filled(cell(1))], row(cell(0), cell(1), ['dateText', cell(2)])],
    ]
  ),
}

// Both sides of a match contribute a row. Rank after grouping and two stable sorts.
function league(soccer) {
  const points = (x, y) => yes(['>', x, y], soccer ? 3 : 1, soccer ? yes(['==', x, y], 1, 0) : 0)
  const side = (a, b) =>
    row(cell(a), points(cell(a + 2), cell(b + 2)), sub(cell(a + 2), cell(b + 2)))
  const tie = and(
    positive(len('$acc')),
    ['==', cell(1), at(at('$acc', -1), 1)],
    ['==', cell(2), at(at('$acc', -1), 2)]
  )
  const fields = ['가', '나', '득점가', '득점나']
  return graph(
    soccer ? '축구 순위' : '탁구 순위',
    text('가'),
    text('나'),
    num('득점가'),
    num('득점나'),
    state('경기'),
    ['state', '선택', -1],
    [
      'button',
      '저장',
      and(filled('$가'), filled('$나'), ['!=', '$가', '$나']),
      [
        ['경기', put('$경기', '$선택', row(...fields.map((x) => '$' + x)))],
        ['선택', -1],
      ],
    ],
    ['list', '수정', '$경기', [['선택', '$i'], ...fields.map((x, i) => [x, cell(i)])]],
    ['let', '기여', ['reduce', '$경기', row(), inc('$acc', row(side(0, 1), side(1, 0)))]],
    ['let', '누계', ['map', group('$기여'), row(first, total('$it', 1), total('$it', 2))]],
    ['let', '정렬', ['orderBy', ['orderBy', '$누계', 2, true], 1, true]],
    [
      'table',
      '순위',
      ['이름', soccer ? '승점' : '승수', '득실차', '순위'],
      [
        'reduce',
        '$정렬',
        row(),
        ['append', '$acc', inc('$it', row(yes(tie, at(at('$acc', -1), 3), inc('$i', 1))))],
      ],
    ]
  )
}

function balances(kind) {
  const feed = kind === 'feed',
    transfer = kind === 'transfer'
  const diff = sub(cell(1), cell(2))
  const delta = feed ? sub(cell(2), cell(1)) : diff
  const title = feed ? '급여량' : transfer ? '봉투 관리' : '여행 예산'
  const key = feed ? '고양이' : '항목',
    base = feed ? '목표' : '초기액',
    amount = feed ? '급여' : '지출'
  const names = col('$기준', 0),
    current = at(names, len('$acc'))
  const active = feed ? ['filter', '$기록', ['==', cell(2), '$조회일']] : '$기록'
  const usage = total(['filter', active, ['==', cell(0), current]], 1)
  return graph(
    title,
    ...(feed ? [date('조회일')] : []),
    text(key),
    num(base),
    num(amount),
    state('기준'),
    state('기록'),
    ['button', '설정', filled('$' + key), [['기준', save('$기준', '$' + key, '$' + base)]]],
    [
      'button',
      '추가',
      and(
        ['includes', names, '$' + key],
        ...(feed ? [filled('$조회일')] : []),
        positive('$' + amount)
      ),
      [['기록', ['append', '$기록', row('$' + key, '$' + amount, ...(feed ? ['$조회일'] : []))]]],
    ],
    ...(transfer
      ? [
          text('받을항목'),
          num('이체액'),
          [
            'button',
            '이체',
            and(
              ['includes', names, '$항목'],
              ['includes', names, '$받을항목'],
              ['!=', '$받을항목', '$항목'],
              positive('$이체액')
            ),
            [
              [
                '기록',
                inc('$기록', row(row('$항목', '$이체액'), row('$받을항목', ['-', '$이체액']))),
              ],
            ],
          ],
        ]
      : []),
    ['let', '누계', ['reduce', '$기준', row(), ['append', '$acc', inc('$it', row(usage))]]],
    [
      'table',
      '현황',
      [key, transfer ? '순유출' : amount, feed ? '목표 대비' : '잔액', '구분'],
      [
        'map',
        '$누계',
        row(
          cell(0),
          cell(2),
          delta,
          yes(
            positive(delta),
            feed ? '초과' : '남음',
            yes(['<', delta, 0], feed ? '부족' : '초과', '일치')
          )
        ),
      ],
    ],
    ...(feed ? [] : [['show', '전체', sub(total('$누계', 1), total('$누계', 2))]])
  )
}

const opted = ['includes', cell(1), at('$후보', len('$acc'))]
const missing = ['join', col(['filter', '$응답', ['!', opted]], 0), ',']
export const keys = {
  R02: graph(
    '세 명 정산',
    text('결제자'),
    num('식비'),
    num('술값'),
    text('참가자'),
    ['check', '마심', false],
    state('인원'),
    ['button', '등록', filled('$참가자'), [['인원', save('$인원', '$참가자', '$마심')]]],
    ['let', '음주', ['count', '$인원', cell(1)]],
    ['let', '술몫', yes(positive('$음주'), divide('$술값', '$음주'), 0)],
    [
      'table',
      '송금',
      ['보내는 사람', '받는 사람', '금액'],
      yes(
        and(
          ['==', len('$인원'), 3],
          ['includes', col('$인원', 0), '$결제자'],
          ['||', positive('$음주'), ['==', '$술값', 0]]
        ),
        [
          'map',
          ['filter', '$인원', ['!=', cell(0), '$결제자']],
          row(cell(0), '$결제자', inc(divide('$식비', 3), yes(cell(1), '$술몫', 0))),
        ],
        row()
      ),
    ]
  ),
  R09: league(true),
  R11: graph(
    '사진 투표',
    text('사람'),
    text('사진'),
    state('표'),
    [
      'button',
      '투표',
      and(filled('$사람'), filled('$사진')),
      [['표', save('$표', '$사람', '$사진')]],
    ],
    ['let', '득표', ['map', group(['map', '$표', row(cell(1))]), row(first, len('$it'))]],
    ['table', '표수', ['사진', '표'], '$득표'],
    ['let', '최다', top('$득표', 1)],
    ['list', '공동 선두', col(['filter', '$득표', ['==', cell(1), '$최다']], 0)]
  ),
  R15: balances('budget'),
  S04: graph(
    '약속일',
    text('사람'),
    text('가능일'),
    state('응답'),
    [
      'let',
      '입력',
      ['unique', ['filter', ['map', ['split', '$가능일', ','], ['trim', '$it']], filled('$it')]],
    ],
    ['button', '저장', filled('$사람'), [['응답', save('$응답', '$사람', '$입력')]]],
    ['let', '후보', ['unique', ['reduce', '$응답', row(), inc('$acc', cell(1))]]],
    [
      'let',
      '집계',
      [
        'reduce',
        '$후보',
        row(),
        ['append', '$acc', row('$it', ['count', '$응답', opted], missing)],
      ],
    ],
    ['let', '최다', top('$집계', 1)],
    [
      'table',
      '최다 참석일',
      ['날짜', '인원', '불참자'],
      ['filter', '$집계', ['==', cell(1), '$최다']],
    ]
  ),
  S08: balances('feed'),
  S11: balances('transfer'),
  S14: league(false),
}

// Infer independent properties of record-keeping goals. Labels mentioned
// in a story may describe context rather than something to count. Keep
// calendar scopes, evidence supplied by the user and status separate.
const weekdays = [...'월화수목금토일']
function weekday(c, Relation) {
  const { raw } = c
  const days = [...raw.matchAll(/([월화수목금토일])요일/g)]
  if (
    !c.has('weekly') ||
    days.length !== 1 ||
    /공휴일|제외|말고|[0-9]+시|마지막주|째주|첫째|근무일|영업일/.test(raw)
  )
    return null
  const name = days[0][0]
  const start = weekdays.indexOf(days[0][1]) + 1
  const period = raw.includes('격주') ? 14 : 7
  const r = new Relation(name + ' 일정')
  // Ordinal day one was a Monday. Adding seven keeps the remainder
  // nonnegative even for a date later in the same week.
  r.field('시작일', '@')
  const n = 'dayNumber(시작일)'
  const first = n + '+(7+' + start + '-(' + n + '%7))%7'
  const fmt = (expr) => expr + '<=3652059?dateText(' + expr + '):"—"'
  r.step('note', '시작일이 ' + name + '이면 그날부터 셉니다. 실제 예약이나 알림은 없어요.')
  const labels = ['첫', '두번째', '세번째', '네번째']
  for (let i = 0; i < 4; i++)
    r.step('show', labels[i] + '_' + name + '=' + fmt(first + '+' + i * period))
  return r
}

const comparisons = [
  ['>=', '이상', /이상|적어도|부터/],
  ['<=', '이하', /이하|넘지않|이내/],
  ['<', '미만', /미만|보다낮|보다작|보다적|밑인|밑으로/],
  ['>', '초과', /초과|넘는|넘었|넘으|넘어|넘을|보다높|보다크|보다많/],
]
const units = {
  도: '온도',
  데시벨: '소음',
  점: '점수',
  분: '소요시간',
  센티미터: '길이',
  킬로미터: '거리',
  그램: '무게',
  명: '인원',
  개: '수량',
}
function compareReading(c, Relation) {
  const { raw, has } = c
  if (
    has('mean', 'sum', 'rank', 'budget', 'moneyUnit', 'wage', 'medicine') ||
    /알려주면|위험|안전|실시간|장치|측정해|제어|경보|자동|적정|적당|의학|체온|발열|열이나|날씨|화씨|noti|화면밝기|건강|계약/.test(
      raw
    )
  )
    return null
  const [literal, ...other] = [
    ...c.text.matchAll(
      /(?<![-.\d])(\d{1,6}(?:\.\d{1,3})?)\s*(데시벨|센티미터|킬로미터|그램|도|점|분|명|개)/g
    ),
  ]
  if (
    !literal ||
    other.length ||
    [...raw.matchAll(/\d+(?:\.\d+)?/g)].length !== 1 ||
    /영하|마이너스|[-−]/.test(c.text)
  )
    return null
  const [, value, unit] = literal
  if (
    unit === '도'
      ? !has('temperature')
      : !has('threshold', 'complete') || !/확인|사실|비교|맞는지|판정/.test(raw)
  )
    return null
  const suffix = c.text.slice(literal.index + literal[0].length).replace(/\s/g, '')
  const found = comparisons.filter(([, , re]) => re.test(suffix))
  if (found.length !== 1) return null
  const [op, label] = found[0]
  const r = new Relation(units[unit] + ' 확인')
  const observed = r.field(units[unit] + '_' + unit, '#')
  const cap = r.field('기준_' + unit, '#' + Number(value))
  r.given.add(cap)
  if (unit !== '도') r.step('require', observed + '>=0&&' + cap + '>=0')
  return r
    .step('note', '직접 확인한 값을 넣으세요. 센서나 주변 환경을 읽지 않아요.')
    .step('show', '기준_' + label + '=' + observed + op + cap + '?"해당":"해당 없음"')
    .step('show', '기준과_차이=' + observed + '-' + cap)
}

const spanOf = (raw, text) =>
  /금주|이번주|주별|지난주|매주|주간|저번주/.test(raw)
    ? 'week'
    : /이번달|금월|지난달|월별|월간|매월/.test(raw) || /(?:^|\s)이달(?!라|리|렸)/.test(text)
      ? 'month'
      : /금년|올해|작년|해마다|연간|연도별/.test(raw)
        ? 'year'
        : null
// Use the same editable calendar boundary for a whole journal and for
// rankings. Filter observations before computing any group aggregate.
export function calendarWindow(c, r) {
  const period = spanOf(c.raw, c.text)
  if (!period || !c.has('calendarWindow') || /지난주와|지난달과|대비|직전/.test(c.raw)) return false
  r.field('날짜', '@')
  const scope =
    period === 'week'
      ? '월요일부터 일요일까지'
      : period === 'month'
        ? '해당 달의 첫날부터 말일까지'
        : '해당 연도의 처음부터 끝까지'
  r.step('note', '기준일을 고르면 ' + scope + ' 집계합니다.')
  r.step('during', '날짜', period, '기준일')
  return true
}

function windowed(c, Relation) {
  const { has, raw } = c
  if (
    !has('calendarWindow') ||
    c.ranked ||
    has(
      'fee',
      'moneyUnit',
      'wage',
      'months',
      'goal',
      'page',
      'purchase',
      'shared',
      'threshold',
      'delta'
    ) ||
    /앞으로|예산|한도|제한|넘지|며칠|비교해서|대비|바로전|직전|남았|남는지|모으고|몇개까지|대출|분납|금리를|세금|구독료|절약|나누|바뀌|그동안|평균적으로|날짜별|지난주와|지난달과/.test(
      raw
    )
  )
    return null
  const expense =
    has('cost') && /생활비|비용|결제|쓴돈|지출|씀씀이|나간돈|식비|교통비|경비/.test(raw)
  const amount = has('income')
    ? '수입_원'
    : expense
      ? '지출액_원'
      : has('score')
        ? '점수'
        : has('length')
          ? '거리_km'
          : has('duration')
            ? '시간_분'
            : null
  if (
    !amount ||
    (!has('sum', 'mean', 'log', 'repeat', 'budget') && !/합|누계|결산|정리|장부/.test(raw))
  )
    return null
  const r = new Relation('기간별 ' + amount.split('_')[0])
  if (!calendarWindow(c, r)) return null
  r.field('내용', '?')
  r.field(amount, '#')
  return r.step(has('mean') ? 'mean' : 'sum', amount)
}

function journal(c, Relation) {
  const { has, raw, dated } = c
  if (
    has(
      'medicine',
      'score',
      'speed',
      'loan',
      'stock',
      'cost',
      'mean',
      'votes',
      'shared',
      'draw',
      'wage',
      'rank'
    )
  )
    return null
  if (
    has('compose') &&
    (has('aspiration', 'complete', 'log', 'memo') || /글자수|이어쓰|쓰려|초고/.test(raw)) &&
    !/대신|작성해줘|써줘|생성해|윤문|첨삭|요약해|번역해|추천/.test(raw)
  ) {
    const r = new Relation('글쓰기 기록')
    if (dated || has('daypart')) r.field('목표일', '@?')
    if (has('daypart', 'clock')) r.field('목표시각', '~?')
    const body = r.field('본문', '*')
    r.step('note', '한 번에 512자까지 쓸 수 있어요. 이 탭을 닫기 전에 글을 복사해 두세요.')
    return r.step('let', '글자수=len(trim(' + body + '))').step('sum', '글자수')
  }
  if (
    has('capture') &&
    (has('memo', 'aspiration', 'log', 'memory') || /떠오르|떠올랐|기억해/.test(raw)) &&
    !/추천|대신생각|내줘|만들어줘|발상해|찾아줘/.test(raw)
  ) {
    const r = new Relation('생각 기록')
    r.field('기록일', '@?')
    r.field('기록', '*')
    return r.step('note', '떠올린 내용을 적으세요. 기록은 현재 탭에만 남아요.')
  }
  if (
    has('distinguish') &&
    !(has('owner') && has('work')) &&
    !has('expiry', 'deadline', 'order', 'due', 'once') &&
    has('memory', 'item', 'memo') &&
    !/인식|사진|자동|어디|위치/.test(raw)
  ) {
    const r = new Relation('특징 기록')
    r.field('이름')
    r.field('특징', '*')
    return r
  }
  return null
}

// A personal routine can be placed, checked off, or verified exactly once
// per day. It never schedules a device notification or contacts a person.
function commitments(c, Relation) {
  const { raw, has } = c
  if (
    has(
      'cost',
      'fee',
      'loan',
      'medicine',
      'stock',
      'group',
      'mean',
      'score',
      'priority',
      'duration',
      'sum',
      'shared',
      'owner',
      'rank',
      'votes',
      'book',
      'expiry',
      'back',
      'calendar',
      'page',
      'pair',
      'clock'
    ) ||
    /몇시|어떻게|방법|누구에게|감지|배달해|주문해|교대로|알려주면|번갈|구매해|차례|가장|몇번|연결해|결제|답장|초대해|미리보내/.test(
      raw
    )
  )
    return null
  if (
    has('vacancy') &&
    has('comfort') &&
    !has('memory', 'memo') &&
    /공간|좌석|자리|장소/.test(raw)
  ) {
    const r = new Relation('가능한 곳')
    r.field('장소')
    r.field('비어있음', '!')
    r.field('편안함', '!')
    return r
      .step('only', '비어있음', '편안함')
      .step('note', '직접 확인한 곳만 보여요. 상황이 바뀌면 기존 기록을 지우고 다시 넣으세요.')
  }
  if (
    has('availability') &&
    /분|사람|멤버|누가|누구|가족|직원/.test(raw) &&
    !has('align', 'weekly')
  ) {
    const r = new Relation('가능 여부')
    r.field('이름')
    const status = /태워|운전|데려다/.test(raw) ? '운전가능' : '가능'
    return r
      .step('done', status)
      .step(
        'note',
        '당사자에게 직접 확인한 이름을 눌러 표시하세요. 연락하거나 사람을 찾지는 않아요.'
      )
  }
  const classification =
    has('selection') && has('item', 'category', 'label') && !has('date', 'deadline', 'once')
  const shared =
    has('peer', 'person', 'commonAction') &&
    has('confirmed') &&
    !has('care', 'guest', 'attendance', 'once', 'dues') &&
    /안했|안한|누가|누구|수행여부|끝난사람|아직못|다했/.test(raw)
  if (
    (shared || classification) &&
    !has('when', 'deadline', 'date', 'pack', 'order', 'movement', 'event')
  ) {
    const r = new Relation(shared ? '참여 확인' : '항목 분류')
    r.field(shared ? '이름' : '항목')
    const action = classification ? '선택' : '완료'
    return r.step('done', action)
  }
  const daily = has('habit') && /매일|하루|날마다|일일|꼭/.test(raw)
  const part = has('daypart') && /아침|저녁|밤|오전|오후|점심|새벽|낮에/.test(raw)
  if (
    part &&
    has('aspiration') &&
    (has('date', 'repeat', 'habit') || /오늘|내일|마다|매일|모레/.test(raw))
  ) {
    const r = new Relation('할 일')
    r.field('할_일')
    r.field('날짜', '@')
    r.field('시각', has('repeat') ? '~?' : '~')
    const note = raw.match(/새벽|아침|오전|점심|낮|오후|저녁|밤/)?.[0]
    if (note) r.step('note', note + '에 할 일을 직접 적어 두세요. 알림이 울리지는 않아요.')
    if (daily && c.unique) r.step('unique', '할_일', '날짜')
    return has('repeat')
      ? r.step('asc', '날짜').step('done')
      : r.step('asc', '날짜', '시각').step('done')
  }
  if (
    daily &&
    /한번|1번|한차례|한회|꼭|빼먹|잊지|거르지/.test(raw) &&
    !has('care', 'attendance', 'person', 'owner', 'dependent', 'food', 'journey', 'pack')
  ) {
    const r = new Relation('매일 확인')
    r.field('확인할_일')
    r.field('날짜', '@')
    return r.step('unique', '확인할_일', '날짜').step('asc', '날짜').step('done')
  }
  return null
}

export function activity(c, Relation) {
  if (c.has('temperature', 'threshold')) {
    const check = compareReading(c, Relation)
    if (check) return check
  }
  if (c.facts.some((n) => n.value !== 1 || !/^(잔|번|개|회|일|주|명|권)$/.test(n.unit))) return null
  return (
    weekday(c, Relation) ??
    windowed(c, Relation) ??
    journal(c, Relation) ??
    commitments(c, Relation)
  )
}
export function ungroundedTarget(c) {
  // A non-quantitative wish or description alone is not a target.
  // Arrival order can define a queue without any numerical target.
  if (c.legacy.includes('front') && c.has('guest', 'person') && c.has('order')) return false
  return (
    c.legacy.includes('target') &&
    c.legacy.includes('amount') &&
    !c.facts.length &&
    !c.has(
      'deadline',
      'due',
      'attendance',
      'sum',
      'score',
      'cost',
      'quantity',
      'length',
      'duration',
      'threshold',
      'gap',
      'days',
      'goal',
      'freq',
      'wage',
      'perDay',
      'perMonth',
      'income'
    ) &&
    !/목표|달성|몇번|얼마|진도|먹은양|총량|누적|개수|최대|제한|기록|진척|채우|체크|시간|매일|쪽수|진행|관리|읽은책|습관|한도/.test(
      c.raw
    ) &&
    (c.has('aspiration') || /기분|느껴|느끼|느낀|생각이들/.test(c.raw))
  )
}

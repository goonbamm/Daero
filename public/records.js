// Infer a record shape, events, guards and readouts separately. All generated
// assignments run in the same bounded VM as a hand-written app.
const used = (key, numbers) => numbers.find((n) => n.kind === key)
const local = (ko) => (a, b) => (ko ? a : b)

// A scalar series can acquire a limit, a target, two directions, a time
// horizon, labels and/or statistics independently. History is the authority.
export function series({ flags, numbers, ko, bindings }) {
  const has = (k) => flags.has(k),
    tr = local(ko)
  const out = [],
    line = (s) => out.push(s)
  const show = (label, value) => line('show ' + label + ' = ' + value)
  const period = used('period', numbers)
  const given = numbers.filter(
    (n, i) => n !== period && !(i > 0 && has('unit') && n.value === 1 && n.kind === 'people')
  )
  const n = given[0]
  const unit = has('unit') || /^(?:번|잔|회|컵|cups?|times?|glasses|mugs?)$/.test(n?.unit)
  const money = has('money') || n?.kind === 'money'
  const limit = has('upper'),
    goal = has('target') && !limit
  const debt = has('debt')
  const track = (has('trend') || has('range')) && !has('balance')
  const both = has('debit')
  // A spending cap always includes an optional description. Late speech
  // often clarifies a category only after giving the amount.
  const note = has('note') || (money && limit && !unit)
  const bound = limit || goal
  const paced = goal && (has('pace') || has('timeBound') || period?.value > 1)
  if (given.length > 1 || (n && !bound && !both) || (period?.value > 1 && !paced)) return null
  if (bound && n?.value === 0) return null
  let suffix = n?.unit || n?.currency || ''
  if (!suffix && has('duration')) suffix = tr('분', 'minutes')
  if (suffix === '원' || (!suffix && money && ko)) suffix = '원'
  if (n?.kind === 'people') suffix = tr('명', 'people')
  const volume = /^(리터|liters?|litres?|l)$/i.test(suffix)
  if (volume) suffix = 'L'
  const units = suffix ? ' · ' + suffix : ''
  const suffixId = suffix && /^\p{L}+$/u.test(suffix) ? '_' + suffix : ''
  const cap = (limit ? tr('한도', 'Limit') : tr('목표', 'Target')) + suffixId
  const step = unit
    ? '1'
    : (debt
        ? tr('상환액', 'Payment')
        : money
          ? tr('금액', 'Amount')
          : track
            ? tr('측정값', 'Reading')
            : tr('수량', 'Amount')) + suffixId
  const start = debt ? tr('원금', 'Loan') : tr('초기값', 'Opening')
  const days =
    period && /주|week/.test(period.unit)
      ? tr('남은주', 'WeeksLeft')
      : period && /개월|달|month/.test(period.unit)
        ? tr('남은개월', 'MonthsLeft')
        : tr('남은일수', 'DaysLeft')
  const floor = tr('최소보유량', 'Minimum')
  const memo = has('duration') ? tr('작업', 'Task') : tr('내용', 'Note')
  if (bound && n) bindings.add(cap)
  if (paced && period) bindings.add(days)
  if (both && !unit && !bound && n) bindings.add(start)
  if (bound)
    line('num ' + cap + ' = ' + (n?.value ?? (money ? (ko ? 100000 : 100) : unit ? 5 : 10)))
  if (paced) line('num ' + days + ' = ' + (period?.value ?? 7))
  if (both && !unit)
    line('num ' + start + ' = ' + (bound ? 0 : (n?.value ?? (debt ? (ko ? 10000 : 100) : 0))))
  if (has('floor')) line('num ' + floor + ' = 1')
  if (!unit) line('num ' + step + ' = ' + (volume ? 0.25 : money && ko ? 1000 : 1))
  if (note) line('text ' + memo + ' = ""')
  line('state entries = []')
  line('let samples = ' + (note ? 'map(entries,it[0])' : 'entries'))
  line('let total = round(' + (both && !unit ? start + '+' : '') + 'sum(samples),8)')
  if (bound) line('let gap = round(' + cap + '-total,8)')
  const enough = ['len(entries)<256']
  if (!unit && (!track || has('duration'))) enough.push(step + '>0')
  if (bound) enough.push(cap + '>0')
  const record = (value) =>
    'entries = append(entries,' +
    (note ? '[' + value + ',trim(' + memo + ')]' : value) +
    ')' +
    (note ? '; ' + memo + ' = ""' : '')
  const press = (label, checks, change) =>
    line('button ' + label + ' if ' + [...enough, ...checks].join(' && ') + ' => ' + record(change))
  const incoming = both
    ? unit
      ? tr('입장', 'Enter')
      : tr('추가', 'Add')
    : money && goal
      ? tr('저축', 'Deposit')
      : money && limit
        ? tr('지출 기록', 'Spend')
        : tr('기록', 'Record')
  if (!debt) press(incoming, limit && has('hard') ? ['gap>=' + step] : [], step)
  if (both)
    press(
      debt ? tr('상환 기록', 'Repay') : unit ? tr('퇴장', 'Exit') : tr('사용', 'Use'),
      ['total>=' + step],
      '-' + step
    )
  if (debt) show(tr('상환 합계', 'Repaid') + units, '-sum(samples)')
  if (has('period') && !paced)
    line('button ' + tr('다음 기간', 'New period') + ' if len(entries)>0 => entries = []')
  if (!track || bound || both)
    show(
      (debt
        ? tr('잔여 원금', 'Outstanding')
        : both
          ? tr('현재', 'Balance')
          : limit
            ? tr('사용', 'Used')
            : goal
              ? tr('누적', 'Progress')
              : tr('합계', 'Total')) + units,
      'total'
    )
  if (bound) {
    show(tr(money ? '남은 금액' : unit ? '남은 수' : '남은 양', 'Remaining') + units, 'max(0,gap)')
    if (paced) {
      const pace =
        days === tr('남은일수', 'DaysLeft')
          ? tr('하루 필요량', 'Per day')
          : days === tr('남은주', 'WeeksLeft')
            ? tr('한 주 필요량', 'Per week')
            : tr('한 달 필요량', 'Per month')
      show(pace + units, days + ' > 0 ? ceil(max(0,gap)/' + days + ') : "—"')
      line(
        'alert ' + days + '<=0 => "' + tr('남은 기간을 확인하세요', 'Check remaining periods') + '"'
      )
    }
    line(
      'meter ' +
        (limit ? tr('한도 사용률', 'Used') : tr('달성률', 'Completed')) +
        ' = ' +
        cap +
        '>0 ? clamp(total/' +
        cap +
        ',0,1) : 0'
    )
    line(
      'alert gap' +
        (limit ? '==' : '<=') +
        '0 && ' +
        cap +
        '>0 => "' +
        (limit
          ? tr('한도에 도달했어요', 'Limit reached')
          : tr('목표에 도달했어요', 'Goal reached')) +
        '"'
    )
    if (limit) line('alert gap<0 => "' + tr('초과', 'Over by') + '  " + str(-gap)')
    line('alert ' + cap + '<=0 => "' + tr('양수를 입력하세요', 'Choose a positive limit') + '"')
  }
  if (has('floor'))
    line('alert total <= ' + floor + ' => "' + tr('보충이 필요해요', 'Time to restock') + '"')
  if (track) {
    show(tr('최근', 'Latest'), 'len(samples)>0 ? samples[-1] : "—"')
    show(tr('처음과 차이', 'Change'), 'len(samples)>1 ? round(samples[-1]-samples[0],8) : "—"')
    if (has('lower'))
      show(tr('단축', 'Improvement'), 'len(samples)>1 ? round(samples[0]-samples[-1],8) : "—"')
    for (const [key, label] of [
      ['min', tr('최소', 'Lowest')],
      ['max', tr('최대', 'Highest')],
    ])
      show(label, 'len(samples)>0 ? ' + key + '(samples) : "—"')
  }
  if (has('mean') || track)
    show(tr('평균', 'Mean'), 'len(samples)>0 ? round(mean(samples),4) : "—"')
  if (track || (!unit && !money)) line('chart ' + tr('변화', 'History') + ' = samples')
  if (note) {
    const other = tr('기타', 'Other')
    line(
      'list ' +
        tr('항목별 합계', 'Totals by label') +
        units +
        ' = sumBy(samples,map(entries,it[1]==""?"' +
        other +
        '":it[1]))'
    )
  }
  line(
    'list ' +
      tr('기록 · 눌러서 삭제', 'Entries · tap to delete') +
      ' = entries => entries = remove(entries,i)'
  )
  return out
}

// Name spans can seed an open collection. Additional rows remain editable.
// Do not interpret request punctuation as an entry or insert raw text in code.
function seeds(text) {
  const names = [...new Set(text.match(/[가-힣A-Za-z0-9]+팀/g) ?? [])]
  if (names.length >= 2) return names.slice(0, 16)
  const list = text.match(
    /(?:\b(?:for|between|among|with|are)|(?:후보|당번|대상|목록|이름|순서)(?:은|는|이|가)?\s*[:：]?)\s*((?:[\p{L}\d_-]{1,24}\s*[,，]\s*)+[\p{L}\d_-]{1,24}(?:\s+(?:and|or)\s+[\p{L}\d_-]{1,24})?)/iu
  )
  if (!list) return []
  return [
    ...new Set(
      list[1]
        .replace(/(?:순서야|중에서|중에|중|이야|야|입니다|로)$/, '')
        .split(/\s*[,，]\s*|\s+(?:and|or)\s+/i)
    ),
  ].slice(0, 16)
}
// "Based on time/contribution" changes the meaning of a division. In this
// case the population is an editable relation, not a fixed denominator.
export function weighted(text) {
  return (
    /배분|분배|정산|나누|나눠|나눌|나눴|나눠야|\b(?:split|share|apportion|divide|divvy|distribute|allocate|distributing|splitting|dividing)\b/i.test(
      text
    ) &&
    /비례|가중치|기여도|일한\s*만큼|(?:일한|근무|활동|참여)\s*시간.{0,8}(?:대로|따라|기준|만큼|맞춰)|\b(?:proportional(?:ly)?|weights?|in proportion|hours worked|(?:based on|according to|by)\b.{0,28}\b(?:hours?|time|how long|contributions?|points?|shifts?|effort))\b/i.test(
      text
    )
  )
}
export function collection({ flags, numbers, ko, text, bindings }) {
  const has = (k) => flags.has(k),
    tr = local(ko)
  const out = [],
    line = (s) => out.push(s)
  const name = has('votes') ? tr('후보', 'Candidate') : tr('이름', 'Name')
  const allocate = has('weighted')
  const pool = tr('총액', 'Pool')
  const second = allocate
    ? has('duration')
      ? tr('시간', 'Hours')
      : tr('가중치', 'Weight')
    : has('detail')
      ? tr('물건', 'Item')
      : has('share')
        ? tr('지불액', 'Paid')
        : ''
  const count = tr('그룹수', 'Groups')
  const prefilled = second ? [] : seeds(text)
  const counted =
    has('rotate') &&
    !second &&
    /몇\s*(?:번|회)|횟수|몇\s*차례|공평|각자\s*얼마나|\b(?:how many times|turn counts|tally)\b/i.test(
      text
    )
  const ballot = has('votes'),
    share = has('share'),
    paired = Boolean(second) || ballot || counted
  const groups = has('groups'),
    ordered = has('front') || has('rotate'),
    pairs = has('pair')
  if (allocate) {
    if (
      numbers.length > 1 ||
      numbers.some((n) => n.value <= 0 || (n.kind !== 'money' && (n.kind !== 'quantity' || n.unit)))
    )
      return null
    if (numbers.length) bindings.add(pool)
    line('num ' + pool + ' = ' + (numbers[0]?.value ?? 100))
  }
  if (
    !allocate &&
    numbers.some(
      (n) =>
        n.kind !== 'groups' &&
        n.value !== 1 &&
        n.kind !== 'period' &&
        !(pairs && n.value === 2 && /번|명/.test(n.unit))
    )
  )
    return null
  const quote = JSON.stringify
  if (groups && used('groups', numbers)) bindings.add(count)
  if (groups) line('num ' + count + ' = ' + (used('groups', numbers)?.value ?? 2))
  line('text ' + name + ' = ""')
  if (second)
    line(
      share || allocate ? 'num ' + second + ' = ' + (allocate ? 1 : 0) : 'text ' + second + ' = ""'
    )
  const records = ballot || counted ? prefilled.map((label) => [label, 0]) : prefilled
  line('state entries = ' + quote(records))
  if (pairs) line('state turns = -1')
  line('let names = ' + (paired ? 'map(entries,it[0])' : 'entries'))
  if (ballot || share || allocate) line('let scores = map(entries,it[1])')
  const value = 'trim(' + name + ')'
  const checks = ['len(entries)<256', value + '!=""']
  if (ballot || share || allocate || groups || pairs || has('draw') || has('rotate'))
    checks.push('!includes(names,' + value + ')')
  if (pairs) checks.push('len(entries)<32', value + '!="' + tr('휴식', 'Bye') + '"')
  if (allocate) checks.push(second + '>0', 'len(entries)<64')
  else if (second) checks.push(share ? second + '>=0' : 'trim(' + second + ')!=""')
  const cell = paired
    ? '[' +
      value +
      ',' +
      (ballot || counted ? '0' : share || allocate ? second : 'trim(' + second + ')') +
      ']'
    : value
  const reset =
    name + ' = ""' + (second ? '; ' + second + ' = ' + (allocate ? '1' : share ? '0' : '""') : '')
  const restart = pairs ? '; turns = -1' : ''
  line(
    'button ' +
      tr('추가', 'Add') +
      ' if ' +
      checks.join(' && ') +
      ' => entries = append(entries,' +
      cell +
      '); ' +
      reset +
      restart
  )
  if (has('front')) {
    line('state current = ""')
    line(
      'button ' +
        tr('다음 호출', 'Call next') +
        ' if len(entries)>0 => current = names[0]; entries = remove(entries,0)'
    )
  }
  if (has('rotate')) {
    // Carry the count with the participant. Insertions, removals and undo
    // must not transfer someone's earlier turns to their new neighbour.
    const completed = counted ? '[entries[0][0],entries[0][1]+1]' : 'entries[0]'
    line(
      'button ' +
        tr('다음 차례', 'Next turn') +
        ' if len(entries)>1 => entries = append(remove(entries,0),' +
        completed +
        ')'
    )
    if (counted) {
      line(
        'section ' +
          tr(
            '다음 차례로 넘기면 지금 담당한 사람의 횟수가 늘어요.',
            'Advance to count the current turn.'
          )
      )
      line(
        'table ' +
          tr('완료한 차례', 'Completed turns') +
          ' = ' +
          quote([name, tr('횟수', 'Count')]) +
          ',entries'
      )
    }
  }
  if (has('shuffle') || groups)
    line('button ' + tr('섞기', 'Shuffle') + ' if len(entries)>1 => entries = shuffle(entries)')
  if (has('draw')) {
    line('state selected = ""')
    line('button ' + tr('추첨', 'Draw') + ' if len(entries)>0 => selected = pick(names)')
    line('show ' + tr('선정', 'Selected') + ' = includes(names,selected) ? selected : "—"')
  }
  if (pairs) {
    // Circle method. Keep one pivot, rotate the other names and pair
    // opposite ends. An odd roster gets one bye per round.
    line('let roster = len(names)%2==0 ? names : append(names,"' + tr('휴식', 'Bye') + '")')
    line('let span = len(roster)-1')
    line('button ' + tr('다음 조합', 'Next round') + ' if len(names)>1 && turns+1<span => turns+=1')
    line('let order = turns<0 ? [] : [roster[0]]+map(range(span),roster[1+(i+turns)%span])')
    line('show ' + tr('회차', 'Round') + ' = turns+1')
    line('list ' + tr('짝', 'Partners') + ' = map(range(len(order)/2),[order[i],order[-1-i]])')
  }
  if (has('front')) line('show ' + tr('안내 중', 'Serving') + ' = current')
  if (ordered)
    line(
      'show ' +
        (has('rotate') ? tr('이번 차례', 'Current') : tr('다음', 'Next')) +
        ' = len(names)>0 ? names[0] : "—"'
    )
  if (allocate) {
    // Difference of rounded cumulative amounts conserves the rounded pool
    // exactly at the chosen precision. The row order breaks rounding ties.
    const digits = numbers[0]?.unit === '원' || numbers[0]?.currency === '₩' ? 0 : 2
    line('let units = sum(scores)')
    line(
      'let running = map(scores,round((sum(slice(scores,0,i+1))/units)*max(0,' +
        pool +
        '),' +
        digits +
        '))'
    )
    line('let amounts = map(running,round(it-(i==0?0:running[i-1]),' + digits + '))')
    line(
      'alert ' + pool + '<0 => "' + tr('총액은 0 이상이어야 해요', 'Enter a nonnegative pool') + '"'
    )
    line('show ' + tr('가중치 합계', 'Total weight') + ' = units')
    line('show ' + tr('배분 합계', 'Allocated') + ' = round(sum(amounts),' + digits + ')')
    line(
      'list ' +
        tr(
          '이름 · ' + second + ' · 배분액 · 눌러서 삭제',
          'Name · ' + second + ' · Share · tap to remove'
        ) +
        ' = map(entries,[it[0],it[1],amounts[i]]) => entries = remove(entries,i)'
    )
    return out
  }
  if (ballot) {
    const voteAt = (i) => 'entries = set(entries,' + i + ',[names[' + i + '],scores[' + i + ']+1])'
    for (const [i, label] of prefilled.entries()) {
      // Use literal identities after reordering or appending.
      const at = 'index(names,' + quote(label) + ')'
      line('button ' + tr('득표 ', 'Vote ') + label + ' if ' + at + '>=0 => ' + voteAt(at))
      line('show ' + label + ' = scores[' + at + ']')
    }
    line('show ' + tr('합계', 'Total') + ' = sum(scores)')
    line(
      'show ' +
        tr('선두', 'Leading') +
        ' = sum(scores)>0 ? join(map(filter(entries,it[1]==max(scores)),it[0]),", ") : "—"'
    )
    if (has('points'))
      line('show ' + tr('점수 차', 'Gap') + ' = len(scores)>1 ? max(scores)-min(scores) : 0')
    line('list ' + tr('누르면 한 표', 'Tap to vote') + ' = entries => ' + voteAt('i'))
    line('chart ' + tr('득표', 'Scores') + ' = scores')
  } else {
    if (share) {
      line('show ' + tr('총액', 'Total') + ' = sum(scores)')
      line('show ' + tr('한 명당', 'Each') + ' = mean(scores)')
      line(
        'list ' +
          tr('받을 돈 + · 낼 돈 −', 'Receive + · pay −') +
          ' = map(entries,[it[0],round(it[1]-mean(scores),2)])'
      )
    }
    if (groups) {
      line('list ' + tr('그룹', 'Teams') + ' = map(names,[1+i%max(1,floor(' + count + ')),it])')
    }
    if (!share)
      line(
        'show ' +
          (ordered
            ? tr('인원', 'People')
            : has('open')
              ? tr('남은 건수', 'Outstanding')
              : tr('항목 수', 'Count')) +
          ' = len(entries)'
      )
    line(
      'list ' +
        (has('open')
          ? tr('누르면 완료', 'Tap to complete')
          : tr('목록 · 눌러서 삭제', 'List · tap to remove')) +
        (counted ? ' = names' : ' = entries') +
        ' => entries = remove(entries,i)' +
        restart
    )
  }
  return out
}

// An individual binary resource (one seat, locker, day ...) can be tapped
// when the quantity has a spatial binding, while totals remain derived.
export function cells({ ko, numbers }) {
  const tr = local(ko)
  const rows = numbers.find((q) => /^(?:행|줄|rows?)$/.test(q.unit))
  const others = numbers.filter((q) => q !== rows && !/^(?:줄|행)당/.test(q.after.trim()))
  if (others.length !== 1) return null
  const extent = others[0].value,
    size = extent * (rows?.value ?? 1)
  const cols = rows ? extent : Math.min(8, Math.ceil(Math.sqrt(size)))
  if (
    !Number.isInteger(size) ||
    size < 1 ||
    size > 256 ||
    !Number.isInteger(cols) ||
    cols < 1 ||
    cols > 16
  )
    return null
  return [
    'state cells = repeat(0,' + size + ')',
    'grid ' +
      tr('눌러서 전환', 'Tap to toggle') +
      ' = ' +
      cols +
      ', cells => cells = set(cells,i,1-it)',
    'show ' + tr('남은 칸', 'Free') + ' = len(cells)-sum(cells)',
    'show ' + tr('사용 중', 'Used') + ' = sum(cells)',
    'meter ' + tr('비율', 'Filled') + ' = sum(cells)/len(cells)',
  ]
}

// Learn the requested statistic, infer the minimum observation needed for it.
export function binaryLog({ ko, text, numbers }) {
  if (
    numbers.some(
      (n) => n.value !== 2 || !/(?:outcomes|options|results|choices|가지|종류)/i.test(n.after)
    )
  )
    return null
  const tr = local(ko)
  const labels = /이길|승률|이긴|이기는|이겨|winning|wins?\b/i.test(text)
    ? [tr('승리', 'Win'), tr('패배', 'Loss')]
    : /통과|합격|pass/i.test(text)
      ? [tr('통과', 'Pass'), tr('실패', 'Fail')]
      : [tr('성공', 'Success'), tr('실패', 'Failure')]
  return [
    'state entries = []',
    ...labels.map(
      (s, i) => 'button ' + s + ' if len(entries)<256 => entries = append(entries,' + (1 - i) + ')'
    ),
    'show ' + tr('전체', 'Total') + ' = len(entries)',
    'show ' + labels[0] + ' = sum(entries)',
    'show ' + labels[1] + ' = len(entries)-sum(entries)',
    'show ' + labels[0] + ' % = len(entries)>0 ? mean(entries)*100 : "—"',
    'list ' +
      tr('기록 · 눌러서 삭제', 'Entries · tap to remove') +
      ' = map(entries,it ? "' +
      labels[0] +
      '" : "' +
      labels[1] +
      '") => entries = remove(entries,i)',
  ]
}

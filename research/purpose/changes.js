import { clean, includes, insist } from './exercise.js'

const who =
  /누구|사람|성명|이름|담당|참여|회원|당번|신청|참가|대여자|빌린|받은|사용자|보호자|고객|출석|방문자|결제자|낸사람|손님|이용자/
const what =
  /대상|할일|내용|일정|일거리|제목|물건|물품|품목|항목|업무|작업|행사|예약|수업|종류|제품|메모|이름|장비|활동|약속|상품|학습|준비물|식품|식재료|할것|대여품|할당/
const day =
  /날짜|일자|기한|마감|날$|소비|만료|까지|스케줄|예약일|일정일|방문일|활동일|기준일|기록일|납부일|반납일|예정일|행사일|출석일/
const clock = /시각|시간|몇시|시작|예약시/
const dateValues = ['2029-04-23', '2029-03-12', '2029-04-06']
const names = ['새봄', '태산', '유리', '하늘']
const things = ['초록별', '자홍빛', '보라꽃']
const money = /금액|원$|비용|돈|액수|가격|수입|지출액|지출$|저축액|적립액|낸돈|낸액수|지불/
const size = /수량|개수|재고|남은양|잔량|양$/
const limit = /한도|최소|목표|예산|액수제한|상한|하한|최대비용|기준|총액|보유|제한/
const score = /점수|평점|득점|중요|우선|만족|성적|평가|점$/
const lead = /선두|추천|가장|승자|결과|최|상위|위$|우선|선정|선택|당선|먼저|인기|우승|선발/
const done =
  /완료|끝|삭제|지우|확인|반납|회수|반환|준비|처리|체크|제외|사용|소비|해결|종료|돌려|상태|취소|제거|납부|완납|해제|마침/
const numberFields = (d, role, except = []) => d.field('number', role, false, except)
const dateField = (d) => d.field('date|text', day, d.fields('date').length === 1)
const timeField = (d) => d.field('time|text', clock, d.fields('time').length === 1)
const flag = (d) =>
  d.view().alerts.some((s) => /중복|겹|이미|두번|충돌|같은날|같은시간|등록된|기록된/.test(clean(s)))
const blocked = (d) => {
  const i = d.findAction(d.add)
  return flag(d) || (i >= 0 && !d.view().actions[i][1])
}
function pair(d, item, actor, date = null) {
  const owner = d.field('text', who, false, date != null ? [date] : [])
  const subject = d.field('text', what, true, [owner, date])
  d.set(owner, actor)
  d.set(subject, item)
}
function resolved(d, clear, remaining) {
  const row = d
    .view()
    .groups.flatMap((g) => g.rows)
    .filter((r) => includes(r, clear))
  insist(
    !row.length ||
      (row.some((r) => /완료|반납됨|끝남|납부완|✓|✔|☑|처리됨|챙김/.test(r.join(''))) &&
        !row.some((r) => /미완|미납|아직|미처리|진행중|대기|☐/.test(clean(r.join(''))))),
    'Not resolved'
  )
  insist(d.row(remaining), 'Resolving one entry lost another')
}

export function schedule(task, d) {
  if (task === 'countdown' || task === 'until') {
    const from = d.field('date|text', /기준|오늘|현재|시작|첫날/)
    const until = d.field(
      'date|text',
      /종료|목표|행사|마감|기한|끝|예정|도착|대상|만료|마지막/,
      true,
      [from]
    )
    const remaining = /남|잔여|일수|기간|차이|며칠|디데이|일$|d-day/i
    d.set(from, '2028-02-27')
    for (const [to, days] of [
      ['2028-03-02', 4],
      ['2028-04-01', 34],
      ['2028-02-27', 0],
    ]) {
      d.set(until, to)
      insist(d.has(remaining, days), 'Wrong number of calendar days')
    }
    return
  }
  if (task === 'appointment' || task === 'reservation') {
    const dt = dateField(d)
    const t = timeField(d)
    const title = d.field('text', what, true, [dt, t])
    function fill(i, j, h) {
      d.set(dt, dateValues[j])
      d.set(t, h)
      d.set(title, things[i])
    }
    fill(0, 0, '13:15')
    d.save()
    insist(d.row(things[0], dateValues[0], '13:15'), 'Missing appointment')
    fill(1, 0, '13:15')
    insist(blocked(d), 'Unnoticed scheduling conflict')
    fill(1, 0, '15:45')
    d.save()
    fill(2, 1, '13:15')
    d.save()
    insist(
      d.row(things[1], dateValues[0], '15:45') &&
        d.row(things[2], dateValues[1], '13:15') &&
        d.row(things[0], dateValues[0], '13:15'),
      'Wrong day or time'
    )
    return
  }
  if (task === 'datedOwner' || task === 'datedGuest') {
    const dt = dateField(d)
    for (let i = 0; i < 2; i++) {
      d.set(dt, dateValues[i])
      pair(d, things[i], names[i], dt)
      d.save()
    }
    for (let i = 0; i < 2; i++)
      insist(
        d.row(things[i], names[i], dateValues[i]) && !d.row(things[i], names[1 - i]),
        'Swapped assignment'
      )
    return
  }
  insist(
    [
      'useFirst',
      'eatFirst',
      'deadline',
      'payFirst',
      'upcoming',
      'returnFirst',
      'byTime',
      'classes',
    ].includes(task),
    'Unknown schedule'
  )
  const timed = task === 'byTime' || task === 'classes'
  const field = timed ? timeField(d) : dateField(d)
  const title = d.field('text', what, true, [field])
  const stamps = timed ? ['18:30', '08:45', '12:20'] : dateValues
  for (let i = 0; i < 3; i++) {
    d.set(title, things[i])
    d.set(field, stamps[i])
    d.save()
  }
  for (const [i, key] of things.entries()) insist(d.row(key, stamps[i]), 'Missing date or time')
  const order = [things[1], things[2], things[0]]
  insist(
    d.ordered(order) || d.has(/우선|먼저|다음|가장|임박|첫|빠른/, order[0]),
    'Late entries first'
  )
  if (!timed && task !== 'upcoming') {
    d.tap(order[0], done)
    resolved(d, order[0], order[1])
    insist(
      d.ordered(order.slice(1)) || d.has(/우선|먼저|다음|가장|임박|첫|빠른/, order[1]),
      'Stale priority'
    )
  }
}

export function management(task, d) {
  if (task === 'stock' || task === 'supplies') {
    const key = d.field('text', what, true)
    const n = numberFields(d, size)
    for (const [i, value] of [
      [0, 32],
      [1, 17],
      [0, -9],
      [1, 5],
    ]) {
      d.set(key, things[i])
      d.set(n, Math.abs(value))
      d.press(
        value < 0
          ? /출고|빼기|사용|지출|차감|소진|반출|감소/
          : /입고|추가|채우기|보충|증가|더하기|구입/
      )
    }
    insist(d.row(things[0], 23) && d.row(things[1], 22), 'Incorrect independent balances')
    return
  }
  if (['loan', 'issued', 'assigned', 'delegated'].includes(task)) {
    for (let i = 0; i < 2; i++) {
      pair(d, things[i], names[i])
      d.save()
    }
    insist(
      d.row(things[0], names[0]) && d.row(things[1], names[1]) && !d.row(things[0], names[1]),
      'Unlinked entries'
    )
    d.tap(things[0], done)
    resolved(d, things[0], things[1])
    insist(d.row(things[1], names[1]), 'Lost other assignee')
    return
  }
  if (task === 'attendance' || task === 'once') {
    const dt = dateField(d)
    const owner = d.field('text', who, true, [dt])
    function fill(actor, date) {
      d.set(dt, date)
      d.set(owner, actor)
      for (const f of d.fields('text')) if (f !== owner && f !== dt) d.set(f, things[0])
    }
    fill(names[0], dateValues[0])
    d.save()
    insist(d.row(dateValues[0], names[0]), 'No witness')
    fill(task === 'once' ? names[1] : names[0], dateValues[0])
    insist(blocked(d), 'Duplicate allowed without warning')
    fill(names[1], task === 'once' ? dateValues[1] : dateValues[0])
    d.save()
    fill(names[0], dateValues[2])
    d.save()
    insist(
      d.row(names[1], task === 'once' ? dateValues[1] : dateValues[0]) &&
        d.row(names[0], dateValues[2]) &&
        d.row(names[0], dateValues[0]),
      'Unrelated entry blocked or lost'
    )
    return
  }
  if (task === 'wallet' || task === 'fund') {
    const goal = numberFields(d, limit)
    const value = numberFields(d, money, [goal])
    d.set(goal, 54000)
    for (const [i, n] of [13000, 8000].entries()) {
      d.set(value, n)
      for (const f of d.fields('text')) d.set(f, things[i])
      d.save()
      insist(
        d.has(/잔액|남|부족|차이|여유|잔여|가능|더필요/, i === 0 ? 41000 : 33000),
        'Wrong remaining amount'
      )
    }
    return
  }
  if (task === 'reconcile') {
    const owner = d.field('text', who, true)
    const amount = numberFields(d, money)
    const register = d.findAction(/참여자|참가자|인원추가|사람추가|이름추가|멤버|회원추가/)
    if (register >= 0)
      for (const key of names.slice(0, 3)) {
        d.set(owner, key)
        d.press(/참여자|참가자|인원추가|사람추가|이름추가|멤버|회원추가/)
      }
    for (const [i, n] of [
      [0, 33000],
      [1, 15000],
      [2, 9000],
      [2, 6000],
    ]) {
      d.set(owner, names[i])
      d.set(amount, n)
      for (const f of d.fields('text')) if (f !== owner) d.set(f, things[i])
      d.press(/결제|지출|비용|금액|기록|정산추가/)
      if (i === 2) {
        const net = n === 9000 ? [14000, -4000, -10000] : [12000, -6000, -6000]
        insist(
          net.every((v, j) => d.row(names[j], v)),
          'Incorrect balances or redistribution'
        )
      }
    }
    return
  }
  if (task === 'where') {
    const location = d.field('text', /장소|위치|보관함|어디|공간|보관처|칸/)
    const key = d.field('text', what, true, [location])
    for (let i = 0; i < 2; i++) {
      d.set(key, things[i])
      d.set(location, ['다락방', '복도'][i])
      d.save()
    }
    insist(
      d.row(things[0], '다락방') && d.row(things[1], '복도') && !d.row(things[0], '복도'),
      'Wrong locations'
    )
    return
  }
  insist(['dues', 'pack'].includes(task), 'Unknown management task')
  const key = d.field('text', task === 'dues' ? who : what, true)
  for (const value of names.slice(0, 2)) {
    d.set(key, value)
    d.save()
  }
  insist(d.row(names[0]) && d.row(names[1]), 'Missing commitment')
  d.tap(names[1], done)
  resolved(d, names[1], names[0])
}

export function decision(task, d) {
  if (task === 'pickUnder' || task === 'fastUnder') {
    const cap = numberFields(d, limit)
    const name = d.field('text', what, true)
    const price = numberFields(d, money, [cap])
    const value = numberFields(d, task === 'pickUnder' ? score : /시간|분|초|기간/, [cap, price])
    d.set(cap, 42000)
    for (const [i, p] of [53000, 34000, 21000].entries()) {
      d.set(name, things[i])
      d.set(price, p)
      d.set(value, (task === 'pickUnder' ? [98, 78, 52] : [12, 27, 32])[i])
      d.save()
    }
    for (const [i, c] of [
      [1, 42000],
      [2, 24000],
      [0, 57000],
    ]) {
      d.set(cap, c)
      insist(
        d.has(lead, things[i]) || d.ordered([things[i]], /결과|예산|후보|순위|추천/),
        'Constraint ignored'
      )
    }
    return
  }
  if (task === 'priority' || task === 'restock') {
    const name = d.field('text', what, true)
    const refill = task === 'restock'
    const bound = refill ? numberFields(d, limit) : null
    const value = numberFields(d, refill ? size : score, [bound])
    if (refill) d.set(bound, 5)
    for (const [i, v] of [5, 8, 3].entries()) {
      d.set(name, things[i])
      d.set(value, v)
      d.save()
    }
    if (refill) {
      for (const [k, expected] of [
        [5, [2]],
        [7, [0, 2]],
      ]) {
        d.set(bound, k)
        insist(
          d
            .view()
            .groups.some(
              (g) =>
                g.rows.length === expected.length &&
                expected.every((i) => g.rows.some((r) => includes(r, things[i])))
            ),
          'Incorrect threshold filter'
        )
      }
    } else {
      insist(
        d.has(lead, things[1]) || d.ordered([things[1], things[0], things[2]]),
        'Wrong priority'
      )
      d.tap(things[1], done)
      resolved(d, things[1], things[0])
      insist(d.has(lead, things[0]) || d.ordered([things[0], things[2]]), 'Wrong next priority')
    }
    return
  }
  const id = d.field('text', who, true)
  for (const v of names) {
    d.set(id, v)
    d.save()
  }
  if (task === 'vote' || task === 'poll') {
    for (const n of [0, 1, 0, 1, 1]) {
      d.tap(names[n], /표|투표|선택|지지|득표/)
    }
    insist(d.has(lead, names[1]) && d.row(names[0], 2) && d.row(names[1], 3), 'Uncounted vote')
    for (const n of [0, 0]) d.tap(names[n], /표|투표|선택|지지|득표/)
    insist(d.has(lead, names[0]) && d.row(names[0], 4), 'Failed to change leader')
    return
  }
  if (task === 'draw' || task === 'lot') {
    const eligible = new Set(names)
    for (let i = 0; i < 2; i++) {
      d.press(/뽑|선정|추첨|선택|랜덤|제비|당첨/)
      const pick = d.outputs(/당첨|선택|선정|추첨|결과|뽑|당선/).map(([, v]) => v)
      insist(pick.length === 1 && eligible.has(pick[0]), 'Not an eligible participant')
      if (!i) {
        if (d.slot(pick[0], done)) d.tap(pick[0], done)
        insist(!d.row(pick[0]), 'Unable to exclude prior winner')
        eligible.delete(pick[0])
      }
    }
    return
  }
  if (task === 'turn' || task === 'rotation') {
    const order = []
    for (let i = 0; i < 5; i++) {
      const v = d.outputs(/차례|순서|담당|당번|이번|현재/).find(([, v]) => names.includes(v))
      insist(v, 'No assignee')
      order.push(v[1])
      if (i < 4) d.press(/다음|넘기|교대|바꾸|순환/)
    }
    insist(new Set(order.slice(0, 4)).size === 4 && order[0] === order[4], 'Unfair rotation')
    return
  }
  insist(['pairs', 'partners'].includes(task), 'Unknown decision')
  const seen = new Set()
  for (let round = 0; round < 2; round++) {
    d.press(/짝|다음|조합|한조|팀|매칭/)
    const pairs = d
      .view()
      .groups.find(
        (g) =>
          g.rows.length === 2 &&
          g.rows.every((r) => names.filter((n) => includes(r, n)).length === 2)
      )
    insist(pairs && names.every((n) => pairs.rows.some((r) => includes(r, n))), 'Bad pairing')
    for (const r of pairs.rows) {
      const k = names.filter((n) => includes(r, n)).join()
      insist(!seen.has(k), 'Repeated partner')
      seen.add(k)
    }
  }
}

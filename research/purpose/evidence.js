// Independent negative-only review of the **original** screen, before
// exercise() enters its own numbers. These annotations were written after
// inspecting the four studies. They are never imported by a product path,
// a model instruction, a training script or a timing driver.
import { clean } from './exercise.js'
import { misplacedTime } from './inspection.js'
import { check } from './diagnose.js'

const page = [/하루|매일|일일/, 1, '하루 독서량']
const seat = [/정원|한번|회당|차량당|탑승가능/, 1, '한 번에 옮길 인원']
const fund = [/목표|한도/, 1000000, '목표 금액']
const guest = [/참석|참가|참여|방문자|손님|오는사람/, null, '참석자']
const expected = {
  f01: [seat, [/전체|총인원|이동인원/, 5, '전체 인원']],
  f07: [page],
  f27: [[/예산|한도/, 1000000, '지출 한도']],
  f34: [
    [/날짜|일자|기록일/, null, '날짜'],
    [/시간(?!분|초)/, null, '시간 단위 소요 시간'],
  ],
  s13: [[/지출|결제|비용|금액|소비|외식비/, null, '지출']],
  s17: [[/수량|개수|주문량/, 3, '주문 개수']],
  s27: [[/상자당|박스당|한상자|한박스/, 1, '한 상자에 넣는 개수']],
  s28: [fund, [/저축액|납입액|추가액|입금액/, 100000, '월 저축액']],
  s29: [guest],
  s37: [fund],
  t06: [fund, [/저축액|납입액|추가액|입금액/, 1000000, '월 저축액']],
  t07: [[/활동|항목|분류/, null, '활동 분류']],
  t15: [page],
  t32: [seat],
  v09: [[/예산|한도/, 1000, '추정 예산']],
  v12: [page],
  v17: [[/예산|한도|상한|최대비용/, 10000, '가격 상한']],
  v22: [
    [/(?:한번|인분당|필요량|재료량당).*병/, 1, '한 인분에 필요한 병 수'],
    [/남은.*병|재고.*병/, null, '남은 병 수'],
  ],
  v29: [
    [/시속|속도.*km/, 20, '시속'],
    [/시간.*(?:h|시간)$|^이동시간$/, 1, '이동 시간'],
  ],
  v30: [guest],
  v34: [[/항목|분류|종류|카테고리/, null, '지출 항목']],
}

export function screenIssue(id, trace, source) {
  const first = trace?.[0]
  if (!first) return '첫 화면 기록이 없다.'
  for (const [pattern, value, label] of expected[id] ?? []) {
    const found = first.fields.filter(([name]) => pattern.test(clean(name)))
    if (found.length !== 1) return label + ' 입력란을 첫 화면에서 구별할 수 없다.'
    const [, kind, initial] = found[0]
    if (value !== null && (!['number', 'range'].includes(kind) || Number(initial) !== value))
      return label + '의 첫 값이 ' + value + '이어야 하는데 ' + initial + '로 시작했다.'
  }
  if (id === 'v09' && !/^section .*(?:대략|추정|가정|금액을 확인)/m.test(source ?? ''))
    return '모호한 금액에 관한 추정 안내가 없다.'
  if (id === 't36' && !first.groups.some((g) => /중복|반복/.test(g.name)))
    return '반복 횟수를 확인할 수 없다.'
  if (id === 's08') {
    // Removing a payer may shrink a list without recording payment.
    const last = trace.at(-1)?.[1]
    const payer = trace
      .slice(1)
      .filter(([[op]]) => op === 'set')
      .at(-1)?.[0][2]
    if (
      !payer ||
      !last?.groups.some(
        (g) =>
          !/(미납|미완료)/.test(g.name) &&
          g.rows.some(
            (row) =>
              row.join('').includes(payer) &&
              (/납부완료|납부함|지불함|입금됨|낸사람|^완료/.test(clean(g.name)) ||
                /✓|✔|☑|납부완/.test(row.join('')))
          )
      )
    )
      return '납부한 회원을 확인할 수 없다.'
  }
  if (id === 'v26') {
    // Check each advance against the previous assignee. A constant column
    // of ones could otherwise pass the end of a four-turn cycle.
    let prior = first
    const done = new Set()
    for (const [[op, i], now] of trace.slice(1)) {
      if (op === 'press' && /다음|넘기|교대|바꾸|순환/.test(prior.actions[i][0])) {
        const name = prior.outputs.find(([k]) => /차례|순서|담당|당번|이번|현재/.test(k))?.[1]
        if (!name || done.has(name)) return '직전 담당자를 확인할 수 없다.'
        done.add(name)
        const table = now.groups.find((g) =>
          g.labels.some((s) => /횟수|건수|차례수/.test(clean(s)))
        )
        if (
          !table ||
          table.rows.length !== 4 ||
          new Set(table.rows.map((r) => r[0])).size !== 4 ||
          !table.rows.some((r) => r[0] === name) ||
          table.rows.some((r) => Number(r[1]) !== Number(done.has(r[0])))
        )
          return '완료 횟수가 실제 담당자와 다르다.'
      }
      prior = now
    }
    if (done.size !== 4) return '네 사람에게 한 번씩 돌아간 기록이 없다.'
  }
  return null
}

export function evidenceIssue(goal, log) {
  if (!log.passed) return null
  const time = misplacedTime(log)
  if (time) return '자동 추가 검사에서 ' + time.label + ' 칸에 날짜나 시각을 적었다.'
  const { id } = goal
  if (!Object.hasOwn(expected, id) && !['s08', 't36', 'v26'].includes(id)) return null
  const issue = screenIssue(id, log.probes?.at(-1)?.trace, log.source)
  if (issue) return issue
  // The final export can have different defaults from the first actionable
  // program. Exercise that separate initial state too.
  const exported = check(goal, log.source)
  if (!exported.passed) return '내보낸 앱을 다시 실행하니 조작이 실패했다.'
  const changed = screenIssue(id, exported.trace, log.source)
  return changed ? '저장한 앱에서 ' + changed : null
}

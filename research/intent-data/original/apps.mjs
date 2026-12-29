// Reference programs for the explicit follow-up wishes. These are authored
// directly for the existing VM, and are never used as a planner at runtime.
import { createMachine } from '../../../public/program.js'
import assert from 'node:assert/strict'
const initial = { text: '""', date: '""', time: '"00:00"', num: '0', check: 'false' }
const table = 'table 결과 = @header, '
const whole = (s) => s + '>=0 && floor(' + s + ')==' + s
const yes = 'true'
const patterns = {
  a01: {
    keys: [0],
    guard:
      'dayNumber(넣은_날)<=dayNumber(확인일) && count(기록,it[0]!=trim(음식) && dayNumber(it[1])>dayNumber(확인일))==0',
    body: table + 'map(기록,[it[0],dayNumber(최근[2])-dayNumber(it[1])])',
  },
  a06: { last: true, body: table + '기록' },
  a07: {
    guard: '지속_분>=0',
    body: `let 합 = sumBy(map(기록,it[1]),map(기록,it[0]))
table 결과 = @header, map(합,[it[0],it[1]/60])`,
  },
  a10: {
    last: true,
    guard: whole('첫_소매_단') + ' && ' + whole('뜬_단'),
    body: 'show 결과 = len(기록)?max(0,최근[0]-최근[1]):0',
  },
  b16: { keys: [0], body: table + 'map(filter(기록,!it[2]),[it[0],it[1]])' },
  b17: {
    guard: '창_너비_cm>0 && 글자_폭_cm>0 && 글자_간격_cm>=0',
    body: `let 폭 = map(기록,it[3])
let 틈 = len(기록)?최근[1]:0
let 여백 = len(기록)?(최근[0]-sum(폭)-(len(폭)-1)*틈)/2:0
table 결과 = @header, 여백<0?[]:map(기록,[i+1,it[2],여백+sum(slice(폭,0,i))+틈*i])
alert 여백<0 => "문구가 창보다 넓습니다. 간격이나 글자 폭을 확인하세요."`,
  },
  b25: { keys: [0, 1], body: table + 'map(기록,[it[0],it[1],it[3]?"건너뜀":"청소함",it[2]])' },
  b32: {
    last: true,
    guard:
      '대야_리터>0 && 채우는_초>0 && 대기_초>=0 && ' +
      whole('하루_횟수') +
      ' && ' +
      whole('한달_일수') +
      ' && 한달_일수>=28 && 한달_일수<=31',
    body: 'show 결과 = len(기록)?최근[0]/최근[1]*최근[2]*최근[3]*최근[4]:0',
  },
  c07: { keys: [0], body: 'list 결과 = map(filter(기록,!it[1]),it[0])' },
  c11: {
    keys: [0],
    body: `show 결과 = count(기록,!it[3] && slice(it[1],0,7)==slice(최근[4],0,7))
table 보강 연결 = ["결석 번호","결석일","보강 예정일","상태"], map(기록,[it[0],it[1],it[2],it[3]?"완료":"대기"])`,
  },
  c18: {
    last: true,
    guard: '낱개_가격_원>=0 && 낱개_무게_g>0 && 대용량_가격_원>=0 && 대용량_무게_g>0',
    body:
      table +
      'len(기록)?[["2+1",200*최근[0]/(3*최근[1]),2*최근[0]],["대용량",100*최근[2]/최근[3],최근[2]]]:[]',
  },
  c27: {
    keys: [0, 1, 2],
    guard: whole('권') + ' && 권>=1',
    body: table + 'map(기록,[it[0],it[1],it[2],it[3]?"대여 중":"보관 중"])',
  },
  d01: { keys: [0, 1], body: table + 'map(filter(기록,!it[2]),[it[0],it[1]])' },
  d02: {
    guard:
      whole('출근_요일') +
      ' && 출근_요일<=7 && ' +
      whole('수면_시간') +
      ' && 수면_시간<=24 && 출근!=퇴근',
    body: `let 시작과길이 = map(기록,[(it[0]-1)*1440+minuteNumber(it[1]),(1440+minuteNumber(it[2])-minuteNumber(it[1]))%1440+it[3]*60])
let 근무 = orderBy(append(map(시작과길이,[max(0,it[0]),clamp(it[0]+it[1],0,10080)]),[10080,10080]),0,false)
let 후보 = map(근무,[reduce(slice(근무,0,i),0,max(acc,it[1])),it[0]])
let 가능 = filter(후보,it[1]>it[0])
let 요일명 = ["월","화","수","목","금","토","일","다음 월"]
table 결과 = @header, len(기록)?map(가능,[요일명[floor(it[0]/1440)]+" "+clockText(it[0]),요일명[floor(it[1]/1440)]+" "+clockText(it[1])]):[]`,
  },
  d03: {
    keys: [0],
    guard: whole('개수') + ' && 개수>0',
    body: table + 'map(filter(기록,it[1]!=최근[3]),[it[0],it[1],it[2]])',
  },
  d07: {
    guard: ['시작_시', '시작_분', '시작_초', '표시_시', '표시_분', '표시_초']
      .map((key, i) => whole(key) + ' && ' + key + '<' + (i % 3 === 0 ? 24 : 60))
      .join(' && '),
    body: `let 위치 = map(기록,(86400+3600*(it[3]-it[0])+60*(it[4]-it[1])+it[5]-it[2])%86400)
table 결과 = @header, map(위치,[i+1,floor(it/60),it%60])`,
  },
}
export function buildOriginal(example) {
  const { id, fields, headers, title } = example
  const { guard = yes, body, keys, last } = patterns[id]
  const names = fields.map((s) => s.split(' ')[1])
  const nonempty = fields.flatMap((s, i) =>
    s.startsWith('text ') || s.startsWith('date ') || s.startsWith('time ')
      ? ['trim(' + names[i] + ')!=""']
      : []
  )
  const row =
    '[' +
    fields.map((s, i) => (s.startsWith('text ') ? 'trim(' + names[i] + ')' : names[i])).join(',') +
    ']'
  const steps = [
    'app ' + title,
    ...fields.map((s) => s + ' = ' + initial[s.split(' ')[0]]),
    'state 기록 = []',
    'state 최근 = []',
  ]
  let update = last ? '[최근]' : 'append(기록,최근)'
  if (keys) {
    const predicate = keys.map((i) => 'it[' + i + ']==최근[' + i + ']').join(' && ')
    steps.push('let 기존 = find(기록,' + predicate + ')')
    update = '기존<0?append(기록,최근):set(기록,기존,최근)'
  }
  const submit = last || keys ? '저장' : '추가'
  const ok = [...nonempty, guard].join(' && ')
  steps.push('button ' + submit + ' if ' + ok + ' => 최근 = ' + row + '; 기록 = ' + update)
  if (id === 'a10')
    steps.push(
      'button 한 단 더 if ' + ok + ' => 뜬_단 = 뜬_단+1; 최근 = ' + row + '; 기록 = [최근]'
    )
  // Settings apply to every row and survive deletion of an individual row.
  if (id === 'a01')
    steps.push(
      'button 확인일 변경 if len(기록)>0 && 확인일!="" && count(기록,dayNumber(it[1])>dayNumber(확인일))==0 => 최근 = set(최근,2,확인일)',
      'show 조회 기준일 = len(기록)?최근[2]:""'
    )
  if (id === 'b17')
    steps.push(
      'button 너비와 간격 변경 if len(기록)>0 && 창_너비_cm>0 && 글자_간격_cm>=0 => 최근 = set(set(최근,0,창_너비_cm),1,글자_간격_cm)',
      'show 창 너비와 간격 (cm) = len(기록)?최근[0]+" / "+최근[1]:""'
    )
  if (id === 'c11')
    steps.push(
      'button 조회월 변경 if len(기록)>0 && 조회월_기준일!="" => 최근 = set(최근,4,조회월_기준일)',
      'show 조회월 = len(기록)?slice(최근[4],0,7):""'
    )
  if (id === 'd03')
    steps.push(
      'button 목적지 변경 if len(기록)>0 && trim(갈_곳)!="" => 최근 = set(최근,3,trim(갈_곳))',
      'show 목적지 = len(기록)?최근[3]:""'
    )
  steps.push(body.replace('@header', JSON.stringify(headers)))
  if (!last) steps.push('list 삭제 = 기록 => 기록 = remove(기록,i)')
  const source = steps.join('\n')
  const first = createMachine(source)
  const result = first.view.find((v) => v.label === '결과')
  assert(result)
  if (headers.length > 1) assert.deepEqual(result.headers, headers)
  return { id, submit, names, source }
}

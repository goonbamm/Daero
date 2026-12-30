// Local actions have their own evidence (a button, a draw, a queue, etc.).
// A quantity or a list noun by itself is not enough to claim a record query.
import { quantities } from '../../public/ground.js'
import { valid } from '../../public/schema.js'

const app = (title, ...lines) => [
  { type: 'program', source: ['app ' + title, ...lines.flat()].filter(Boolean).join('\n') },
]

function timer(s, facts) {
  if (/자동|반복|알림|스톱워치|세트|마다/.test(s)) return null
  const parts = facts.filter((f) => f.kind === 'duration')
  if (!parts.length) return null
  const times = []
  let previous
  for (const { value, unit, before } of parts) {
    const scale = { 시간: 3600, 분: 60, 초: 1 }[unit]
    if (scale < previous && /(?:시간|분)\s*$/.test(before)) times[times.length - 1] += value * scale
    else times.push(value * scale)
    previous = scale
  }
  if (times.length > 2 || (times.length === 2 && !/휴식|쉬|휴게/.test(s))) return null
  if (
    times.length === 2 &&
    (/휴식|휴게/.test(parts[0].before) ||
      (!/집중|공부|작업|운동/.test(parts[0].before) &&
        /^(?:시간|분|초)(?:간)?(?:휴식|쉬|휴게)/.test(parts[0].after.replace(/\s/g, ''))))
  )
    times.reverse()
  const [seconds, rest = 300] = times
  return [{ type: 'timer', seconds, rest }]
}

// Only copy explicit enumerations. Keep all strings inside JSON literals.
function seed(text) {
  const list = text.match(/[\p{L}\d_-]+(?:\s*[,、·]\s*[\p{L}\d_-]+)+/u)?.[0]
  if (!list) return []
  const items = list.replace(/(?:중에서|중에|으로만|이랑|를|을)$/, '').split(/\s*[,、·]\s*/)
  if (
    items.some(
      (v) =>
        !v ||
        v.length > 48 ||
        /입력|삭제|추가|완료|정렬|등록|표시|취소|최대|중복|제한|하고$|\d+(?:원|명|개)/.test(v)
    )
  )
    return []
  return [...new Set(items)]
}

function collection(text, s, facts, mode) {
  const items = seed(text)
  const limit = facts.find(
    (q) =>
      /^(명|인|개|자리|석|팀|권|칸)$/.test(q.unit) &&
      (/최대|정원|선착순|한도|제한/.test(q.before.slice(-8)) ||
        /^(?:명|인|개|자리|석|팀|권|칸)\s*(?:만|까지|이하|제한)/.test(q.after))
  )?.value
  const cap = limit ?? 100
  if (!Number.isInteger(cap) || cap < 1 || cap > 100 || items.length > Math.min(cap, 20))
    return null
  const choose = mode === 'draw' || mode === 'teams'
  const toggle = mode === 'tasks' || mode === 'attendance'
  const votes = mode === 'votes'
  const queue = mode === 'queue'
  const unit = /이름|사람|명단|인원|신청|출석|참가|학생|명씩/.test(s)
    ? '이름'
    : choose || votes
      ? '후보'
      : '항목'
  const title = {
    draw: '무작위 추첨',
    teams: '무작위 팀 편성',
    tasks: '할 일',
    attendance: '출석부',
    votes: '투표',
    queue: '대기 순서',
    roster: '명단',
  }[mode]
  const lines = [
    'state 목록 = ' + JSON.stringify(items),
    'let 전체 = len(목록)',
    toggle && 'state 표시 = []',
    votes && 'state 득표 = repeat(0,전체)',
    choose && 'state 결과 = []',
    'text ' + unit + ' = ""',
    'let 입력 = trim(' + unit + ')',
    'let 중복 = includes(목록,입력)',
    'button 추가 if 입력!="" && !중복 && len(입력)<=80 && 전체<' +
      cap +
      ' => 목록=append(목록,입력); ' +
      unit +
      '=""' +
      (votes ? '; 득표=append(득표,0)' : '') +
      (choose ? '; 결과=[]' : ''),
    'alert 중복 => "이미 목록에 있어요"',
    'alert len(입력)>80 => "80자까지 입력하세요"',
    'alert 전체>=' + cap + ' => "최대 ' + cap + '개까지 추가할 수 있어요"',
    'show 전체 = 전체',
    limit && 'show 남은 자리 = ' + cap + '-전체',
  ]
  let remove = '목록=remove(목록,i)'
  if (toggle) {
    const label = mode === 'tasks' ? '완료' : '출석'
    const left = mode === 'tasks' ? '남은 일' : '미출석'
    lines.push(
      'show ' + label + ' = len(표시)',
      'show ' + left + ' = 전체-len(표시)',
      'meter ' + (mode === 'tasks' ? '완료율' : '출석률') + ' = 전체 ? len(표시)/전체 : 0',
      'list 눌러서 ' +
        label +
        ' 전환 = map(목록,(includes(표시,it)?"✓ ":"○ ")+it) => 표시=includes(표시,목록[i])?remove(표시,index(표시,목록[i])):append(표시,목록[i])',
      'button 표시 해제 if len(표시)>0 => 표시=[]',
      mode === 'tasks' &&
        'button 완료한 일 삭제 if len(표시)>0 => 목록=filter(목록,!includes(표시,it)); 표시=[]'
    )
    remove = '표시=includes(표시,it)?remove(표시,index(표시,it)):표시; ' + remove
  } else if (votes) {
    lines.push(
      'list 한 표 추가 = map(목록,it+" · "+득표[i]+"표") => 득표=set(득표,i,득표[i]+1)',
      'show 총 투표 수 = sum(득표)',
      'let 최고 = 전체 ? max(득표) : 0',
      'list 최다 득표 = 최고?filter(목록,득표[i]==최고):[]',
      'button 투표 초기화 if sum(득표)>0 => 득표=repeat(0,전체)'
    )
    remove += '; 득표=remove(득표,i)'
  } else if (queue) {
    lines.push(
      'state 호출 = ""',
      'button 다음 호출 if 전체>0 => 호출=목록[0]; 목록=slice(목록,1)',
      'show 현재 호출 = 호출',
      'show 다음 순서 = 목록[0]'
    )
  } else if (choose) {
    const n = facts.findLast(
      (q) =>
        ['명', '개', '인', '팀', '조'].includes(q.unit) && !/^(?:명|개|인|팀|조)\s*중/.test(q.after)
    )
    if (mode === 'teams') {
      const size = /(?:명|인)씩/.test(s)
      const count = facts.find((q) =>
        size ? q.kind === 'people' && /씩/.test(q.after.slice(0, 4)) : q.kind === 'groups'
      )
      const field = size ? '팀당_인원' : '팀_수'
      lines.push(
        'num ' + field + ' = ' + (count?.value ?? 2),
        'state 편성 = 0',
        `button 팀 나누기 if ${field}>0 && ${field}<=전체 && floor(${field})==${field} => 편성=${field}; 결과=shuffle(목록)`,
        'table 편성 결과 = ["팀","이름"],map(결과,[' +
          (size ? 'floor(i/편성)' : 'i%편성') +
          '+1,it])'
      )
    } else if (/순서|셔플|섞어|섞고/.test(s)) {
      lines.push('button 순서 섞기 if 전체>0 => 결과=shuffle(목록)', 'list 순서 = 결과')
    } else {
      const exclude = /중복없이|중복제외|다시.*안|한번뽑|제외|빠지|빼고/.test(s)
      lines.push(
        'num 추첨_수 = ' + (n?.value ?? 1),
        'state 당첨 = []',
        'let 대상 = ' + (exclude ? 'filter(목록,!includes(당첨,it))' : '목록'),
        'button 뽑기 if 추첨_수>0 && floor(추첨_수)==추첨_수 && 추첨_수<=len(대상) => 결과=slice(shuffle(대상),0,추첨_수)' +
          (exclude ? '; 당첨=당첨+결과' : ''),
        'list 추첨 결과 = 결과',
        exclude && 'list 누적 당첨 = 당첨',
        exclude && 'button 다시 시작 if len(당첨)>0 => 당첨=[]; 결과=[]'
      )
      if (exclude) remove += '; 당첨=filter(당첨,includes(목록,it))'
    }
    remove += '; 결과=[]'
  }
  lines.push('list ' + (queue ? '대기열' : '목록') + ' · 눌러서 삭제 = 목록 => ' + remove)
  return app(title, lines)
}

function lottery(s, facts) {
  const bounds = s.match(/(\d+)(?:부터|~|에서|와|과|-)(\d+)/)
  const dice = s.includes('주사위')
  const count = facts.findLast((q) => q.unit === '개')?.value ?? 1
  if (!Number.isInteger(count) || count < 1 || count > 100 || /-\d+부터/.test(s)) return null
  if (bounds && (+bounds[2] - +bounds[1] >= 256 || +bounds[2] - +bounds[1] + 1 < count)) return null
  return app(
    dice ? '주사위' : '숫자 추첨',
    'num 시작 = ' + (bounds?.[1] ?? 1),
    'num 끝 = ' + (bounds?.[2] ?? (dice ? 6 : 10)),
    'num 개수 = ' + count,
    'state 결과 = []',
    'let 정수 = floor(시작)==시작 && floor(끝)==끝 && floor(개수)==개수',
    'let 범위 = 끝-시작+1',
    'let 가능 = 정수 && 개수>=1 && 개수<=100 && 범위>=1' +
      (dice ? '' : ' && 범위<=256 && 개수<=범위'),
    dice
      ? 'button 굴리기 if 가능 => 결과=map(range(개수),시작+floor(random()*범위))'
      : 'button 뽑기 if 가능 => 결과=map(slice(shuffle(range(범위)),0,개수),시작+it)',
    'list 결과 = 결과',
    dice && 'show 합계 = sum(결과)',
    !dice && 'section 최대 256개 정수 중 중복 없이 추첨',
    'alert !가능 => "정수 범위와 개수를 확인하세요"'
  )
}

function scoreboard(facts) {
  const n = facts.find((q) => q.kind === 'groups' || q.kind === 'people')?.value ?? 2
  if (!Number.isInteger(n) || n < 2 || n > 6) return null
  const goal = facts.find((q) => q.unit === '점' && !/^점\s*씩/.test(q.after))?.value
  const names = Array.from({ length: n }, (_, i) => '팀' + (i + 1))
  const step = facts.find((q) => q.unit === '점' && /^점\s*씩/.test(q.after))?.value ?? 1
  if (step <= 0) return null
  return app(
    '점수판',
    goal && 'num 승리_점수 = ' + goal,
    names.map((name, i) => 'text ' + name + ' = "' + String.fromCharCode(65 + i) + '팀"'),
    'state 점수 = repeat(0,' + n + ')',
    'let 이름 = [' + names + ']',
    'let 최고 = max(점수)',
    'let 선두 = filter(이름,점수[i]==최고)',
    'let 종료 = ' + (goal ? '승리_점수>0 && 최고>=승리_점수' : 'false'),
    'table 현재 점수 = ["팀","점수"],map(이름,[it,점수[i]])',
    'list 선두 = 최고?선두:[]',
    goal && 'alert 종료 => "승리 · "+slice(선두[0],0,80)',
    ...names.map((name, i) => [
      `button ${name} +${step} if !종료 => 점수=set(점수,${i},점수[${i}]+${step})`,
      `button ${name} −${step} if 점수[${i}]>0 => 점수=set(점수,${i},max(0,점수[${i}]-${step}))`,
    ]),
    'button 새 경기 => 점수=repeat(0,' + n + ')'
  )
}

function progress(s, facts) {
  const amounts = facts.filter(
    (q) => q.kind !== 'period' && q.kind !== 'duration' && q.unit !== '%'
  )
  const each = amounts.find((q) => q.after.slice(q.unit.length).trimStart().startsWith('씩'))
  const current = amounts.find(
    (q) => /현재|지금|이미/.test(q.before.slice(-5)) || /부터/.test(q.after.slice(0, 3))
  )
  const target =
    amounts.find((q) => q !== each && q !== current && /목표|상한|최대/.test(q.before.slice(-7))) ??
    amounts.find((q) => q !== each && q !== current)
  if (each?.value === 0 || target?.value === 0 || amounts.length > 3) return null
  if (!target && !each && !/목표|카운터|카운트|횟수|눌|누르|버튼/.test(s)) return null
  const goal = target || /목표|진척|달성|진행률/.test(s)
  const stop = /막|잠그|최대|멈|제한|못하|못누|비활성|넘지|넘어가지/.test(s)
  const unit = target?.unit ?? each?.unit ?? ''
  if (each?.unit && unit && each.unit !== unit) return null
  const start = current?.value ?? 0
  const button = /버튼|눌|누르|탭|클릭|카운터|카운트|셀래|세고|세기|세는|세줘/.test(s) || each
  return app(
    goal ? '목표 진행도' : '횟수 카운터',
    goal && 'num 목표 = ' + (target?.value ?? 0),
    button ? 'state 현재 = ' + start : 'num 현재 = ' + start,
    button && 'num 단위 = ' + (each?.value ?? 1),
    button &&
      'button 더하기 if 단위>0' + (goal && stop ? ' && 현재+단위<=목표' : '') + ' => 현재+=단위',
    button && 'button 빼기 if 단위>0 && 현재>0 => 현재=max(0,현재-단위)',
    button && 'button 초기화 => 현재=' + start,
    'show 현재' + (unit ? ' · ' + unit : '') + ' = 현재',
    goal && 'show 남은 양 = 목표>0 ? max(0,목표-현재) : "—"',
    goal && 'meter 달성률 = 목표>0 ? max(현재,0)/목표 : 0',
    goal && 'alert 목표>0 && 현재>=목표 => "목표 달성"',
    goal && 'alert 목표<=0 => "목표를 양수로 입력하세요"'
  )
}

function calculate(s, facts) {
  const money = facts.find((q) => q.unit === '원')?.value ?? 0
  const people = facts.find((q) => q.kind === 'people')?.value ?? 2
  if (
    /더치페이|엔빵|n빵|똑같이나|균등분|나눠내|나눠낼|인당얼마|각자얼마/.test(s) &&
    (money || /더치페이|엔빵|n빵|비용|금액|총액|회비|계산서/.test(s)) &&
    !/제외|비율|추가|할인|다르게|각각|차등|달러/.test(s)
  )
    return [{ type: 'split', amount: money, people }]
  if (
    /할인/.test(s) &&
    /할인가|계산|최종|얼마|결제/.test(s) &&
    !/추가|중복|쿠폰|세금|배송|역산|비교|최대|적립|원할인|달러/.test(s)
  ) {
    return app(
      '할인 계산기',
      'num 정가_원 = ' + money,
      'num 할인율 = ' + (facts.find((q) => q.kind === 'percent')?.value ?? 0),
      'let 가능 = 정가_원>=0 && 할인율>=0 && 할인율<=100',
      'let 할인액 = 정가_원*(할인율/100)',
      'show 할인 금액 · 원 = 가능 ? round(할인액,2) : "—"',
      'show 결제 금액 · 원 = 가능 ? round(정가_원-할인액,2) : "—"',
      'alert !가능 => "정가와 할인율(0~100%)을 확인하세요"'
    )
  }
  if (
    /디데이|d-day|날짜차이|두날짜|시작일.*종료일/.test(s) &&
    !/주말|공휴일|평일|영업일|개월|주차/.test(s)
  ) {
    const dates = s.match(/\d{4}-\d{2}-\d{2}/g) ?? []
    if (dates.length > 2) return null
    return app(
      '날짜 차이',
      'date 시작일 = ' + JSON.stringify(dates.length === 2 ? dates[0] : ''),
      'date 종료일 = ' + JSON.stringify(dates.at(-1) ?? ''),
      'check 시작일_포함 = ' + /시작일(?:도|을)?포함|양끝포함/.test(s),
      'let 일수 = 시작일 && 종료일 ? dayNumber(종료일)-dayNumber(시작일) : ""',
      'show 일수 = 일수==""?"—":일수+(시작일_포함?(일수<0?-1:1):0)'
    )
  }
  if (/글자수|문자수|단어수/.test(s) && !/바이트|이모지|형태소/.test(s))
    // A text field can hold 512 UTF-16 units, while range() stops at 256.
    // Count word beginnings against the entire text even at the chunk boundary.
    return app(
      '글자 수',
      'paragraph 내용 = ""',
      'let 인덱스 = [range(min(len(내용),256)),map(range(max(0,len(내용)-256)),i+256)]',
      'let 공백 = " \\n\\t\\r"',
      'show 공백 포함 = len(내용)',
      'show 공백 제외 = sum(map(인덱스,count(it,!includes(공백,내용[it]))))',
      'show 단어 수 = sum(map(인덱스,count(it,!includes(공백,내용[it]) && (it==0 || includes(공백,내용[it-1])))))',
      'section 최대 512자 · UTF-16 기준'
    )
  return null
}

function route(text, s, facts) {
  if (
    /기록|내역|합계|합산|누적|평균|통계|날짜별|일별|주별|월별|추이|그래프|차트/.test(s) &&
    !/주사위.*합계/.test(s)
  )
    return null
  if (/타이머|카운트다운|뽀모도로/.test(s)) return timer(s, facts)
  if (/점수판|스코어보드|(?:팀|선수).*(?:점수|득점).*(?:버튼|더하|올리|누르)/.test(s))
    return scoreboard(facts)
  if (/투표|득표/.test(s))
    return /익명|한표씩만|한번만|1인1표/.test(s) ? null : collection(text, s, facts, 'votes')
  if (/주사위|랜덤|무작위|추첨|제비뽑|룰렛|뽑기|뽑아|뽑고|뽑는|섞어|중.*(?:골라|고르)/.test(s)) {
    if (/가장|최고|최저|조건|저렴|비싼|추천|상위|하위/.test(s)) return null
    if (/주사위|숫자|정수|난수|\d+(?:부터|~|에서|-)\d+/.test(s)) return lottery(s, facts)
    return collection(
      text,
      s,
      facts,
      /팀나누|조편성|팀편성|팀으로|조로|명씩나눠|팀배정/.test(s) ? 'teams' : 'draw'
    )
  }
  if (/대기열|대기명단|웨이팅|대기.*(?:순서|호출)|선입선출/.test(s))
    return collection(text, s, facts, 'queue')
  if (/출석부|출석체크|출결체크|출석.*표시/.test(s)) return collection(text, s, facts, 'attendance')
  if (/체크리스트|할일|준비물|장보기목록|체크박스|투두|목록.*(?:완료|체크)|완료.*목록/.test(s))
    return collection(text, s, facts, 'tasks')
  if (
    !/금액|수량|단가|가격|연락처|전화번호|이메일|주소|날짜/.test(s) &&
    /(?:명단|참가자|신청자|목록|이름).*(?:추가|삭제|등록|중복|제한|정원)|(?:선착순|정원|중복).*(?:신청|명단|이름)/.test(
      s
    )
  )
    return collection(text, s, facts, 'roster')
  if (
    /카운터|카운트|횟수.*세|(?:누르|누를|버튼|클릭|탭할).*(?:올|더|증가|씩|횟수|세|늘)|(?:목표|진척도|달성률|진행률).*(?:남|달성|진행|현재|버튼|채우|계산|표시)|목표.*(?:누르|눌)|(?:목표|현재).*(?:진척|진도)/.test(
      s
    )
  )
    return progress(s, facts)
  return calculate(s, facts)
}

export function interactive(text) {
  if (typeof text !== 'string' || text.length > 1024 || !/[가-힣]/.test(text)) return null
  const s = text.toLowerCase().replace(/\s/g, '')
  let facts
  try {
    facts = quantities(text)
  } catch {
    return null
  }
  const specs = route(text, s, facts)
  return valid(specs) ? specs : null
}

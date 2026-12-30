// Span-selected local actions. Only quantities, checked identifiers and quoted
// data cross into the VM. New controls use the published renderer as-is.
import { valid } from '../../public/schema.js'
import { quantities } from '../../public/ground.js'
import { number } from '../../public/numbers.js'
import { interactive as widgets } from '../execute/interactive.mjs'

function app(title, ...lines) {
  return [{ type: 'program', source: ['app ' + title, ...lines.flat().filter(Boolean)].join('\n') }]
}

// One immutable, randomly seeded circle. Keeping one name fixed and rotating
// all others enumerates each pair once. A vacancy is a bye, not a participant.
function partners(text, s, facts) {
  if (/남녀|성별|실력|제외할|같은반|다른반|지정/.test(s)) return null
  const byTeam =
    /팀편성|팀배정|팀으로|조편성|한조로|셋씩|두편|두조/.test(s) && !/짝|둘씩|2명씩|두명씩/.test(s)
  if (
    byTeam ||
    facts.some(
      (f) =>
        f.kind === 'groups' || (f.kind === 'people' && f.value !== 2 && /^\s*명씩/.test(f.after))
    )
  ) {
    if (/이전|중복|반복|아까|직전|지난/.test(s)) return null
    const specs = widgets(
      '무작위 팀 편성 ' + text.replace(/셋씩/g, '3명씩').replace(/두 편/g, '두 팀')
    )
    return specs?.[0]?.source?.startsWith('app 무작위 팀 편성\n') ? specs : null
  }
  const names = (text.match(/(?:[가-힣a-zA-Z]{1,12}\s*[,·]\s*)+[가-힣a-zA-Z]{1,12}/)?.[0] ?? '')
    .replace(/(?:이랑|하고|를|을)$/, '')
    .split(/\s*[,·]\s*/)
    .filter(Boolean)
  if (new Set(names).size !== names.length || names.length > 60) return null
  return app(
    '짝 나누기',
    'section 한 바퀴 동안 같은 짝이 반복되지 않아요',
    'state 명단 = ' + JSON.stringify(names),
    'state 배치 = []',
    'state 차례 = 0',
    'text 이름 = ""',
    'let 중복 = includes(명단,trim(이름))',
    'button 추가 if len(명단)<60 && trim(이름)!="" && !중복 => 명단=append(명단,trim(이름)); 이름=""; 배치=[]; 차례=0',
    'alert 중복 => "이미 등록한 이름입니다"',
    'button 시작 if len(명단)>1 && !차례 => 배치=shuffle(명단); 배치=len(배치)%2?append(배치,""):배치; 차례=1',
    'let 인원 = len(배치)',
    'button 다음 조합 if 차례>0 && 차례<인원-1 => 배치=[배치[0],배치[인원-1]]+slice(배치,1,인원-1); 차례+=1',
    'show 회차 = 차례',
    'table 이번 짝 = ["첫 번째","두 번째"], map(range(인원/2),[배치[i]!=""?배치[i]:"쉬기",배치[인원-1-i]!=""?배치[인원-1-i]:"쉬기"])',
    'button 새로 편성 if 차례==인원-1 => 배치=[]; 차례=0',
    'list 명단 · 눌러서 삭제 = 명단 => 명단=remove(명단,i); 배치=[]; 차례=0'
  )
}

function cards(s) {
  if (/자동번역|번역해|생성해|객관식|사지선다|발음|읽어/.test(s)) return null
  return app(
    '복습 카드',
    'state 카드 = []',
    'state 남은 = []',
    'state 오답 = []',
    'state 정답수 = 0',
    'state 공개 = false',
    'text 앞면 = ""',
    'text 뒷면 = ""',
    'button 카드 추가 if trim(앞면)!="" && trim(뒷면)!="" && len(카드)<100 && !len(남은) => 카드=append(카드,[앞면,뒷면]); 앞면=""; 뒷면=""',
    'show 카드 수 = len(카드)',
    'button 복습 시작 if len(카드)>0 && !len(남은) => 남은=shuffle(카드); 오답=[]; 정답수=0',
    'button 오답만 다시 if len(오답)>0 && !len(남은) => 남은=shuffle(오답); 오답=[]; 정답수=0',
    'show 문제 = len(남은)?남은[0][0]:"—"',
    'show 정답 = 공개?남은[0][1]:"—"',
    'button 정답 확인 if len(남은)>0 && !공개 => 공개=true',
    'button 맞았어요 if 공개 => 정답수+=1; 남은=slice(남은,1); 공개=false',
    'button 다시 볼게요 if 공개 => 오답=append(오답,남은[0]); 남은=slice(남은,1); 공개=false',
    'show 남은 카드 = len(남은)',
    'show 맞힌 카드 = 정답수',
    'show 다시 볼 카드 = len(오답)'
  )
}

function portions(text) {
  // Native numerals are not always digit tokens. Copy only explicit scales.
  const terms = [
    ...text.matchAll(
      /(?:^|[^가-힣]|(?=\d))(\d+(?:\.\d+)?|(?:열|스물)?(?:한|두|세|네|다섯|여섯|일곱|여덟|아홉)|열|스무)\s*(인분|명|인용|개|장|잔|판|그램|kg|g|ml|컵|인)(?![가-힣]*분의)/gi
    ),
  ]
  const counts = terms.filter((t) => !['그램', 'kg', 'g', 'ml', '컵'].includes(t[2].toLowerCase()))
  const values = (counts.length ? counts : terms).map((x) => number(x[1]))
  if (values.length > 2 || values.some((x) => !x || x > 100000)) return null
  const [base = 0, desired = 0] = values
  return app(
    '분량 조절',
    'num 기준량 = ' + base,
    'num 목표량 = ' + desired,
    'state 항목 = []',
    'let 유효 = 기준량>0 && 목표량>0 && 목표량<=100000 && 기준량>=0.01',
    'let 배수 = 유효 ? 목표량/기준량 : 0',
    'show 배율 = 유효 ? round(배수,4) : "—"',
    'section 기준량과 목표량은 같은 단위로 입력하세요',
    'text 재료 = ""',
    'num 원래양 = 0',
    'text 단위 = ""',
    'show 바뀐 양 = 유효 && 원래양>=0 && 원래양<=100000 ? round(원래양*배수,4) : "—"',
    'button 추가 if trim(재료)!="" && 원래양>0 && 원래양<=100000 && len(항목)<100 => 항목=append(항목,[재료,원래양,단위]); 재료=""; 원래양=0',
    'table 분량표 = ["재료","원래 양","조절한 양","단위"],map(항목,[it[0],it[1],유효?round(it[1]*배수,4):"—",it[2]])',
    'list 눌러서 삭제 = map(항목,it[0]) => 항목=remove(항목,i)'
  )
}

function counter(s, facts, values) {
  if (
    /두팀|점수판|인원별|사람별|매일초기화|되면멈|이상|이하|미만|초과|합계에서|지난|날짜별|당일|평균|최고|최저|마이너스|달러|유로|감소|차감|빼줘|상한|누적순위|-[0-9]/.test(
      s
    )
  )
    return null
  const goalCue = /목표|채우|달성|진척|진행률|도달/
  const units = facts.filter((f) => f.unit || f.value > 0)
  const marked = units.filter(
    (x) =>
      x.value === 1 &&
      /^(번|회|잔|개|명|컵|장|권|쪽)$/.test(x.unit) &&
      (!/씩/.test(x.after.slice(0, 4)) || /^(번|회)$/.test(x.unit))
  )
  const candidates = units.filter((x) => !marked.includes(x))
  if (candidates.length > 2 || candidates.some((x) => x.kind === 'percent')) return null
  const valueTags = values.map((t) => +t.text.replace(/[^.\d]/g, '')).filter(Boolean)
  let step =
    candidates.find((x) => valueTags.includes(x.value)) ??
    candidates.find((x) => /^\s*[가-힣a-z]{0,5}씩/i.test(x.after))
  const goal = goalCue.test(s) || (candidates.length === 2 && /까지/.test(s))
  if (!step && (!goal || candidates.length === 2))
    step = candidates.find((x) => !/목표[^\d]{0,3}$/.test(x.before))
  const target = goal ? candidates.find((x) => x !== step) : null
  if (candidates.some((q) => q !== step && q !== target)) return null
  const value = step?.value ?? 1
  let total = target?.value ?? 0
  if (value <= 0 || value > 1e9) return null
  if (target && step && step.unit !== target.unit) {
    if (['ml', '밀리리터'].includes(step.unit) && ['리터', 'l'].includes(target.unit)) total *= 1000
    else if (['g', '그램'].includes(step.unit) && ['kg', '킬로그램'].includes(target.unit))
      total *= 1000
    else return null
  }
  const unit = step?.unit || target?.unit || marked[0]?.unit || '회'
  const savings = /절약|아끼|아낀|아꼈|모은돈|적립/.test(s)
  return app(
    savings ? '누적 절약액' : '누적 기록',
    'state 횟수 = 0',
    goal && 'num 목표 = ' + total,
    'button 한 번 추가 if 횟수<' + Math.min(Math.floor(1e12 / value), 1e9) + ' => 횟수+=1',
    'button 한 번 빼기 if 횟수>0 => 횟수-=1',
    'let 합계 = round(횟수*' + value + ',6)',
    value !== 1 && 'show 횟수 = 횟수',
    'show ' + (savings ? '절약액' : '누적') + ' · ' + unit + ' = 합계',
    goal && 'show 남은 양 = 목표>0?max(0,목표-합계):"—"',
    goal && 'meter 진행률 = 목표>0?min(합계,목표)/목표:0',
    goal && 'alert 목표>0 && 합계>=목표 => "목표 달성"'
  )
}

function journal(text, s, tags) {
  if (
    /평균|더해|미만|이상|이하|누적|건수|횟수|몇번|순위|가장|합계|몇개|자동|만골라|배열|순서대로|출력|알려줘|검색|추려|조건|총액|그래프|통계|모두더|집계|별로|같은것|중복|정렬/.test(
      s
    )
  )
    return null
  const fields = new Map()
  if (/날짜|며칠|언제|매일|하루|일기/.test(s)) fields.set('날짜', 'date')
  if (/시각|몇시|시간대/.test(s)) fields.set('시각', 'time')
  for (const { tag, text: name } of tags) {
    if (
      !['TEXT', 'KEY', 'NUM', 'FLAG'].includes(tag) ||
      !text.includes(name) ||
      !/^[가-힣]{1,12}$/.test(name)
    )
      continue
    if (
      /^(상세|내역|시각|날짜|기록|기록들|내용들|목록|한번|매일|시간대|마다|입력|일기|목표|언제|메모장|저장|모아서|쌓기)$/.test(
        name
      )
    )
      continue
    fields.set(name, { TEXT: 'text', KEY: 'text', NUM: 'num', FLAG: 'check' }[tag])
  }
  if (![...fields.values()].includes('text')) fields.set('내용', 'paragraph')
  if (fields.size > 6) return null
  const names = [...fields.keys()]
  const initial = { date: '""', time: '""', text: '""', paragraph: '""', num: '0', check: 'false' }
  const rows = [...fields.entries()]
  const ready = rows
    .filter(([_, type]) => type === 'text' || type === 'paragraph')
    .map(([name]) => 'trim(' + name + ')!=""')
    .join(' || ')
  return app(
    '기록장',
    'section 기록은 현재 탭에서만 보관해요',
    rows.map(([name, kind]) => kind + ' ' + name + ' = ' + initial[kind]),
    'state 내역 = []',
    'button 저장 if len(내역)<100 && (' +
      ready +
      ') => 내역=append(내역,[' +
      names.join(',') +
      ']); ' +
      rows
        .filter(([_, k]) => k !== 'date')
        .map(([n, k]) => n + '=' + initial[k])
        .join('; '),
    'table 기록 = ' + JSON.stringify(names) + ',내역',
    'alert len(내역)>=100 => "최대 100개까지 기록할 수 있어요"'
  )
}

const pinned = {
  DRAW: ['무작위 추첨', '무작위 추첨', '주사위', '숫자 추첨'],
  VOTE: ['투표', '투표'],
  TASK: ['체크리스트', '할 일'],
  TIMER: ['타이머', 'timer'],
}
function compose(text, tags) {
  const s = text.toLowerCase().replace(/\s/g, '')
  if (
    /녹음|카메라|파일|네트워크|알림|실시간|사진|마이크|푸시|백그라운드|온라인|영구|영상|음성|다시열|앱을닫|공유|동기화|로그인|연동|위치추적|알람|메일|날씨|소리로|자동저장|직접보내|외부|내보내|인증|실제결제/.test(
      s
    )
  )
    return null
  // A lone uncertain syllable should not displace an entire record plan.
  const seen = new Set(
    tags
      .filter((t) => (t.score ?? 1) >= (t.text.trim().length === 1 ? 0.75 : 0.4))
      .map((t) => t.tag)
  )
  if (seen.has('INTERVAL')) return null
  const facts = quantities(text)
  if (seen.has('QUIZ')) return cards(s)
  if (seen.has('PAIR')) return partners(text, s, facts)
  if (seen.has('RATIO')) return portions(text)
  const event =
    seen.has('STEP') || (seen.has('VALUE') && /마다|씩|누르|누를|클릭|한번|아낀|절약/.test(s))
  if (
    event &&
    !/여부|미만|이상|이하|초과|제외|빼고|별로|같은이름|중복|점수판/.test(s) &&
    !['GROUP', 'NEG', 'GE', 'LE', 'GT', 'LT'].some((k) => seen.has(k))
  )
    return counter(
      s,
      facts,
      tags.filter((t) => t.tag === 'VALUE')
    )
  for (const [tag, [cue, ...allowed]] of Object.entries(pinned)) {
    if (!seen.has(tag)) continue
    const result = widgets(cue + ' ' + (tag === 'VOTE' ? text.replace(/집계/g, '') : text))
    const first = result?.[0]
    if (allowed.includes(first?.source?.split('\n')[0].slice(4) ?? first?.type)) return result
  }
  if (seen.has('LOG') && (seen.has('TEXT') || /메모|일지|일기|저널/.test(s)))
    return journal(text, s, tags)
  return null
}
export function interactive(text, tags) {
  if (
    typeof text !== 'string' ||
    text.length > 512 ||
    !Array.isArray(tags) ||
    /[\u0000-\u001f;=<>{}]/.test(text)
  )
    return null
  try {
    const specs = compose(text, tags)
    return valid(specs) ? specs : null
  } catch (error) {
    if (error instanceof RangeError || error instanceof SyntaxError) return null
    throw error
  }
}

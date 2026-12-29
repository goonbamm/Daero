// Synthetic training language is fixed before opening development contrasts.
// Split domains, number ranges and phrase banks before combining clauses.
// Nothing in this file reads documents, test goals or answers.
import { initialBindings, roles } from '../compose.js'

export const axes = Object.keys(roles)
const units = ['금액', '시간', '무게', '수량', '거리', '점수']
const domains = [
  [
    '주말 장터',
    '연습실',
    '공유 부엌',
    '보관소',
    '공방',
    '중고 매장',
    '수리소',
    '교류회',
    '대회 준비',
    '어학 동아리',
    '작은 가게',
    '자원 봉사',
    '체험관',
    '연구실',
    '공동 작업실',
    '소풍',
  ],
  ['동네 학원', '관측소', '바자회', '활동 센터', '댄스 교실', '교내 행사'],
]
function rng(seed) {
  let state = seed >>> 0
  return (count) => {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    return (state >>> 0) % count
  }
}
const bank = {
  event: [
    [
      '같은 이름이 또 나와도 매번 더 넣어',
      '지난 내용도 그대로 두고 새로 쌓아',
      '같은 사람도 적은 횟수대로 전부 반영해',
      '한 명이 여러 번 오면 건건이 따로 남겨',
      '중복돼도 빼지 말고 다 계산해',
      '할 때마다 한 줄씩 계속 추가해',
      '이름이 겹쳐도 다 살려 줘',
      '같은 이름도 매회 별개야',
      '이전 것도 포함시키고',
      '이름 하나로 여러 건씩 있을 수 있어',
      '덮어쓰지 말고 전부 모아 둬',
      '지난번을 지우지 않아',
    ],
    ['동일인이 반복해도 누적해', '앞서 쓴 내용까지 다 있어야 해', '사람마다 여러 줄을 허용해'],
  ],
  replace: [
    [
      '같은 이름으로 다시 적으면 마지막 것만 남겨',
      '한 사람당 최근 기록만 유효해',
      '같은 이름은 덮어써',
      '이전 건을 빼고 새로운 값으로 바꿔',
      '이름이 같으면 갱신이야',
      '한 명한테 하나씩 최신 값으로 유지하고',
      '처음 적은 값은 버리고 마지막 것만 반영해',
      '앞에 쓴 걸 지우고 새 정보로 고쳐',
      '또 적으면 기존 내용을 갈아 줘',
      '동일한 이름은 최종분만 인정해',
      '한 이름에 딱 한 건만, 나중에 쓴 게 우선이야',
      '똑같은 이름은 맨 뒤의 것만 쳐',
    ],
    [
      '이름별로 나중 값으로 고쳐 써',
      '예전 것은 무효로 하고 마지막 것만 써',
      '이름이 같을 때 새 값이 앞 값을 대신해',
    ],
  ],
  global: [
    [
      '이름은 구분하지 말고 다 같이',
      '모든 이름을 한데 모은',
      '이름에 상관없이 전체',
      '사람을 나누지 않고 하나의',
      '통틀어서 하나로',
      '이름을 따지지 않고',
      '구별 없이 통합한',
      '이름이 달라도 합쳐서 한 숫자로',
      '모두 한꺼번에',
      '한데 묶어서 전체의',
      '사람별로 나누지 말고 전체',
      '한 사람씩이 아니라 다 같이',
    ],
    ['한데 모아 하나로', '이름별로 따로 말고 뭉뚱그려', '사람 구분은 상관없이'],
  ],
  key: [
    [
      '이름별로',
      '각 사람의',
      '사람마다 따로',
      '같은 이름끼리 모은',
      '누구 건지 나눠서',
      '이름마다 각각의',
      '사람 단위로',
      '사람에 따라 따로따로',
      '이름으로 묶은',
      '개인별',
      '한 명씩 구분한',
      '각자 얼마인지 나눠서',
    ],
    ['이름을 기준으로 갈라서', '한 사람씩 묶고', '이름 하나마다 따로'],
  ],
  strict: [
    [
      '{n} 초과',
      '{n}을 넘는',
      '{n}보다 큰',
      '{n}보다 높을 때만',
      '{n}보다 더 많은',
      '꼭 {n}보다 커야 하고',
      '{n}보다 높아야 하고',
      '{n}을 넘겨야 하고',
      '{n}보다 조금이라도 많은',
      '{n}을 넘겼을 때만',
      '{n}을 초과한 것에 한해',
      '{n}과 같으면 빼고 더 큰 것만',
    ],
    ['{n}을 넘어선 것만', '{n}과 같은 값은 빼고 그 위부터', '{n}보다 커야 하는'],
  ],
  inclusive: [
    [
      '{n} 이상',
      '{n}부터',
      '{n}이거나 더 큰',
      '{n}과 같아도 되는',
      '최소 {n}인',
      '딱 {n}도 포함해서 그 이상',
      '{n}에 이르거나 넘긴',
      '{n}을 채웠을 때부터',
      '{n}에 도달하면',
      '{n}과 같거나 큰',
      '적어도 {n}은 되는',
      '{n}만큼이거나 그 위인',
    ],
    ['{n} 이상일 때만', '{n}도 세고 그보다 큰', '최소한 {n}은 채운'],
  ],
  earlier: [
    [
      '그날보다 앞선',
      '기준일 전날까지인',
      '기준일보다 이른',
      '기준일은 제외하고 지나간',
      '기준일보다 먼저인',
      '그 날짜 전까지이고 당일은 빼는',
      '기준일을 넣었을 때 그 전인',
    ],
    ['선택한 날짜보다 앞에 있는', '조회일 당일은 빼고 이전인'],
  ],
  through: [
    [
      '기준일 당일까지인',
      '그날도 포함해서 이전인',
      '기준일이거나 그보다 이른',
      '그날과 같거나 그전인',
      '입력한 날짜까지 포함한',
      '기준일 이전과 당일에 해당하는',
      '기준일을 넘지 않는',
    ],
    ['그날짜 당일도 같이 세는', '조회일 당일을 넣어서 이전인'],
  ],
  gross: [
    [
      '쉬는 동안도 포함해',
      '쉰 시간은 빼지 않아',
      '그 사이 전부를 세어 줘',
      '휴식 포함해서',
      '중간에 멈춘 시간도 그대로 계산해',
      '쉬어도 통째로 쳐 줘',
      '중간에 쉰 분도 넣어',
      '쉬는 시간도 같이 세',
      '따로 차감하지 말고',
      '휴게 시간을 제하지 않아',
      '중간에 쉬어도 전부 인정해',
    ],
    ['중간에 쉰 것도 같이 포함', '휴식과 상관없이 전체 간격으로', '쉰 분은 제외하지 않아'],
  ],
  net: [
    [
      '각 구간에서 쉰 분은 빼고',
      '휴게 시간은 빼 줘',
      '매번 휴식 분만큼 차감해',
      '중간에 멈춘 분은 계산에서 제외해',
      '실제로 한 시간만, 휴식은 제해',
      '쉬는 분은 따로 적어서 빼야 해',
      '한 번마다 휴식 시간만큼 덜어내고',
      '쉰 분만큼 줄여서',
      '중간에 쉰 시간은 세지 않아',
      '쉬었던 분은 빼고 계산해',
      '구간별 휴게 분은 빼야지',
    ],
    ['건마다 쉬어간 분은 차감', '휴식 시간은 빼 줬으면 해', '쉰 시간은 제외한 실시간만'],
  ],
  capRow: [
    [
      '한 건당 {n}까지만 인정해서',
      '기록마다 상한을 {n}으로 잡고',
      '한 번에 {n}을 넘겨도 {n}으로 쳐서',
      '각각 최대 {n}으로 제한한 뒤',
      '건별로 {n}까지 잘라서',
      '건마다 {n} 넘는 부분은 버린 다음',
      '매회 한도는 {n}으로 두고',
      '하나하나 {n} 초과분은 빼고',
      '매건 {n} 이상이어도 {n}만 반영해서',
      '개별 기록은 {n}이 한계고',
    ],
    ['개별 상한이 {n}이고', '건당 {n} 위는 잘라서', '각 건은 많아 봐야 {n}으로 계산해'],
  ],
  capReduced: [
    [
      '전부 더한 다음 합계는 {n}까지만 인정해',
      '최종 합계가 {n}을 넘지 않게 해',
      '모두 합친 값에 상한 {n}을 적용해',
      '다 더해서 마지막에 최대 {n}까지만 보여 줘',
      '합한 결과 하나에만 {n} 한도를 둬',
      '전체 합을 낸 후 {n}에서 잘라',
      '누계를 내고 마지막에만 {n}으로 제한해',
      '합쳐 놓은 뒤 {n}이 상한이야',
      '일단 합산부터 하고 {n}까지만 쳐',
      '합친 값은 최대 {n}으로 쳐',
    ],
    [
      '계산이 끝난 합계에만 상한 {n}',
      '합하고 나서 {n}까지만 담아',
      '전부 더하고 최종 한도는 {n}으로',
    ],
  ],
  pre: [
    [
      '각 기록이 {cmp} 경우만 모아서',
      '{cmp} 기록만 골라',
      '먼저 {cmp} 개별 입력만 남겨서',
      '그중 {cmp} 건만 대상으로',
      '한 건씩 보고 {cmp} 경우만 넣어서',
      '건마다 보고 {cmp} 기록만 세서',
    ],
    ['개별 값이 {cmp} 경우에 한해서', '매번 {cmp} 기록만 인정해서'],
  ],
  post: [
    [
      '이름별 합계를 먼저 내고 그 합이 {cmp} 이름만 합계와 같이',
      '각자 전부 더한 값이 {cmp} 경우의 이름과 그 합을',
      '이름으로 묶어 합친 다음 {cmp} 사람의 합계만',
      '사람마다 더한 결과가 {cmp} 경우만 총합을',
      '사람별 누적 합이 {cmp} 경우에만 이름과 합계를',
      '이름별로 계산한 합이 {cmp} 경우만 합과 이름을',
    ],
    ['한 명씩 다 더하고 그 합계가 {cmp} 이름만 합과 함께', '각자 누계가 {cmp} 사람만 액수와 같이'],
  ],
  top: [
    [
      '가장 큰 사람',
      '제일 많은 이름',
      '가장 높은 쪽',
      '선두인 사람',
      '최고인 사람',
      '맨 위에 있는 이름',
      '가장 큰 값의 주인',
      '제일 높은 쪽',
      '최댓값인 이름',
      '가장 큰 기록의 주인',
    ],
    ['제일 높은 값의 이름', '수치가 가장 큰 쪽', '최고치인 사람'],
  ],
  bottom: [
    [
      '가장 적은 사람',
      '제일 작은 이름',
      '가장 낮은 쪽',
      '꼴찌인 사람',
      '최저인 사람',
      '맨 아래에 있는 이름',
      '가장 작은 값의 주인',
      '제일 낮은 쪽',
      '최솟값인 이름',
      '가장 작은 기록의 주인',
    ],
    ['제일 작은 값의 이름', '수치가 가장 낮은 쪽', '최저치인 사람'],
  ],
  sum: [
    [
      '합계',
      '총합',
      '더한 값',
      '합친 결과',
      '모두 합한 값',
      '누계',
      '합산한 수치',
      '전부 더한 수치',
      '합친 값',
      '총계',
    ],
    ['누적 합계', '전부 더한 결과', '합한 숫자'],
  ],
  count: [
    [
      '건수',
      '몇 건인지',
      '기록 개수',
      '적은 횟수',
      '몇 번인지',
      '줄 수',
      '몇 줄인지',
      '갯수',
      '기록이 몇 개인지',
      '세어 본 건수',
    ],
    ['기록 수', '총 몇 번인지', '몇 건 되는지'],
  ],
  mean: [
    [
      '평균',
      '평균치',
      '평균값',
      '산술 평균',
      '한 건당 평균',
      '평균 수치',
      '한 번에 평균 얼마인지',
      '평균이 얼마인지',
    ],
    ['한 줄당 평균', '평균은 얼마인지', '평균 낸 값'],
  ],
  high: [
    [
      '최댓값',
      '가장 큰 값',
      '최대치',
      '제일 높은 값',
      '가장 큰 수치',
      '가장 높은 값',
      '최고치',
      '최대값',
    ],
    ['최대 수치', '제일 큰 숫자', '가장 높은 수치'],
  ],
  low: [
    [
      '최솟값',
      '가장 작은 값',
      '최소치',
      '제일 낮은 값',
      '가장 작은 수치',
      '가장 낮은 값',
      '최저치',
      '최소값',
    ],
    ['최소 수치', '제일 작은 숫자', '가장 낮은 수치'],
  ],
}

export function prohibited(f, e) {
  const group = e.partition === 'key'
  if (e.identity === 'replace' && !group && e.reducer === 'high') return 'H1'
  if (
    group &&
    e.reducer === 'sum' &&
    e.attach === 'reduced' &&
    e.effect === 'test' &&
    f.threshold != null
  ) {
    if (f.outer === 'count' && e.comparison === 'strict') return 'H2'
    if (f.outer === 'mean' && e.comparison === 'inclusive') return 'H3'
  }
  if (group && f.kind === 'duration' && e.measure === 'net' && e.reducer === 'sum') return 'H4'
  if (group && e.effect === 'cap' && f.threshold != null)
    return e.attach === 'reduced' ? 'H5' : 'H6'
  if (f.kind === 'date' && f.outer === 'count') return 'H7'
  if (group && f.ranking && e.reducer === 'mean' && e.extreme === 'bottom') return 'H8'
  return null
}

export function make(n = 1024, dev = false, annotate = false) {
  const pickIndex = rng(dev ? 97013 : 69103),
    split = Number(dev)
  const pick = (xs) => xs[pickIndex(xs.length)]
  let chosen
  const words = (k) => {
    const phrase = pick(bank[k][split])
    if (annotate) chosen[k] = phrase
    return phrase
  }
  const out = [],
    seen = new Set()
  for (let i = 0; i < n; i++) {
    const role = axes[i % axes.length]
    const options = roles[role]
    const label = options[Math.floor(i / axes.length) % options.length]
    for (let retries = 0; retries < 5000; retries++) {
      if (annotate) chosen = {}
      const unit = pick(units)
      const threshold = (dev ? 101 : 12) + pickIndex(dev ? 80 : 80)
      const domain = pick(domains[split])
      const edges = { ...initialBindings, [role]: label }
      const facts = {
        kind: 'number',
        unit,
        threshold: null,
        below: false,
        named: true,
        ranking: false,
      }
      const date = role === 'comparison' && pickIndex(4) === 0
      const condition = ['comparison', 'attach', 'effect'].includes(role)
      const clock = role === 'measure'
      const ranking = role === 'extreme'
      if (date) {
        facts.kind = 'date'
        facts.below = true
        facts.unit = null
      } else if (clock) {
        facts.kind = 'duration'
        facts.unit = '시간'
        edges.reducer = pick(['sum', 'mean', 'high', 'low'])
        facts.named = false
      } else if (ranking) {
        facts.ranking = true
        edges.partition = 'key'
        edges.reducer = pick(['sum', 'sum', 'count'])
      } else if (condition) {
        facts.threshold = threshold
        if (role === 'attach') edges.effect = pick(['test', 'cap'])
        if (role === 'effect') edges.attach = 'row'
        if (edges.effect === 'cap') {
          facts.named = false
          edges.reducer = 'sum'
        } else {
          if (role === 'attach') edges.partition = 'key'
          else {
            edges.partition = pick(['global', 'key'])
            edges.reducer = pick(['sum', 'count', 'mean', 'low', 'high'])
          }
          if (role !== 'comparison') edges.comparison = pick(['strict', 'inclusive'])
        }
      } else {
        if (role !== 'reducer') edges.reducer = pick(['sum', 'count', 'mean', 'low', 'high'])
        if (role === 'reducer') edges.partition = pick(['key', 'global'])
      }
      if (prohibited(facts, edges)) continue
      const alt = { ...edges, [role]: pick(options.filter((o) => o !== label)) }
      if (prohibited(facts, alt)) continue
      if (alt.effect === 'cap' && alt.reducer !== 'sum') continue
      if (alt.attach === 'reduced' && alt.effect === 'test' && alt.partition === 'global') continue
      const parts = []
      const intro = pick([
        '에서',
        ' 관련해서',
        ' 건으로',
        ' 할 때',
        ' 기록장이 필요해.',
        ' 용도야.',
      ])
      parts.push(domain + intro)
      if (date) {
        parts.push(
          '이름과 날짜를 기록하고 기준일을 정하면',
          words(edges.comparison === 'strict' ? 'earlier' : 'through'),
          '이름만'
        )
      } else {
        if (clock) {
          parts.push(
            pick([
              '시작과 끝난 시각을',
              '밤을 넘긴 출입 시간 두 개를',
              '출근부터 퇴근까지 시각을',
              '구간이 시작하고 종료하는 시각을',
              '시작 시각과 도착 시각을',
            ]),
            '여러 번 기록할 거야. 다음날에 끝나기도 해.',
            words(edges.measure)
          )
        } else {
          parts.push(
            facts.named ? '이름과' : '매번',
            unit,
            pick([
              '기록을 모아.',
              '입력을 받아.',
              '기록을 남겨.',
              '값을 적어 둘게.',
              '정보를 남겨.',
              '기록을 쌓을래.',
            ])
          )
          if (role === 'identity' || (role === 'partition' && pickIndex(2)))
            parts.push(words(edges.identity) + '.')
        }
        const op = words(edges.reducer),
          by = words(edges.partition)
        if (edges.effect === 'cap') {
          if (edges.attach === 'row') parts.push(words('capRow'), op)
          else parts.push(words('capReduced'))
        } else if (condition && edges.attach === 'reduced') parts.push(words('post'))
        else {
          if (condition) parts.push(words('pre'))
          if (facts.named) parts.push(by)
          parts.push(op)
          if (ranking) parts.push('결과를 놓고', words(edges.extreme), '전부. 동점도 다')
        }
      }
      if (!(edges.effect === 'cap' && edges.attach === 'reduced'))
        parts.push(
          pick([
            '알려 줘.',
            '보고 싶어.',
            '궁금해.',
            '볼 수 있으면 좋겠어.',
            '표시해 줘.',
            '보여 줄래?',
          ])
        )
      const text = parts
        .join(' ')
        .replaceAll('{cmp}', words(edges.comparison))
        .replaceAll('{n}', String(threshold))
      const key = text.replace(/\s/g, '').replace(/\d+/g, '#')
      if (seen.has(key)) continue
      seen.add(key)
      const example = { text, role, facts, edges, alt }
      if (annotate) {
        // Use provenance only in training. Keep the raw data and RNG stream
        // identical, including words sampled but unused in the final text.
        const spans = {}
        for (const [source, fragment] of Object.entries(chosen)) {
          const phrase = fragment
            .replaceAll('{cmp}', chosen[edges.comparison])
            .replaceAll('{n}', String(threshold))
          if (text.includes(phrase)) spans[source] = phrase
        }
        example.spans = spans
      }
      out.push(example)
      break
    }
    if (out.length !== i + 1) throw Error('training phrase bank exhausted ' + i)
  }
  return out
}

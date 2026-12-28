// Synthetic data for the next, conversational parser. No measured question
// is read here. Nouns are manufactured. Semantic filler can precede a goal,
// follow it, or repeat one of its terms without becoming an extra condition.
import { analyze, ops, comparisons } from '../fields/tokens.js'
import { annotate } from '../fields/corpus.js'

const particle = (s, closed, open) => ((s.charCodeAt(s.length - 1) - 0xac00) % 28 ? closed : open)
const subject = (s) => particle(s, '이', '가')
const topic = (s) => particle(s, '은', '는')
const object = (s) => particle(s, '을', '를')
const source = Array.from(
  '어린이한달날정적유대시이름분사입일당상계산량액율률도단지업추내목관참국가지역교유금자인외직기반북남양연구작실저리차점수이동고마상무세건위휴물자전생명청산서무도행대사와각평민친심내품결차정고한준요온액성시은이가을를인용료비산제특장세범석계일력경호부대책인공당중매공간율청수열사독고정과자계획성가동달록천가단식차물부률'
)
const counters = [
  '개',
  '건',
  '곳',
  '대',
  '권',
  '마리',
  '점',
  '장',
  '명',
  '팀',
  '통',
  '벌',
  '병',
  '잔',
  '번',
]
const units = [
  '개월',
  '분',
  '일',
  '주',
  '시간',
  '원',
  '살',
  '년',
  '개',
  '건',
  '장',
  '도',
  '점',
  '명',
  '번',
  '회',
  '그램',
  '초',
  '대',
  '미터',
  '권',
  '리터',
]
const ends = {
  '>': [
    ' 초과',
    ' 넘는',
    '보다 큰',
    '보다 많은',
    '보다 높은',
    '보다 긴',
    '보다 비싼',
    '을 넘는',
    '를 넘는',
  ],
  '<': [' 미만', '보다 작은', '보다 적은', '보다 낮은', '보다 짧은', '보다 싼', ' 안 되는'],
  '>=': [' 이상', ' 이상', '부터', ' 이상'],
  '<=': [' 이하', ' 이하', '까지', ' 이하'],
}
export function conversations(size, seed) {
  let state = seed >>> 0
  const random = (n) => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return Math.floor((n * state) / 4294967296)
  }
  const pick = (a) => a[random(a.length)]
  const chance = (n) => random(n) === 0
  const syllable = () => (chance(3) ? String.fromCharCode(0xac00 + random(11172)) : pick(source))
  const noun = (n = 2 + random(3)) => Array.from({ length: n }, syllable).join('')
  const field = () =>
    chance(4)
      ? noun(2 + random(2)) + ' ' + noun(2 + random(2))
      : noun(chance(10) ? 1 : 2 + random(4))
  const rows = []
  for (let attempt = 0; attempt < 20 * size && rows.length < size; attempt++) {
    const op = pick(ops)
    const target = op === 'count' ? null : field()
    const n = pick([1, 1, 1, 1, 1, 1, 1, 1, 2, 2, 2, 3])
    const where = Array.from({ length: n }, () => {
      const cmp = chance(2) ? '=' : pick(comparisons)
      const value =
        cmp === '=' && !chance(7)
          ? noun()
          : String(pick([random(120) + 1, random(15) + 1, random(1000) + 1, random(15) + 0.5]))
      return { column: field(), cmp, value }
    })
    const query = { op, target, where }
    const thing = noun()
    const clause = ({ column: c, cmp, value: v }, i) => {
      const more = i < n - 1
      const lead = c + pick([subject(c), subject(c), subject(c), topic(c), '']) + ' '
      const thingOf =
        thing +
        pick([
          '의',
          '에',
          '들의',
          '의',
          '에서',
          ' 중에',
          ' 중',
          '만',
          '만 모아서',
          '만 봤을 때',
          '의',
        ])
      if (cmp === '=') {
        if (!more && chance(8)) return v + ' ' + c + pick(['에서', '의', '에', '만', ' 중에서'])
        return (
          lead +
          v +
          (more
            ? pick(['이고', '이고', '이면서', '고', '인 것 중', '이고 또', '이구'])
            : pick([
                '인',
                '인',
                '인 ' + thingOf,
                '인 ' + thingOf,
                '인 ' + thingOf,
                '인 것 중',
                '인 거',
                '인 것들 중',
                '인 사람이',
                '인 경우',
                '인 경우만',
                '인 날만',
                '인 거만',
                '인 거는',
                '인 건',
                '인 것들만',
                '면',
                '이면',
                '라면',
                '일 때',
                '였던',
                '이었던',
                '인 것만',
                '인 것만 골라',
                '인 자료에서',
                '인 내역의',
                '인 기록만',
                '인 ' + thing + topic(thing),
                '인 ' + thing + '들 중에서',
              ]))
        )
      }
      const unit = chance(3) ? '' : (chance(2) ? ' ' : '') + pick(units)
      const body = lead + v + unit + pick(ends[cmp])
      if (/(는|은|싼|큰|긴)$/.test(body))
        return (
          body +
          pick(
            more
              ? ['데', ' 것 중']
              : [
                  '',
                  ' ' + thingOf,
                  ' ' + thing,
                  ' ' + thing + topic(thing),
                  ' 건',
                  ' 경우',
                  ' 거',
                  ' 기록의',
                ]
          )
        )
      return (
        body +
        pick(
          more
            ? ['이고', '이면서', '이면 또']
            : [
                '',
                '인',
                '인 ' + thingOf,
                '인 ' + thing + topic(thing),
                '인 경우에',
                '일 때',
                '이면',
                '인 거만',
                '인 건이',
              ]
        )
      )
    }
    const condition = where.map(clause).join(pick([' ', ' ', ', ']))
    const t = target ?? noun()
    const want = {
      count: [
        '몇 ' + pick(counters),
        '총 몇 ' + pick(counters),
        '전부 몇 ' + pick(counters) + '인지',
        '모두 몇 ' + pick(counters) + '이나',
        '총 몇 ' + pick(counters) + '나 되는지',
        '몇 ' + pick(counters) + '이나 되는지',
        '몇 ' + pick(counters) + '인지',
        '건수',
        '건수가 어떻게 되는지',
        '개수가 얼마나 되는지',
        '개수',
      ],
      list: [
        t,
        t,
        t,
        t,
        t,
        t,
        t + '만',
        t + ' 목록',
        t + ' 리스트',
        t + ' 이름 목록',
        t + ' 전부',
        t + ' 내역',
        t + ' 명단',
        t + ' 전체 목록',
      ],
      sum: [
        t + ' 합계',
        t + '의 총합',
        t + ' 총액',
        t + ' 총합',
        t + ' 합친 값',
        t + ' 합',
        t + ' 합계',
        t + ' 다 합치면 얼마나 되는지',
        t + object(t) + ' 전부 더한 값',
        '총 ' + t,
        '전체 ' + t,
        '합산한 ' + t,
        '합계 ' + t,
      ],
      mean: [
        '평균 ' + t,
        t + ' 평균',
        '평균 ' + t,
        t + '의 평균',
        t + ' 평균값',
        '평균적인 ' + t,
        t + ' 평균치',
        t + ' 평균',
        '평균 ' + t,
      ],
      max: [
        '최대 ' + t,
        '최고 ' + t,
        '가장 높은 ' + t,
        '가장 큰 ' + t,
        '제일 비싼 ' + t,
        '제일 많은 ' + t,
        '제일 긴 ' + t,
        t + ' 최댓값',
        t + ' 최고치',
        t + ' 최대값',
        t + ' 중 제일 큰 값',
        t + subject(t) + ' 제일 높은 기록',
        t + subject(t) + ' 가장 긴 기록',
      ],
      min: [
        '최소 ' + t,
        '최저 ' + t,
        '가장 낮은 ' + t,
        '가장 작은 ' + t,
        '제일 싼 ' + t,
        '제일 적은 ' + t,
        '제일 짧은 ' + t,
        t + ' 최솟값',
        t + ' 최저치',
        t + ' 최소값',
        t + ' 중 제일 작은 값',
        t + subject(t) + ' 제일 낮은 기록',
        t + subject(t) + ' 가장 짧은 기록',
      ],
    }
    const request = pick(want[op])
    let goal =
      request +
      pick([
        '',
        '?',
        topic(request) + '?',
        topic(request) + ' 얼마야?',
        subject(request) + ' 궁금해.',
        subject(request) + ' 궁금하네',
        subject(request) + ' 얼마나 될까?',
        subject(request) + ' 얼마나 돼?',
        topic(request) + ' 얼마쯤 돼?',
        ' 좀 알려 줘요',
        ' 좀 보여 줄래?',
        subject(request) + ' 어떻게 되지?',
        object(request) + ' 알고 싶어',
        object(request) + ' 좀 알아야겠어',
        object(request) + ' 보고 싶어요',
        topic(request) + ' 뭐야?',
        ' 알려줘',
        ' 확인하고 싶어',
        topic(request),
        ' 좀 볼 수 있을까?',
      ])
    if (op === 'list' && chance(2))
      goal =
        t +
        object(t) +
        pick([
          ' 다 보여 줘.',
          ' 찾아 줄래?',
          ' 한 번 보고 싶어',
          ' 쭉 보여줘',
          ' 알려 줘',
          ' 확인하고 싶어',
          ' 정리해서 보고 싶어',
          ' 좀 보고 싶어요.',
          ' 보여 줘.',
        ])
    if (op === 'sum' && chance(4))
      goal =
        t +
        object(t) +
        pick([
          ' 합쳐줘',
          ' 모조리 더해줘',
          ' 전부 더해 줘.',
          ' 한번 다 더해 줘',
          ' 합산해 줄래',
          ' 다 합쳐 봐',
        ])
    if (op === 'count' && chance(2))
      goal =
        pick(['몇 ', '총 몇 ', '다 합쳐서 몇 ', '모두 몇 ']) +
        pick(counters) +
        pick([
          '인지 알려 줘',
          '야?',
          '인지 세어줘',
          '나 있을까?',
          '나 될까?',
          '인지 알고 싶어',
          '나 됐어?',
          '이나 되지?',
          '인가요?',
          '나 했지?',
        ])
    if (chance(9) && goal.length > 5) goal = goal.slice(0, -random(3) - 1)
    const join = pick([' ', ' ', ' ', ', ', '. '])
    const focus = chance(5)
      ? goal +
        join +
        condition +
        pick(['', '만', '인 경우만', '만 볼게', '만 보고 싶어.', '만 보면 돼'])
      : condition + join + goal
    const core = analyze(focus)
    if (!core) continue
    const labels = annotate(core, query)
    if (!labels) continue
    // The leading words are deliberately NOT arguments, even when they
    // repeat a noun or contain a question or a number of their own.
    const context = chance(2) ? noun() : thing
    const pre = pick([
      '',
      '',
      '',
      '',
      '아, ',
      '음 ',
      '혹시 ',
      '이번에 ',
      '지금까지 ',
      '어디 보자. ',
      '요새 ',
      '지난번에 ',
      '궁금한 게 있는데 ',
      '내가 ',
      '우리 ' + context + '에서 ',
      context + ' 중에서 ',
      context + '들 중 ',
      context + '만 보면 ',
      context + topic(context) + ' 어떤지 궁금해. ',
      context + object(context) + ' 보고 있는데, ',
      context + '에 관해서 말이야. ',
      '내가 ' + context + '에서 ' + noun() + '한 ' + thing + ' 중에 ',
      noun() + '에서 ' + context + object(context) + ' 샀는데 ',
      '요새 ' + context + '에서 ',
      thing + ' 관련해서 물어볼게. ',
      noun() + ' 말인데, ',
      noun() + ' 얘기인데 ',
      noun() + ' 얼마였지? ',
      t + subject(t) + ' 얼마나 되는지 보려고. ',
      where[0].value + '에 대한 얘기야. ',
      noun() + ' 할 때 ' + where[0].value + '만 생각하면 얼마일까? ',
      noun() + ' 이거 어떻게 됐더라? ',
      random(10) + 1 + '번 정도 있었던 것 같은데. ',
    ])
    const question = pre + focus
    const input = analyze(question)
    if (!input) continue
    const tags = Array(input.tokens.length - labels.tags.length)
      .fill(0)
      .concat(labels.tags)
    rows.push({ input, query, question, tags })
  }
  if (rows.length !== size) throw Error('Cannot construct enough examples')
  return rows
}

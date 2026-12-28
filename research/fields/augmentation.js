// Synthetic utterances teach order and Korean particles. Slot values
// include invented nouns, so the model cannot rely on a domain catalog.
// No official development or test row is read by this generator.
import { analyze, ops, comparisons } from './tokens.js'
import { annotate } from './corpus.js'

function random(seed) {
  let n = seed >>> 0
  return (max) => {
    n = (Math.imul(1664525, n) + 1013904223) >>> 0
    return Math.floor((n * max) / 4294967296)
  }
}
const syllables = Array.from(
  '가강건경고공과광구군금기나남노누단달담당대도동라레력로리마매명문물미민바반방배보부비사산상서선성소수시신실안양여연오요우원유은이인자장점정주지집차채처초카타파품하한해호화회휴'
)
const last = (s) => s.charCodeAt(s.length - 1)
const particle = (s, a, b) => ((last(s) - 0xac00) % 28 ? a : b)

export function invented(n, seed = 76231, expanded = false, varied = false) {
  const int = random(seed)
  const pick = (a) => a[int(a.length)]
  // Unknown syllables stay outside the small vocabulary. Also sample common
  // grammatical syllables *inside* names. A field can end with a particle.
  const other = Array.from(
    '이가을를의만도액량시간수개립율률차값원금비점과명온위함별속산내검색전기기록분회원구역원계품석종실단자율원농부품건한장량득위일총여공연사계균료소합동량여수인'
  )
  const unit = () =>
    varied && int(3)
      ? int(4)
        ? String.fromCharCode(0xac00 + int(11172))
        : pick(other)
      : pick(syllables)
  const noun = (count = 0) => Array.from({ length: count || 2 + int(3) }, unit).join('')
  const column = () =>
    varied && int(4) === 0
      ? noun(int(4) + 1) + ' ' + noun(1 + int(4))
      : expanded
        ? int(5) === 0
          ? noun(2) + ' ' + noun()
          : noun(int(12) === 0 ? 1 : 2 + int(4))
        : int(4)
          ? noun()
          : noun(2) + ' ' + noun(2)
  const rows = []
  for (let k = 0; rows.length < n && k < 20 * n; k++) {
    const count = pick([1, 1, 1, 1, 1, 2, 2, 3]),
      op = pick(ops)
    const where = []
    for (let i = 0; i < count; i++) {
      const cmp = int(2) ? '=' : pick(comparisons)
      const value =
        cmp === '=' && int(4)
          ? noun()
          : expanded && int(5) === 0
            ? String(int(4) + 1) + '.' + String(1 + int(9))
            : String(2 + int(expanded ? 10000 : 500))
      where.push({ column: column(), cmp, value })
    }
    const target = op === 'count' ? null : column()
    const query = { op, target, where }
    function clause({ column: c, cmp, value: v }, i) {
      const more = i < count - 1
      const unit =
        cmp !== '=' && int(3) === 0 ? pick(['개', '명', '건', '원', '점', '일', '분', '도']) : ''
      const a = c + particle(c, '이', '가') + ' ' + v + unit
      const b = c + particle(c, '은', '는') + ' ' + v + unit
      if (expanded && int(13) === 0) return c + ' ' + cmp + ' ' + v + (more ? '이고' : '인 경우')
      if (cmp === '=') {
        if (more)
          return pick([
            a + '이고',
            a + '이면서',
            b + '이고',
            v + ' ' + c + ' 중',
            ...(expanded
              ? [a + '인 ' + noun(2) + ' 중', a + '인 것 중', v + ' ' + c + '에서', a + '이고 또']
              : []),
          ])
        return pick([
          a + '인',
          a + '일 때',
          b + '이고',
          v + ' ' + c + '의',
          v + ' ' + c + '에서',
          a + '인 경우',
          v + ' ' + c + '만',
          a + '인 것 중',
          ...(expanded
            ? [
                a + '인 ' + noun(2) + '의',
                a + '인 ' + noun() + '에서',
                a + '인 ' + noun(2) + '의',
                a + '인 ' + noun(2) + '만 골라',
                a + '면',
                a + '이면',
                a + '일 경우',
                a + '인 ' + noun(2) + '들의',
                a + '인 항목의',
                a + '인 항목 중',
                v + ' ' + c,
                c + ' ' + v + '인 경우',
                ...(varied
                  ? [
                      a + '인 사람의',
                      a + '인 것들만 골라',
                      a + '인 사람들의',
                      a + '인 날의',
                      a + '인 건이',
                      a + '인 ' + noun() + '의',
                      a + '인 ' + noun(2) + '의',
                      a + '인 ' + noun() + ' 중에서',
                      a + '라면',
                      a + '인 걸로',
                      v + ' ' + c + '의',
                      a + '인 ' + noun() + '들 중',
                      a + '로 나온',
                      a + '인 ' + noun() + '만 보면',
                      a + '일 때의',
                    ]
                  : []),
              ]
            : []),
        ])
      }
      const post = {
        '>': ['초과', '넘는', '보다 큰', '보다 높은'],
        '<': ['미만', '보다 적은', '보다 낮은', '보다 작은'],
        '>=': ['이상'],
        '<=': ['이하'],
      }
      if (expanded && int(5) === 0)
        return pick([
          c + ' ' + v + unit + ' ' + post[cmp][0],
          c +
            particle(c, '이', '가') +
            ' ' +
            v +
            unit +
            ' ' +
            post[cmp][0] +
            '인 ' +
            noun(2) +
            ' 중',
        ])
      const end = pick(post[cmp])
      if (end.endsWith('는') || end.endsWith('은') || end.endsWith('큰'))
        return (
          a +
          (end.startsWith('보다')
            ? ''
            : expanded && end === '넘는'
              ? pick([' ', '을 ', '를 '])
              : ' ') +
          end +
          (more
            ? '데'
            : pick([
                '',
                ' 것 중',
                ' 경우',
                ...(expanded ? [' ' + noun(2) + '의', ' 날의', ' 기록의', ' 경우의'] : []),
              ]))
        )
      return (
        a +
        ' ' +
        end +
        (more
          ? '이고'
          : pick([
              '인',
              '인 경우',
              '일 때',
              '이면',
              '인 것 중',
              ...(expanded ? ['', '인 ' + noun(2) + '의', '인 자료에서', '인 경우에'] : []),
            ]))
      )
    }
    const when = where.map(clause).join(pick([' ', ' ', ', ']))
    const t = target
    const wants = {
      count: [
        '몇 건',
        '몇 개인지',
        '건수',
        '총 몇 건인지',
        '전체 건수',
        '개수',
        ...(varied
          ? ['총 몇 건', '몇 개', '모두 몇 명', '몇 건이나 되는지', '전부 몇 개인지']
          : []),
      ],
      list: [
        t,
        t + ' 목록',
        t + ' 명단',
        t + ' 내역',
        t + ' 값',
        ...(varied ? [t, t, t, t + ' 전부', t + ' 리스트', t + '만'] : []),
      ],
      min: ['최소 ' + t, t + ' 최솟값', '최저 ' + t, '가장 낮은 ' + t, t + '의 최소값'],
      max: ['최대 ' + t, t + ' 최댓값', '최고 ' + t, '가장 높은 ' + t, t + '의 최대값'],
      sum: [t + ' 합계', '총 ' + t, t + '의 합', '전체 ' + t, t + ' 총합', t + '을 모두 더한 값'],
      mean: ['평균 ' + t, t + ' 평균', t + '의 평균', '평균 ' + t, t + '의 평균값'],
    }
    const want = pick(wants[op])
    const subject = particle(want, '이', '가')
    const topic = particle(want, '은', '는')
    const ending = pick([
      topic + '?',
      subject + ' 궁금해',
      particle(want, '을', '를') + ' 알고 싶어',
      subject + ' 얼마나 될까?',
      ' 알려줘',
      ' 보여줘',
      ' 구해줘',
      topic + ' 얼마야?',
      '',
    ])
    const prefix = pick([
      '',
      '',
      '',
      '',
      '혹시 ',
      '기록 중에 ',
      '지금까지 ',
      '이번에 ',
      '확인하고 싶은데 ',
    ])
    const tail =
      varied && int(3) === 0
        ? pick([
            topic + '?',
            topic + ' 얼마야?',
            particle(want, '을', '를') + ' 알려줄래',
            subject + ' 어떻게 돼?',
            subject + ' 궁금한데',
            subject + ' 얼만지 궁금해',
            topic,
            topic + ' 얼마인지 알려줘',
            ' 좀 알려줘',
            ' 확인해 줘',
            ' 알려 줘',
            ' 찾아줘',
            '이야?',
            '인가요?',
            ' 좀 볼래',
          ])
        : expanded
          ? pick([
              ending,
              ending,
              ending,
              ending,
              '',
              ' 정도야?',
              subject + ' 알고 싶어',
              subject + ' 궁금해요',
              particle(want, '을', '를') + ' 알고 싶어요',
              ' 알려 주세요',
              topic + ' 얼마나 돼?',
              topic + ' 몇이야?',
            ])
          : ending
    let question = prefix + (int(6) ? when + ' ' + want + tail : want + ' 알려줘, ' + when)
    if (varied && int(6) === 0)
      question = question.replace(
        /([가-힣]+)(이|가|는|을|를|인|의|은|에서|이면|이고|이면서|일)(?= |[?]|$)/g,
        (_, a, b) => (int(2) ? a + ' ' + b : _)
      )
    const input = analyze(question)
    if (!input) continue
    const labels = annotate(input, query)
    if (labels) rows.push({ input, query, question, ...labels })
  }
  if (rows.length !== n) throw Error('Not enough training examples')
  return rows
}

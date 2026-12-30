// Extract a partial oracle independently of the model's axis scores. Only
// explicit clauses can override a predicted axis. Missing clauses stay unknown.
const rules = {
  reduce: [
    ['distinct', /중복없이|겹치지않게|같은.{1,6}한번만|중복제거|한번씩만/],
    ['mean', /평균|회당얼마|한번에보통/],
    [
      'high',
      /최고(?:점|기록|치|가)?|최대(?!\d)|최댓|(?:가장|제일)(?:크|큰|길|긴|높|멀|무거|많|비싼|오래)/,
    ],
    ['low', /최저|최솟|최소(?!\d|몇)|(?:가장|제일)(?:적|작|낮|짧|싼|저렴|가벼|빠른)/],
    ['count', /건수|몇(?:번|건|명|회)|몇개인지|몇개야|몇차례|횟수|몇번이나|세어줘/],
    ['raw', /이름만|명단|목록|제목만|리스트/],
    ['sum', /총액|총합|총점|합계|누계|더해|모두합|합산|누적|다합|합쳐|여태.*얼마/],
  ],
  map: [
    ['mul', /곱(?:해서|한|해|하)|단가.*(?:개수|수량|장수)|(?:개수|수량).*단가|가로.*세로/],
    ['sub', /순이익|차액|순수익|빼서|에서.{1,13}(?:빼|뺀|차감)|매출.*원가/],
    ['add', /에.{1,9}더하|둘을더|더한값|더한결과|둘의합|합친값/],
    ['div', /(?:로|으로)나눈|나눠서|나눈값|나누어/],
  ],
  flag: [
    [
      'negative',
      /아직.*안|하지않|되지않|아닌|안한|못한|표시없는|(?:인|한|된)(?:건|것|사람|날|기록)?(?:은|는|을|를)?(?:제외|빼고)|미(?:완료|제출|납부|반납)/,
    ],
    ['yes', /체크된|한건만|한것만|표시한것|한경우만|된것만|한사람만/],
  ],
  write: [
    [
      'upsert',
      /덮어|갱신|교체|마지막(?:에적은|기록|값|상태)|제일최근|최신(?:정보|상태|값|기록)|새것만|최종.{0,7}만/,
    ],
    ['append', /누적|전부쌓|기존기록도|입력할때마다/],
  ],
  group: [
    ['no', /구분없이|통틀|전체(?:의|합계|평균)|모든기록|전부합쳐/],
    ['yes', /별로|[가-힣]별(?:합|총|평|제|가|최|누|각)|같은.{1,9}끼리|따로따로|각각얼마/],
  ],
}
export function constraints(text, anchors) {
  const s = anchors.plain
  const out = {}
  for (const [axis, choices] of Object.entries(rules)) {
    const evidence = choices.find(([_, re]) => re.test(s))
    if (evidence) out[axis] = evidence[0]
  }
  if (out.map === 'div' && /단위로나눠|기준으로나눠/.test(s)) delete out.map
  if (anchors.n) out.window = 'last'
  const term = anchors.thresholds[0]?.[3]
  if (term)
    out.where = /이상|부터/.test(term)
      ? 'ge'
      : /이하|넘지않|이내/.test(term)
        ? 'le'
        : /미만|안되|낮|작|적/.test(term)
          ? 'lt'
          : 'gt'
  if (/여부|인지체크|했는지체크/.test(s) && !out.flag) out.flag = 'yes'
  if (/이름|명칭|제목|닉네임/.test(s)) out.key = 'yes'
  if (!out.group && out.key && !/별|기준|끼리|마다|따로|각각/.test(s)) out.group = 'no'
  if (
    !out.group &&
    /(?:^|\s)[가-힣]{1,8}(?:마다|별)\s/.test(text) &&
    !/(때|번|회|건|할)마다/.test(s)
  )
    out.group = 'yes'
  return out
}

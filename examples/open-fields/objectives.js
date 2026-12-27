import { isName } from '../../public/expr.js'
import { isProgram } from '../../public/program.js'

// Bind scalar objectives to the requested direction without selecting a
// domain, a default exchange rate or a weighted sum. Only an explicit
// preference for several comparable numbers enables this pass.
const less =
  '낮|작(?=[고은아았으을지게])|적(?=[고은어었으을게])|짧|가볍|가벼|가까|저렴|싸고|싼|싸면'
const more = '높|많|크|큰|커서|커야|컸|길고|길면|길었|길수|긴|넓|두껍|두꺼|멀고|멀면|무겁|무거'
const term = new RegExp(
  '(?:^|[\\s,])([가-힣A-Za-z][가-힣A-Za-z0-9]{0,13})(?:은|는|이|가|도)\\s*' +
    '(?:(?:더|최대한|되도록|가급적|좀|조금|제일|가능하면|상대적으로)\\s*)?' +
    '((?:' +
    less +
    '|' +
    more +
    ')[가-힣]*)',
  'g'
)
const lower = new RegExp('^(?:' + less + ')')
const reserved =
  /^(?:후보|이름|점수합|전체|총합|값|빈칸|미정|기준|비교|것|여기|거기|중|게|수|곳|나|저|이건|그것|저것|둘|둘다|거|이거|같이|차이)$/
export function readObjectives(text) {
  if (typeof text !== 'string' || text.length > 200 || !/[가-힣]/.test(text)) return null
  const raw = text.replace(/\s+/g, '')
  if (
    !/좋겠|좋을까|원해|원하|찾고|찾아|고르|골라|선택|결정|비교|뭐가나|뭐가더|고민|선호|싶어|수록좋/.test(
      raw
    )
  )
    return null
  if (
    /[^\s가-힣A-Za-z,.?!。]|아니|말고|없|않|싫|안돼|못하|아닌|우선|중요|가중|절충|맘에|먼저|반드시|상관없|이상|이하|보다|초과|미만|만큼|사이|절반|대신|평균|둘중하나|최저|최대|최소|하나만|예산|얼마|지난|비율|퍼센트|평소|가장|거의|두배|빼고|또는|거나/.test(
      raw
    )
  )
    return null
  const matches = [...text.matchAll(term)]
  if (matches.length < 2 || matches.length > 4) return null
  const names = new Set()
  const axes = []
  for (const m of matches) {
    const [, name, adjective] = m
    if (!isName(name) || !isName(name + '_반영') || reserved.test(name) || names.has(name))
      return null
    names.add(name)
    axes.push({ name, higher: !lower.test(adjective) })
  }
  const gaps = matches
    .slice(1)
    .map((m, i) => text.slice(matches[i].index + matches[i][0].length, m.index))
  if (gaps.some((chunk) => chunk.replace(/그리고|또한|동시에|또|[\s,]+/g, ''))) return null
  const unused = text.replace(term, ' ').trim()
  if (
    /적당|적절|여야|였으면|좋아야|색은|유무|여부|좋고|괜찮|나쁘|예쁘|아름다|유리|불리|필요해|적어도|제외|골고루/.test(
      raw
    )
  )
    return null
  if (
    /(?:은|는|이|가|도)\s+(?!좋|있|뭐|더|맞|나아|나을|좋을|나은)[가-힣]+(?:[아었]으면|었|해야|지)|[가-힣]+(?:고|며|서|으면)\s+[가-힣]+(?:은|는|이|가|도)\s|가까|가볍|가벼|낮은|적은|저렴|높은|넓은|짧은|불필요|싼|긴\s/.test(
      unused
    )
  )
    return null
  return axes
}

// Generate a comparison from the fields. A dominates B precisely when A
// is at least as good on every active axis and strictly better on one.
// Flatten the Cartesian product to a bounded range, with no nested scope
// capture. Equal records remain visible and all-off retains every option.
export function objectiveProgram(axes) {
  if (!Array.isArray(axes) || axes.length < 2 || axes.length > 4) return null
  const keys = axes.map((a) => a.name)
  if (
    new Set(keys).size !== keys.length ||
    axes.some(
      ({ name, higher }) =>
        typeof name !== 'string' ||
        typeof higher !== 'boolean' ||
        reserved.test(name) ||
        !/^[가-힣A-Za-z][가-힣A-Za-z0-9]{0,13}$/.test(name) ||
        !isName(name) ||
        !isName(name + '_반영')
    )
  )
    return null
  const lines = [
    'app 조건별 비교',
    'section 후보 10개까지 · 높을수록 좋으면 ↑ 낮을수록 좋으면 ↓',
    'text 후보 = ""',
  ]
  for (const key of keys) lines.push('num ' + key + ' = 0')
  const max = 10
  const row = '[trim(후보),' + keys.join(',') + ']'
  const guard = 'len(trim(후보))>0&&len(trim(후보))<=40&&!includes(map(_rows,it[0]),trim(후보))'
  lines.push(
    'state _rows = []',
    'let _n = len(_rows)',
    'button 추가 if _n<' + max + '&&' + guard + ' => _rows=append(_rows,' + row + ');후보=""',
    'alert _n>=' + max + ' => "후보를 더 넣으려면 기존 항목 하나를 지우세요."',
    'alert len(trim(후보))>40 => "후보 이름을 40자 이내로 적으세요."',
    'alert includes(map(_rows,it[0]),trim(후보)) => "이미 추가한 이름입니다."',
    'section 비교에 쓸 조건'
  )
  for (const key of keys) lines.push('check ' + key + '_반영 = true')
  const signs = axes.map(
    ({ name, higher }, i) => name + '_반영?it[' + (i + 1) + ']*' + (higher ? '1' : '(-1)') + ':0'
  )
  lines.push('let _score = map(_rows,[' + signs.join(',') + '])')
  const compare = (sign) =>
    keys.map((_, i) => '_score[floor(it/_n)][' + i + ']' + sign + '_score[it%_n][' + i + ']')
  lines.push(
    'let _weak = filter(range(_n*_n),it%_n!=floor(it/_n)&&' + compare('>=').join('&&') + ')',
    'let _strict = filter(_weak,' + compare('>').join('||') + ')',
    'let _drop = unique(map(_strict,it%_n))',
    'let _best = map(filter(range(_n),!includes(_drop,it)),_rows[it])',
    'section 다른 후보가 모든 조건에서 같거나 낫고 하나라도 앞서면 제외합니다',
    'table 함께 고려할 후보 = ' +
      JSON.stringify(['후보', ...axes.map((a) => a.name + (a.higher ? ' ↑' : ' ↓'))]) +
      ',_best',
    'list 전체 · 누르면 삭제 = _rows => _rows=remove(_rows,i)'
  )
  const source = lines.join('\n')
  return isProgram(source) ? source : null
}

export function compareOptions(text) {
  const axes = readObjectives(text)
  if (!axes) return null
  const source = objectiveProgram(axes)
  if (!source) return null
  const fields = [{ name: '후보', type: '' }, ...axes.map(({ name }) => ({ name, type: '#' }))]
  return Object.freeze({
    fields: Object.freeze(fields.map(Object.freeze)),
    roles: Object.freeze(['compare']),
    outline: 'pareto ' + axes.map((a) => a.name + (a.higher ? '↑' : '↓')).join(' '),
    program: Object.freeze({ type: 'program', source }),
  })
}

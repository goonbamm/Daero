// Train a compact averaged perceptron on annotated utterances. The data
// generator only knows nonce nouns. No demo, test or benchmark imports.
import { writeFileSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { words, roles, features } from '../public/semantic-features.js'

let seed = 82957
const next = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0)
const pick = (options) => options[Math.floor((next() / 2 ** 32) * options.length)]
const choose = (text) => pick(text.split('/'))
const noun = () =>
  Array.from({ length: pick([1, 2, 2, 3, 3, 4]) }, () =>
    String.fromCharCode(0xac00 + (next() % 11172))
  ).join('')
const lang = {
  sum: '합계/총합/합/합산/총량/합친/누적/총/누계/더한/다합친/총액/합쳐/더해/합치면/합하면/합쳐서/합쳤을/누적된',
  mean: '평균/평균치/평균값/평균적으로/평균적인/평균낸/평균내면/평균으로/평균을/평균은/평균내서/평균이/평균과',
  max: '최대/최댓값/최대값/최대치/최고치/최고/최고값/최고점/높았던/많았던/컸던/긴/제일큰/최장',
  min: '최소/최솟값/최소값/최소치/최저치/최저/최저값/낮았던/적었던/작았던/짧은/최단',
  count: '횟수/빈도/몇번/개수/건수/수/몇건/몇개/몇명/몇회/빈도수/몇건이나/몇번이나/몇차례',
  delta: '변화량/증감/증감량/차이/변화폭/얼마나달라졌는지',
  asc: '오름차순/작은/낮은/싼/적은/짧은/빠른/낮을수록/낮은순/낮은순으로/적은순/작을수록',
  desc: '내림차순/큰/높은/비싼/많은/긴/늦은/높을수록/높은순/높은순으로/많은순으로/많은순/클수록',
  signed: '재고/잔량/남았는지/남았나/입출고/남은/넣고/꺼내고/나가고/들어오고/입고/출고',
  done: '끝낸/끝난/완료한/처리한/마친/해낸/완료/미완료/다한/한것/남은것/끝냈는지/처리했는지/체크한',
  deadline: '마감일/마감/기한/마감일자/제출일/기한이/마감일이/기한순/마감순',
  unique: '중복/한번만/중복없이/중복은/겹치지',
}
const lexicon = new Set(Object.values(lang).flatMap((x) => x.split('/')))
const suffix = () => choose('/은/는/이/가/도/를/을/와/과/의/////만/이랑')
const op = (label, ending = '') => label + ':' + choose(lang[label]) + ending
const item = (label, ending = '') => label + ':' + noun() + ending
const context = () =>
  choose(
    '///오늘/혹시/요즘/매일/앞으로/우리/지난번/이번/내가/수첩에/여러/기록한/기록해둔/지난번에/정리할때/각각/다른/각/어느/어떤/이번에/내/나는/저는/이번엔'
  )
const end = () =>
  choose(
    '///알려줘/좀 알려줘/비교하고 싶어/얼마야/궁금해/궁금해서/알 수 있을까/좀 보고 싶어/한눈에 보고 싶어/정리해 줘/각각 궁금해/확인하고 싶어/나눠서 보고 싶어/뽑아줘/보여줄래/기록해 두고 싶어/보면 좋겠어/어떤지/어떻게 다른지/비교할래/보려면/보고 싶다/알고 싶어/보여 줘/알려 줘/비교해 줘/궁금하거든/할 수 있을까/궁금하다/보자/찾고 싶어/어땠는지/계산해 줘/싶은데/싶은데요/좀 볼 수 있을까/알려줄래/한눈에 보려면/두고 싶어/뽑아 줘/보고 싶은데/알려 줄 수 있어/알고 싶다/볼래/어디가 제일/좋겠어/가장/어떻게 되는지/얼마나 되는지/보고싶어/봤으면 좋겠어/보고 싶어요/궁금해요/따로 보고 싶어/있었는지/나오는지/쭉 보고 싶어/비교해 보고 싶어/부탁해/순서대로/줄 세워 줘/같이/같이 보고 싶어/누가 앞서는지/한눈에/한번에/얼마나 될까'
  )
const key = () => item('key', choose('별/별로/별로/마다/마다/별/별/별로/별로는/끼리/별로도'))
const subject = () => choose('은/는/이/가/의///을/를')
const field = () =>
  (pick([true, false, false, false]) ? item('field') + ' ' : '') + item('field', subject())
function metric() {
  const m = pick(['sum', 'min', 'max', 'mean', 'mean', 'sum', 'delta', 'count'])
  if (m === 'count')
    return choose('/기록/발생/신청/접수/전체/방문/주문/몇/관찰/참여') + ' ' + op(m, suffix())
  return pick([
    op(m) + ' ' + field(),
    field() + ' ' + op(m, suffix()),
    field() + ' ' + op(m, suffix()),
    field() + ' ' + op(m) + ' 값',
    field() + ' ' + op(m) + ' 얼마나 되는지',
    op(m) + ' ' + field(),
    field() + ' ' + op(m) + ' 값이 얼마인지',
    field() + ' ' + op(m) + ' ' + choose('얼마나/어떻게/어느 정도'),
  ])
}
function phrase() {
  const group = pick([
    key(),
    key(),
    key(),
    key(),
    key() + ' ' + key(),
    item('key', choose('와/과/하고/이랑')) + ' ' + key(),
    choose('어떤/어느/각') + ' ' + item('key', subject()),
    item('key', choose('로/으로')) + ' ' + choose('묶어서/나눠서/구분해서/나눠/묶어/구분해'),
  ])
  const metricList = pick([
    metric(),
    metric(),
    metric(),
    metric() + ' ' + choose('그리고/이랑/하고/와/랑/또//') + ' ' + metric(),
    field() + ' ' + op('sum', '과') + ' ' + op('mean'),
    field() + ' ' + op('min', '와') + ' ' + op('max'),
    field() + ' ' + op('mean', '과') + ' ' + op('max'),
    op('min', '와') + ' ' + op('max') + ' ' + field(),
    field() + ' ' + choose('전부/다/모두') + ' ' + op('sum'),
  ])
  const sort = pick([
    '',
    '',
    '',
    '',
    '',
    choose('제일/가장//') +
      ' ' +
      op(pick(['asc', 'desc']), choose('///으로')) +
      ' ' +
      choose('곳부터/순으로/순서로/순/게/먼저/데부터/것부터/순서대로'),
  ])
  const part = choose(
    '////각/그동안/매번/지난/모든/각각/나눠/따로/기록한/측정한/한번에/남긴/매일/지금까지/모아/누가/쌓인/적어둔/기록해둔/기록을/기록에서/계속/확인한/모아서/따로따로'
  )
  const main = pick([
    group + ' ' + part + ' ' + metricList,
    group + ' ' + metricList,
    group + ' ' + metricList,
    group + ' ' + part + ' ' + metricList,
    metricList + ' ' + group,
    metricList + ' ' + group,
    group +
      ' ' +
      field() +
      ' ' +
      op(pick(['sum', 'mean'])) +
      ' ' +
      op(pick(['desc', 'asc'])) +
      ' 순',
    group + ' ' + op('count', '와') + ' ' + metric(),
    item('key', subject()) + ' ' + op('done') + ' 것과 아직 해야 하는 것',
    item('key', subject()) + ' ' + op('deadline') + ' 순서대로 놓고 ' + op('done') + ' 건 표시',
    group + ' ' + op('signed') + ' 수량이 얼마나 되는지',
    group + ' ' + op('unique') + ' ' + op('count'),
    pick([
      '여기 근처 어디가 좋아',
      '내일 몇 시에 만나',
      '사진에서 읽어 줘',
      '번호 알려줘',
      '다시 바꿔줘',
      '안녕',
      '내일 비 올까',
      '아무 말이나',
      '서버에 전송해 줘',
      '오늘 회의가 있어',
      '어서 와',
      '오늘 저녁 뭐 먹을까',
    ]),
  ])
  return [
    context(),
    choose('/////오늘은/한 달 동안/지난달/좀/지금/모아둔/매주/매달/여기서/하루/요새/관리하는'),
    main,
    sort,
    end(),
  ].join(' ')
}
const vocab = new Set()
const corpus = Array.from({ length: 9000 }, () =>
  phrase()
    .trim()
    .split(/\s+/)
    .flatMap((piece) => {
      const [tag, raw] = piece.includes(':') ? piece.split(':') : ['skip', piece]
      return words(raw).map((word, i) => {
        const role = i === 0 ? tag : 'skip'
        if (role !== 'key' && role !== 'field') vocab.add(word)
        return [word, roles.indexOf(role)]
      })
    })
)
// Mix independent operators too so contextual features cannot substitute
// a frequent neighbor for the actual operation word.
for (let i = 0; i < 1200; i++) {
  corpus.push(
    Array.from({ length: 4 }, () => {
      const label = pick(Object.keys(lang))
      return [choose(lang[label]) + suffix(), roles.indexOf(label)]
    })
  )
}
const dictionary = [...vocab].filter((w) => !lexicon.has(w)).sort()
const table = new Map()
const samples = []
for (const sentence of corpus) {
  const rows = features(
    sentence.map(([w]) => w),
    vocab,
    lexicon
  )
  for (const [i, [, target]] of sentence.entries()) {
    samples.push([
      rows[i].map((k) => {
        if (!table.has(k))
          table.set(k, {
            n: 0,
            coef: new Int32Array(roles.length),
            total: new Float64Array(roles.length),
          })
        const f = table.get(k)
        f.n++
        return f
      }),
      target,
    ])
  }
}
let step = 0
const sums = new Int32Array(roles.length)
for (let epoch = 0; epoch < 5; epoch++) {
  for (const [row, target] of samples) {
    sums.fill(0)
    step++
    for (const f of row) if (f.n >= 4) for (let j = 0; j < roles.length; j++) sums[j] += f.coef[j]
    let best = 0
    for (let j = 1; j < sums.length; j++) if (sums[j] > sums[best]) best = j
    if (best === target) continue
    for (const f of row) {
      f.coef[target]++
      f.coef[best]--
      f.total[target] += step
      f.total[best] -= step
    }
  }
}
const weights = {}
for (const [name, f] of table) {
  if (f.n < 4) continue
  const pairs = []
  f.coef.forEach((c, i) => {
    const w = Math.round((c - f.total[i] / step) * 8)
    if (w) pairs.push(i, w)
  })
  if (pairs.length) weights[name] = pairs
}
const dest = new URL('../public/semantic-weights.js', import.meta.url)
const source =
  '// Generated by scripts/semantic.js.\nexport const vocabulary = ' +
  JSON.stringify(dictionary) +
  '\nexport const lexicon = ' +
  JSON.stringify([...lexicon].sort()) +
  '\nexport const weights = ' +
  JSON.stringify(weights) +
  '\n'
if (process.argv.includes('--check')) assert.equal(readFileSync(dest, 'utf8'), source)
else writeFileSync(dest, source)
console.log(
  corpus.length,
  'sentences,',
  samples.length,
  'tokens,',
  Object.keys(weights).length,
  'features,',
  Buffer.byteLength(source),
  'bytes'
)

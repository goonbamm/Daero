import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { make } from '../relations/training/generator.mjs'
import { trainingDigest, trainingShapes, compare } from '../relations/novelty/index.mjs'
import { encode } from '../relations/codec.js'
import { norm, read, save, sha, byID } from './catalog.mjs'
import { records } from './build.mjs'

const folder = process.argv[2]
const load = (dataset, k) =>
  read(resolve(folder, dataset), k + '.jsonl')
    .trimEnd()
    .split('\n')
    .map(JSON.parse)
const lookup = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const rows = (dataset) => {
  const raw = byID(load(dataset, 'requests'))
  const targets = load(dataset, 'targets')
  const cases = byID(load(dataset, 'cases').map((pair) => ({ id: pair.scene.id, ...pair })))
  return targets.map((item) => ({
    ...item,
    text: raw.get(item.id).text,
    scene: cases.get(item.root).scene,
    dataset,
  }))
}
const bank = { dev: rows('dev'), train: rows('train') }
const training = make(8192)
const checksum = JSON.parse(lookup('relations/results/proof-8192.json')).cohorts.train.sha256
assert.equal(sha(JSON.stringify(training)), checksum)
const paths = [
  'relations/field/data/requests.json',
  'relations/dev/first.json',
  'relations/dev/more.json',
  'relations/dev/out.json',
  'flow/open.json',
  'wiring/open.json',
  'tiny/goals.json',
  'transformer/goals.json',
  'decomposition/open.json',
  ...['', '2', '3'].map((k) => 'unseen/cases' + k + '/free.jsonl'),
  'acoustic/incremental/context/data/free.jsonl',
  'acoustic/incremental/scope/data/free.jsonl',
  'acoustic/blind.jsonl',
  'acoustic/goals.jsonl',
]
function historicalTexts(path) {
  const body = lookup(path)
  const rows = path.endsWith('.jsonl') ? body.trim().split('\n').map(JSON.parse) : JSON.parse(body)
  const texts = rows.flatMap((x) =>
    typeof x === 'string' ? [x] : x.text ? [x.text] : x.request ? [x.request] : [x.a, x.b]
  )
  for (const t of texts) assert.equal(typeof t, 'string', path)
  return texts
}
const prior = Object.fromEntries(paths.map((k) => [k, historicalTexts(k)]))
prior.relations8192 = training.map((x) => x.text)
const digits = (s) => norm(s).replace(/\p{N}+/gu, '0')
const historical = new Set(Object.values(prior).flat().map(norm))
const historicalMasked = new Set([...historical].map(digits))
// The optional local variants were authored after the main split. They must
// not inflate its size or enter its surface statistics.
function compareManual() {
  const locals = records('./routing/boundary.jsonl').map(({ root, cue, manual }) => {
    const item = bank.train.find((x) => x.root === root && x.action === 'limit')
    assert(item.text.includes(cue))
    return digits(item.text.replace(cue, manual))
  })
  assert.equal(new Set(locals).size, 80)
  assert(locals.every((x) => !historicalMasked.has(x)))
  return { manual: locals.length, priorHitsAfterNumberRemoval: 0 }
}
function grams(s) {
  const x = digits(s)
  return new Set(Array.from({ length: Math.max(0, x.length - 2) }, (_, i) => x.slice(i, i + 3)))
}
function compareText() {
  const xs = [...bank.dev, ...bank.train]
  const postings = new Map()
  const overlaps = [],
    nearest = []
  const priorHits = [],
    keyed = new Map()
  const names = xs.map((r) => grams(r.text))
  let between = 0,
    within = 0
  for (const [i, row] of xs.entries()) {
    assert(!historical.has(norm(row.text)), 'prior exact match ' + row.id)
    if (historicalMasked.has(digits(row.text))) priorHits.push(row.id)
    const key = digits(row.text)
    if (keyed.has(key) && keyed.get(key).root !== row.root)
      overlaps.push([keyed.get(key).id, row.id])
    keyed.set(key, row)
    const count = new Map()
    for (const term of names[i]) {
      const index = postings.get(term) ?? []
      for (const j of index) if (xs[j].root !== row.root) count.set(j, (count.get(j) || 0) + 1)
      index.push(i)
      postings.set(term, index)
    }
    for (const [j, shared] of count) {
      const score = (2 * shared) / (names[i].size + names[j].size)
      const cross = xs[j].dataset !== row.dataset
      if (cross) between = Math.max(between, score)
      else within = Math.max(within, score)
      if (score >= 0.6 || (cross && score > 0.18)) {
        nearest.push({
          a: xs[j].id,
          b: row.id,
          left: xs[j].root,
          right: row.root,
          dice: +score.toFixed(4),
          cross,
        })
      }
    }
  }
  const ranked = nearest.sort((a, b) => b.dice - a.dice)
  return {
    prior: Object.fromEntries(Object.entries(prior).map(([k, xs]) => [k, xs.length])),
    priorDistinct: historical.size,
    priorExactMatches: 0,
    priorHitsAfterNumberRemoval: priorHits,
    normalizedDistinct: new Set(xs.map((r) => norm(r.text))).size,
    equalAfterNumberRemoval: overlaps,
    nearestAcross: +between.toFixed(4),
    nearestWithin: +within.toFixed(4),
    inspect: ranked.filter((r) => r.dice >= 0.6),
    closestAcross: ranked.filter((r) => r.cross).slice(0, 8),
  }
}

function graphs() {
  const groups = {}
  const yes = new Set()
  for (const dataset of ['dev', 'train']) {
    const cases = load(dataset, 'cases')
    const forms = cases.flatMap(({ scene, solutions }) =>
      solutions.map((s) => {
        const f = s.fingerprint.at(-1)
        const result = compare(encode(scene.title, s.slots), { slot: f.slot, column: f.column })
        assert.equal(result.results[0].core, f.core)
        return {
          core: f.core,
          unresolved: f.ambiguous,
          seen: result.status === 'seen',
          id: scene.id + '-' + s.side,
        }
      })
    )
    const count = (rows) => new Set(rows.map((r) => r.core)).size
    const pairs = Object.fromEntries(
      cases.map(({ scene, solutions }) => [
        scene.id,
        solutions
          .map((s) => s.fingerprint.at(-1).core)
          .sort()
          .join('/'),
      ])
    )
    groups[dataset] = {
      forms,
      pairs,
      stats: {
        n: forms.length,
        distinct: count(forms),
        resolved: count(forms.filter((x) => !x.unresolved)),
        seenBefore: count(forms.filter((x) => x.seen)),
        resolvedOutsidePrior: count(forms.filter((x) => !x.seen && !x.unresolved)),
      },
    }
    if (dataset === 'dev') for (const f of forms) yes.add(f.core)
  }
  const common = new Set(groups.train.forms.filter((f) => yes.has(f.core)).map((x) => x.core))
  const pairs = []
  const append = new Map()
  for (const [id, signature] of Object.entries({ ...groups.dev.pairs, ...groups.train.pairs })) {
    if (append.has(signature)) pairs.push([append.get(signature), id])
    append.set(signature, id)
  }
  return {
    trainingDigest,
    trainingShapes,
    dev: groups.dev.stats,
    train: groups.train.stats,
    shared: common.size,
    samePair: pairs,
  }
}
// Paired direction probe. The two texts share the writer, topic and input
// inventory. Compare them only within a root and within a rewrite style.
function probe(xs) {
  const byPair = Object.groupBy(
    xs.filter((x) => x.action === 'build'),
    (x) => x.root + '/' + x.index
  )
  const list = Object.values(byPair).map((pair) => {
    assert.equal(pair.length, 2)
    const [a, b] = pair.toSorted((x, y) => x.side - y.side)
    assert.equal(a.side, 0)
    assert.equal(b.side, 1)
    const vector = ({ scene, text }) => {
      const count = (regexp) => text.match(regexp)?.length ?? 0
      return [
        text.length,
        text.split(/\s+/).length,
        count(/[0-9]+/g),
        count(/[.,!?·]/g),
        count(/\s/g),
        Number(text.includes(scene.title)),
        scene.fields.filter((f) => norm(text).includes(norm(f[1]))).length,
        scene.fields.length,
        Number(scene.origin === 'designed'),
      ]
    }
    const v = vector(a),
      u = vector(b)
    const pos = Number(a.root.slice(1))
    const fold = a.dataset === 'dev' ? (pos <= 8 ? 1 : pos <= 24 ? 2 : 3) : Math.ceil(pos / 16)
    return { root: a.root, style: a.index, fold, diff: v.map((x, i) => u[i] - x) }
  })
  const rates = (entries) =>
    Number((entries.reduce((n, x) => n + x, 0) / entries.length).toFixed(4))
  const folds = Array.from(new Set(list.map((x) => x.fold))).sort()
  const cols = {
    length: [0],
    surface: [0, 1, 2, 3, 4, 5, 6, 7, 8],
    mentions: [5, 6],
    topicAndAuthor: [7, 8],
  }
  const result = {}
  for (const [name, features] of Object.entries(cols)) {
    const predictions = list.map((row) => {
      const training = list.filter((x) => x.fold !== row.fold)
      const score = features.reduce((s, i) => {
        const direction = training.reduce((n, x) => n + x.diff[i], 0)
        const scale = training.reduce((n, x) => n + x.diff[i] ** 2, 0)
        return scale ? s + (row.diff[i] * direction) / scale : s
      }, 0)
      return { correct: score > 0 ? 1 : score < 0 ? 0 : 0.5, ...row }
    })
    result[name] = {
      all: rates(predictions.map((x) => x.correct)),
      byBatch: folds.map((k) =>
        rates(predictions.filter((x) => x.fold === k).map((x) => x.correct))
      ),
      byStyle: Array.from(new Set(list.map((x) => x.style)))
        .sort()
        .map((i) => rates(predictions.filter((x) => x.style === i).map((x) => x.correct))),
    }
  }
  return { paired: list.length, results: result }
}
const report = {
  relationsTraining: checksum,
  text: compareText(),
  graphs: graphs(),
  surface: { dev: probe(bank.dev), train: probe(bank.train) },
  appendix: compareManual(),
}
save(folder, 'audit.json', JSON.stringify(report, null, 2) + '\n')
console.log(
  JSON.stringify(
    {
      detail: report.graphs,
      text: report.text.normalizedDistinct,
      flags: report.text.inspect.length,
      similar: report.text.nearestAcross,
      probe: report.surface,
    },
    null,
    2
  )
)

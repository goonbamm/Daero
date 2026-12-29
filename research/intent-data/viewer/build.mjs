// Build a self-contained reader. Copy only public code and reviewed synthetic data.
import { build } from 'esbuild'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { byID, read, sha } from '../catalog.mjs'
import { records } from '../build.mjs'
import { jsonl, resultDir } from '../export.mjs'

const [root, file] = process.argv.slice(2)
if (!root || !file) throw Error('Usage: node viewer/build.mjs DATA OUT.html')
const local = (p) => new URL(p, import.meta.url)
const asset = (p) => readFileSync(local('../../../public/' + p))
const txt = (p) => readFileSync(local(p), 'utf8')
const expected = (key) => JSON.parse(read(resultDir, key + '.json'))
const checked = (dir, digests, suffix = '') => {
  for (const [k, hash] of Object.entries(digests)) assert.equal(sha(read(dir, k + suffix)), hash, k)
}
const dev = resolve(root, 'dev')
const original = expected('original-report')
const folder = resolve(root, 'original')
checked(folder, original.sha256)
const lineage = records('./discovery/lineage.jsonl')
const originals = jsonl(folder, 'apps.jsonl').map((app) => ({
  ...app,
  related: lineage.find((row) => row.origin === app.id),
}))
assert.equal(originals.length, original.examples)
const tv = expected('turn-report'),
  audio = expected('speech-report'),
  clean = expected('dev-report'),
  extra = expected('fresh-report')
checked(root, expected('export-report').sha256)
checked(dev, tv.sha256, '.jsonl')
checked(dev, audio.sha256, '.jsonl')
checked(root, { 'fresh.jsonl': extra.results })
checked(dev, { 'grading.jsonl': clean.details })
const pairs = [],
  choices = []
const review = JSON.parse(read(root, 'review.json'))
const ids = byID(review.rows)
const supplementary = byID(records('./sources/fresh.jsonl'))
assert.equal(sha(readFileSync(local('../sources/fresh.jsonl'))), extra.source)
const extraAnswers = byID(jsonl(root, 'fresh.jsonl'))
const labels = byID([...records('./speech/cues.jsonl'), ...records('./viewer/labels.jsonl')])
const observed = jsonl(dev, 'grading.jsonl')
const streams = byID(jsonl(dev, 'streams.jsonl'))
const speech = jsonl(dev, 'speech-grades.jsonl')
const turns = jsonl(dev, 'turn-grades.jsonl')
const cues = byID(jsonl(dev, 'turn-targets.jsonl'))
const experiments = {}
for (const part of ['dev', 'train']) {
  const dir = resolve(root, part)
  checked(dir, expected(part + '-manifest').sha256)
  const requests = byID(jsonl(dir, 'requests.jsonl'))
  const targets = jsonl(dir, 'targets.jsonl')
  for (const { scene, solutions, differences } of jsonl(dir, 'cases.jsonl')) {
    const { id } = scene
    const { labels: names, units, shared, tails } = labels.get(id)
    assert(names.every((x) => x.length > 0) && names.length === 2 && units.length === 2)
    const apps = solutions.map(({ side, submit, write, source }) => ({
      source,
      submit,
      write,
      name: names[side],
      unit: units[side],
    }))
    const logs = [
      { rows: scene.events, distinct: differences },
      { rows: supplementary.get(id).events, distinct: extraAnswers.get(id).differences },
    ]
    const { title, fields, goals } = scene
    const samples = targets.filter((t) => t.root === id)
    if (part === 'train') {
      for (const t of samples)
        if (ids.has(t.id)) choices.push({ ...t, text: requests.get(t.id).text })
    } else {
      const outcomes = solutions.map(({ side }) => {
        const g = observed.find((x) => x.root === id && x.side === side)
        assert(g)
        const mark = (offer) => (offer.hit ? '통과' : offer.offered ? '불일치' : '제안 없음')
        return [mark(g.release), mark(g.research)]
      })
      const captures = speech
        .filter((x) => x.root === id)
        .map((x) => {
          const { asr } = streams.get(x.id)
          return {
            voice: x.voice,
            side: x.side,
            ms: x.ms,
            changes: asr.changes,
            last: asr.last,
            exact: x.exact,
            marks: [x.releaseStream.last, x.researchStream.last, x.direct.last],
          }
        })
      const trials = turns.filter((x) => x.root === id)
      const draft = cues.get(trials[0].id).draft
      assert(captures.length === 4 && trials.length === 6)
      experiments[id] = { outcomes, captures, shared, tails, draft, trials }
    }
    pairs.push({ id, title, fields, goals, apps, logs })
  }
}
assert.equal(pairs.length, 160)
assert.equal(choices.length, 60)
const report = {
  clean,
  original,
  lineage: Object.fromEntries(
    ['aligned', 'specified', 'changed'].map((k) => [
      k,
      lineage.filter((r) => r.relation === k).length,
    ])
  ),
  latency: expected('latency-report'),
  audio,
  turns: tv,
  extra,
  train: expected('train-manifest'),
  dev: expected('dev-manifest'),
}
const model = JSON.stringify({ pairs, choices, review, experiments, report, originals }).replaceAll(
  '<',
  '\\u003c'
)
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(local('./app.js'))],
  write: false,
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
  minify: true,
  bundle: true,
})
// The corpus only uses inputs, tables and lists. Omit the unused mountain illustration.
const widgets = asset('widgets.css').toString().replace("url('./valley.webp')", 'none')
const logo = asset('logo.svg').toString('base64')
const parts = {
  model,
  widgets,
  logo,
  css: txt('style.css'),
  js: outputFiles[0].text,
  license: txt('../../../LICENSE'),
}
assert(!/<\/script/i.test(parts.js))
const html = txt('index.html').replace(/\{\{(\w+)\}\}/g, (_, key) => {
  assert(Object.hasOwn(parts, key), key)
  return parts[key]
})
assert(!/https?:\/\//.test(parts.css + widgets))
writeFileSync(file, html)
console.log('Reader', Buffer.byteLength(html), sha(html))

// An offline reader, deliberately separate from the playground build.
// Only the reader has access to the test prompts, answers and measurements.
import { build } from 'esbuild'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { jsonl } from '../research/generation/score.js'
import { replayFrames } from '../research/goals/timeline.js'
import {
  spoken,
  interactive,
  stage,
  relative,
  end,
  distribution,
} from '../research/goals/statistics.js'
const read = (path) => readFile(path, 'utf8')
const data = 'research/results/goals/'
const fixtures = 'research/goals/'
const one = (name) => jsonl('research/' + name + '.jsonl')
const corpus = await one('goals/wishes')
const originals = [...(await one('generation/prompts')), ...(await one('generation/holdout'))]
const [, ...old] = await one('results/generation/guided-Qwen3-4B-Instruct-2507')
const sets = []

for (const [file, name] of [
  ['retest-zipformer-ko-review-early', '한국어 연습'],
  ['vosk-en', '영어 연습'],
  ['field-zipformer-ko-review-early', '새 음성 · 처음'],
  ['retest-field-zipformer-ko-review-early', '새 음성 · 개선 후'],
]) {
  const field = file.includes('field-')
  const retest = file.startsWith('retest-')
  const requests = field ? await one('goals/field') : corpus
  const { logs } = JSON.parse(await read(data + file + '.json'))
  const saved = JSON.parse(await read(data + file + '-frames.json'))
  const cases = logs.map((row, i) => {
    const { id, speaker, final, passed, finished, lost, wrong, review, capture } = row
    const frames = replayFrames(row, i, saved)
    return {
      request: requests.find((c) => c.id === id).request,
      id,
      speaker,
      frames,
      end: end(row),
      asrEnd: final,
      final: row.done ?? final,
      model: !!capture,
      raw: capture ? [capture.formula, capture.raw].filter(Boolean).join('\n') : '',
      passed,
      finished,
      lead: relative(row),
      lost,
      wrong,
      review: review?.[3] ?? false,
    }
  })
  sets.push({ speech: true, field, retest, name, cases, summary: spoken(logs) })
}

for (const [suite, name] of [
  ['release', '기존 20개'],
  ['open', '새 요청 · 처음'],
  ['open-retest', '새 요청 · 개선 후'],
  ['fresh', '최종 20개'],
]) {
  const [, ...rows] = await jsonl(data + suite + '.jsonl')
  const cases =
    suite === 'release' ? originals : await one(suite === 'fresh' ? 'goals/fresh' : 'goals/open')
  const previous = suite === 'release' ? distribution(old.map((r) => r.doneMs)).p50 : null
  sets.push({
    name,
    suite,
    previous,
    summary: interactive(rows),
    slow: interactive(rows.filter((r) => r.route === 'model')),
    cases: rows.map((row) => ({
      request: cases.find((c) => c.id === row.id).request,
      id: row.id,
      stage: row.route === 'local' && !row.source ? 'other' : stage(row),
      source: row.source,
      ...row.ui,
      raw: [row.formula, row.text].filter(Boolean).join('\n'),
    })),
  })
}
const result = await build({
  entryPoints: [fixtures + 'study.js'],
  write: false,
  bundle: true,
  minify: true,
  target: 'es2022',
  platform: 'browser',
  format: 'iife',
})
const css = (await read('public/widgets.css')).replace("url('./valley.webp')", 'none')
const license = (await read('LICENSE')).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
const page = (await read(fixtures + 'study.html'))
  .replace('/* components */', () => css)
  .replace(
    '<!-- data -->',
    () =>
      '<script type="application/json" id="data">' +
      JSON.stringify(sets).replaceAll('<', '\\u003c') +
      '</script>'
  )
  .replace(
    '<!-- script -->',
    () =>
      '<script>' + result.outputFiles[0].text.replaceAll(/<\/script/gi, '<\\/script') + '</script>'
  )
  .replace('<!-- license -->', () => '<pre>' + license + '</pre>')
await mkdir('dist', { recursive: true })
await writeFile('dist/Genlet-goals.html', page)
console.log('Genlet-goals.html', sets.map((s) => s.cases.length).join(' + '), 'trials')

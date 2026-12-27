// An offline reader, deliberately separate from the playground build.
// Only the reader has access to the test prompts, answers and measurements.
import { build } from 'esbuild'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { jsonl } from '../research/generation/score.js'
import { replayFrames } from '../research/goals/timeline.js'
import { contract, interpretation } from '../research/goals/contract.js'
import {
  spoken,
  entries,
  entryTime,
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
  ['retest-field-zipformer-ko-review-early-refine', '새 음성 · 개선 후'],
  ['speakers-field-zipformer-ko-review-early-refine', '새 음성 · 다른 화자'],
])
  await addSpeech(file, name)

async function addSpeech(file, name) {
  const everyday = file.startsWith('everyday-')
  const field = file.includes('field-')
  const retest = file.startsWith('retest-')
  const speakers = file.startsWith('speakers-')
  const requests = everyday
    ? await one('goals/everyday')
    : field
      ? await one('goals/field')
      : corpus
  const { logs } = JSON.parse(await read(data + file + '.json'))
  const saved = JSON.parse(await read(data + file + '-frames.json'))
  const cases = logs.map((row, i) => {
    const { id, speaker, final, passed, finished, lost, wrong, review, capture } = row
    const frames = replayFrames(row, i, saved)
    const sample = requests.find((c) => c.id === id)
    return {
      request: sample.request,
      contract: contract(sample),
      mismatch: passed && interpretation(sample, frames.at(-1).specs[0]?.source),
      id,
      speaker,
      frames,
      end: end(row),
      asrEnd: final,
      final: Math.max(row.checked ?? 0, row.done ?? 0, end(row), final),
      done: row.done ?? final,
      refined: row.refined,
      displayed: row.displayed,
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
  sets.push({ speech: true, field, retest, speakers, everyday, name, cases, summary: spoken(logs) })
}

for (const [suite, name] of [
  ['final', '기존 20개'],
  ['open', '새 요청 · 처음'],
  ['open-retest', '새 요청 · 개선 후'],
  ['fresh', '마지막 20개 · 처음'],
  ['fresh-retest', '마지막 20개 · 개선 후'],
  ['fresh-full', '마지막 20개 · 4B 단독'],
])
  await addText(suite, name)

async function addText(suite, name) {
  const everyday = suite === 'everyday'
  const [, ...rows] = await jsonl(data + suite + '.jsonl')
  const cases =
    suite === 'final'
      ? originals
      : await one(
          everyday ? 'goals/everyday' : suite.startsWith('fresh') ? 'goals/fresh' : 'goals/open'
        )
  const previous = suite === 'final' ? distribution(old.map((r) => r.doneMs)).p50 : null
  sets.push({
    name,
    suite,
    previous,
    everyday,
    summary: interactive(rows),
    slow: interactive(rows.filter((r) => r.route === 'model')),
    cases: rows.map((row) => ({
      request: cases.find((c) => c.id === row.id).request,
      contract: contract(cases.find((c) => c.id === row.id)),
      mismatch:
        row.ui.passed &&
        interpretation(
          cases.find((c) => c.id === row.id),
          row.source
        ),
      id: row.id,
      stage: row.route === 'local' && !row.source ? 'other' : stage(row),
      source: row.ui.blocked ? null : row.source,
      ...row.ui,
      raw: [row.formula, row.text].filter(Boolean).join('\n'),
    })),
  })
}
// Observation questions share the same clocks for speech. Text was
// measured through a DOM exercise, with no separate stop timestamp.
const questionSets = [
  ['questions-pilot-text', '연습 12개'],
  ['questions-challenge-text', '텍스트 · 처음'],
  ['retest-questions-challenge-text', '텍스트 · 개선 후'],
  ['questions-challenge-zipformer-ko-review-early-refine', '음성 · 처음'],
  ['retest-questions-challenge-zipformer-ko-review-early-refine', '음성 · 개선 후'],
  ['guarded-questions-challenge-zipformer-ko-review-early-refine', '음성 · 표시 조정'],
  ['questions-more-text', '새 텍스트 16개'],
  ['questions-more-zipformer-ko-review-early-refine', '새 음성 8건'],
  ['before-questions-order-zipformer-ko-review-early-refine', '정렬 방향을 기다림'],
  ['questions-order-zipformer-ko-review-early-refine', '먼저 기록하기'],
  ['tail-questions-order-zipformer-ko-review-early-refine', '끝소리 미리 읽기'],
  ['words-tail-questions-order-zipformer-ko-review-early-refine', '표현·인식 개선 후'],
  ['questions-ending-zipformer-ko-review-early-refine', '새 질문 · 기본'],
  ['tail-questions-ending-zipformer-ko-review-early-refine', '새 질문 · 미리 읽기'],
  ['words-tail-questions-ending-zipformer-ko-review-early-refine', '새 질문 · 개선 후'],
]
for (const [suite, name] of questionSets) {
  const root = 'research/results/questions/' + suite
  const { questions, synthetic, logs } = JSON.parse(await read(root + '.json'))
  const tasks = await one('questions/' + questions)
  const frozen = synthetic && JSON.parse(await read(root + '-frames.json'))
  const passes = logs.filter((r) => r.passed)
  const summary = synthetic
    ? spoken(logs)
    : {
        n: logs.length,
        passed: passes.length,
        within250: passes.filter((r) => r.finished <= 250).length,
        verified: distribution(passes.map((r) => r.finished)),
      }
  if (questions === 'order' || questions === 'ending') summary.entries = entries(logs)
  const cases = logs.map((row, i) => {
    const { id, passed, finished, source } = row
    const task = tasks.find((t) => t.id === id && (!t.speaker || t.speaker === row.speaker))
    const info = { id, passed, finished, request: task.request, contract: contract(task) }
    if (!synthetic) return { ...info, stage: source ? 'local' : 'other', source, first: row.ready }
    return {
      ...info,
      ...(summary.entries
        ? { entry: row.entry ?? null, entered: entryTime(row), tails: row.tails ?? 0 }
        : {}),
      speaker: row.speaker,
      frames: replayFrames(row, i, frozen),
      end: end(row),
      asrEnd: row.final,
      done: row.final,
      final: Math.max(row.checked, end(row), row.final),
      refined: row.refined,
      lead: relative(row),
      lost: row.lost,
      wrong: row.wrong,
      review: !!row.review?.[3],
      ...(row.wordChanged ? { original: row.review[1] } : {}),
    }
  })
  sets.push({
    questions,
    suite,
    name,
    cases,
    summary,
    speech: synthetic,
    retest: suite.startsWith('retest-'),
  })
}

// Keep the historical positions stable and link the new paired trials in both directions.
await addSpeech('everyday-words-tail-field-zipformer-ko-review-early-refine', '생활 목표 · 음성')
await addText('everyday', '생활 목표 · 글')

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

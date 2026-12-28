// Replay short.json against the archived first attempts, plus the accepted decoder alone.
// Usage: CHROMIUM_PATH=/usr/bin/chromium node research/transformer/short-actions.mjs [base.html gru.html transformer.html]
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { chromium } from 'playwright'
import { createMachine } from '../../public/program.js'

const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8')
const hash = (data) => createHash('sha256').update(data).digest('hex')
const goals = JSON.parse(read('short.json'))
const predictions = JSON.parse(read('predictions.json'))
const [meta, ...runs] = read('short-runs.jsonl').trim().split('\n').map(JSON.parse)
const paths = process.argv.slice(2)
if (!paths.length)
  paths.push(
    '/tmp/base.html',
    '/tmp/gru.html',
    new URL('../../dist/Daero-transformer.html', import.meta.url)
  )
const builds = paths.map((p) => readFileSync(p))
assert.deepEqual(builds.map(hash), meta.html)
assert.equal(hash(read('short.json')), meta.goals)
assert.deepEqual(meta.arms, ['baseline', 'GRU', 'Transformer'])
assert.equal(goals.length, 12)
assert.equal(runs.length, goals.length * 6)
for (const [i, r] of runs.entries()) {
  const n = Math.floor(i / 6)
  assert.equal(r.id, goals[n].id)
  assert.equal(r.i, n + 1)
  assert.equal(r.j, i % 6)
  assert.equal(r.arm, (n + Math.min(r.j, 5 - r.j)) % 3)
}

const split = [
  [3, 18000],
  [4, 13500],
]
// Only S01 returned a widget. Serve the exact offline build, and require the
// same first screen and inspector configuration before interacting with it.
async function widget(browser, goal, row, trace) {
  assert.equal(goal.id, 'S01')
  const page = await browser.newPage({
    locale: 'ko-KR',
    viewport: meta.desktop,
    reducedMotion: 'reduce',
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  try {
    const url = 'http://localhost/'
    await page.route('**/*', (r) =>
      r.request().url() === url
        ? r.fulfill({ body: builds[row.arm], contentType: 'text/html; charset=utf-8' })
        : r.abort()
    )
    await page.goto(url)
    await page.locator('#text').evaluate((input, text) => {
      input.value = text
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.form.requestSubmit()
    }, goal.text)
    const surface = page.locator('#surface')
    assert.equal(await surface.innerText(), row.screen)
    await page.locator('#process').click()
    const config = await page
      .locator('#process-view details')
      .filter({ hasText: '도구 설정 보기' })
      .locator('code')
      .textContent()
    assert.deepEqual(JSON.parse(config), JSON.parse(row.tools))
    await page.locator('#live').click()
    async function fill(label, value) {
      await surface.getByLabel(label, { exact: true }).fill(String(value))
      trace.push({ set: label, value })
    }
    await fill('총액', 54000)
    for (const [people, answer] of split) {
      await fill('인원', people)
      trace.push({
        screen: await surface.innerText(),
        observed: await surface.locator('strong').innerText(),
        expected: '1인당 ' + answer.toLocaleString('ko-KR') + '원',
      })
    }
    assert.deepEqual(errors, [])
  } finally {
    await page.close()
  }
}

function exercise(id, source, trace, labelIssues, notes) {
  const vm = createMachine(source)
  trace.push({ title: vm.title, initial: vm.view })
  function find(kind, pattern = /./) {
    const matches = vm.view.filter((v) => v.kind === kind && pattern.test(v.label))
    assert.equal(matches.length, 1, 'Missing or ambiguous ' + kind + ' ' + pattern)
    return matches[0]
  }
  function set(label, value) {
    assert(vm.set(label, value))
    trace.push({ set: label, value })
  }
  function press(label, index) {
    const accepted = vm.press(label, index)
    trace.push({ press: label, index, accepted })
    assert(accepted)
  }
  function add(value) {
    set(find('text').label, value)
    press('추가')
  }
  function check(observed, expected) {
    const outputs = vm.view.filter((v) => ['show', 'table', 'list', 'meter'].includes(v.kind))
    trace.push({ outputs, observed, expected })
  }
  const show = () => find('show').value
  const deletion = () => find('list', /삭제/)
  const single = (v) => (Array.isArray(v) && v.length === 1 ? v[0] : v)
  switch (id) {
    case 'S01':
      set('총액', 54000)
      for (const [people, answer] of split) {
        set('인원', people)
        check(show(), answer)
      }
      break
    case 'S02': {
      // Exercise pick at three deterministic points, then replace every candidate.
      const names = ['민지', '지호', '수아']
      names.forEach(add)
      function draw(sample) {
        const random = Math.random
        try {
          trace.push({ random: sample })
          Math.random = () => sample
          press('추첨')
        } finally {
          Math.random = random
        }
        return single(find('show', /선정|추첨/).value)
      }
      for (const [i, sample] of [0, 0.5, 0.999].entries()) check(draw(sample), names[i])
      for (let i = 0; i < 3; i++) press(deletion().label, 0)
      add('윤호')
      check(draw(0.5), '윤호')
      break
    }
    case 'S03': {
      if (vm.title.includes('질몇단떴'))
        labelIssues.push('질몇단떴 is a broken fragment in the title, buttons and counter.')
      const button = find('button', /추가/).label
      check(show(), 0)
      for (let i = 1; i <= 5; i++) {
        press(button)
        check(show(), i)
      }
      break
    }
    case 'S04': {
      const items = () => deletion().value.map(single)
      for (const item of ['두부', '계란', '대파']) add(item)
      check(items(), ['두부', '계란', '대파'])
      press(deletion().label, 1)
      check(items(), ['두부', '대파'])
      add('우유')
      check(items(), ['두부', '대파', '우유'])
      break
    }
    case 'S07':
      set(find('num', /^정가/).label, 38000)
      for (const [rate, price] of [
        [20, 30400],
        [15, 32300],
      ]) {
        set('할인율', rate)
        check(show(), price)
      }
      break
    case 'S08':
      notes.push('The single-line field is given even the multiline input directly in the VM.')
      for (const [text, count] of [
        ['오늘 날씨 좋다', 6],
        ['오늘 날씨 좋다\n산책 가자!', 11],
      ]) {
        add(text)
        check(show(), count)
      }
      break
    case 'S09':
      for (const [fahrenheit, celsius] of [
        [356, 180],
        [392, 200],
      ]) {
        set(find('num').label, fahrenheit)
        press('추가')
        check(
          vm.view.filter((v) => v.kind === 'show').map((v) => v.value),
          [celsius]
        )
      }
      break
    case 'S10': {
      const score = () => vm.view.filter((v) => v.kind === 'show').map((v) => v.value)
      check(score(), [0, 0])
      for (const [i, side] of ['우리', '우리', '상대', '상대', '상대'].entries()) {
        set('점수', 1)
        set('내용', side)
        press('추가')
        if (i === 2) check(score(), [2, 1])
        if (i === 4) check(score(), [2, 3])
      }
      break
    }
    case 'S11':
      if (find('show').label === '결과')
        notes.push('Generic result label, no % sign. Require percentage-scale values.')
      else if (find('show').label === '증감률')
        labelIssues.push('Cost change fields instead of pages read and total pages.')
      set(find('num', /전체|기존비용/).label, 320)
      for (const [pages, percent] of [
        [80, 25],
        [200, 62.5],
      ]) {
        set(find('num', /부분|변경비용/).label, pages)
        check(show(), percent)
      }
      break
    default:
      throw Error('Unexpected accepted program ' + id)
  }
}

const reasons = {
  S08: 'Counts distinct logged entries instead of non-whitespace characters.',
  S09: 'Logs the input without a Celsius result.',
  S10: 'Reports one overall mean without two independently updated scores.',
  S11: 'Reports percentage change instead of the percentage read.',
}
const results = []
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
try {
  for (const goal of goals) {
    const { id, text, criteria } = goal
    const raw = predictions.filter((p) => p.id === id)
    assert.equal(raw.length, 1)
    const [p] = raw
    assert.equal(p.text, text)
    const first = meta.arms.map((arm, i) => ({
      ...runs.find((r) => r.id === id && r.arm === i),
      armName: arm,
    }))
    first.push({
      armName: 'model-only',
      declined: !p.accepted,
      source: p.accepted ? p.source : null,
      route: 'raw',
    })
    for (const row of first) {
      const { armName: arm, j, route, declined, source, tools } = row
      const trace = [],
        labelIssues = [],
        notes = []
      let failure = null
      if (declined) {
        failure =
          arm === 'model-only'
            ? p.source
              ? 'Decoder candidate rejected'
              : 'No decoder candidate'
            : row.status || row.message || 'Declined'
      } else {
        assert.deepEqual(row.errors ?? [], [])
        if (source) exercise(id, source, trace, labelIssues, notes)
        else if (tools) await widget(browser, goal, row, trace)
        else throw Error('Missing artifact ' + id + ' ' + arm)
        const checks = trace.filter((step) => 'expected' in step)
        assert(checks.length)
        if (checks.some(({ observed, expected }) => !isDeepStrictEqual(observed, expected)))
          failure = reasons[id] ?? 'Observed values differ from the action scenario.'
      }
      const passed = !failure
      results.push({
        id,
        arm,
        j,
        route,
        declined,
        passed,
        strict: passed && !labelIssues.length,
        failure,
        missing: passed ? null : criteria,
        labelIssues,
        notes,
        trace,
      })
    }
  }
} finally {
  await browser.close()
}
const summary = [...meta.arms, 'model-only'].map((arm) => {
  const rows = results.filter((r) => r.arm === arm)
  const ids = rows.filter((r) => r.passed).map((r) => r.id)
  const strictIds = rows.filter((r) => r.strict).map((r) => r.id)
  return {
    arm,
    n: rows.length,
    passed: ids.length,
    ids,
    strict: strictIds.length,
    strictIds,
    declines: rows.filter((r) => r.declined).length,
  }
})
console.log(
  JSON.stringify(
    {
      scope:
        'Exploratory short goals. First browser submissions and separately accepted decoder programs. Strict excludes malformed labels. S11 requires 25 and 62.5, irrespective of the percent glyph.',
      goals: meta.goals,
      html: meta.html,
      summary,
      results,
    },
    null,
    2
  )
)

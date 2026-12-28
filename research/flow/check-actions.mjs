// Post-freeze UI checks for the five surviving targeted candidates, not a timing run.
// Run from repo root with CHROMIUM_PATH=/usr/bin/chromium node research/flow/check-actions.mjs
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

const file = (name) => new URL(name, import.meta.url)
const read = (name) => JSON.parse(readFileSync(file(name)))
const goals = read('targeted.json')
const keys = read('targeted-review.json.key.json')
const first = read('targeted-first.json')
const meta = JSON.parse(readFileSync(file('targeted-runs.jsonl'), 'utf8').split('\n')[0])
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
assert.equal(hash(readFileSync(file('targeted.json'))), meta.goals)
const builds = Object.fromEntries(
  meta.arms.map((arm, i) => {
    const bytes = readFileSync('dist/Daero-' + arm + '.html')
    assert.equal(hash(bytes), meta.html[i])
    return [arm, bytes.toString()]
  })
)

const scenarios = {
  T02: {
    sample: 'B',
    fields: ['수량'],
    defaults: { 상한: 25 },
    initial: [[16], [25], [40]],
    change: 'undo and re-enter',
    next: [19],
    values: [{ 평균: '22' }, { 평균: '20' }],
  },
  T06: {
    sample: 'B',
    fields: ['항목', '단가', '수량'],
    initial: [
      ['가', 4000, 3],
      ['나', 6500, 2],
      ['다', 3000, 5],
    ],
    change: 'undo and re-enter',
    next: ['다', 3000, 3],
    values: [{ 최소: '12,000' }, { 최소: '9,000' }],
    tables: [15000, 9000].map((third, i) => ({
      '선택한 기록': [
        ['항목', '단가', '수량', '곱한 값'],
        ['가', 4000, 3, 12000],
        ['나', 6500, 2, 13000],
        ['다', 3000, i ? 3 : 5, third],
      ],
    })),
  },
  T07: {
    sample: 'B',
    fields: ['입력_소요_시간'],
    defaults: { 초과_소요_시간: 30 },
    add: '기록',
    initial: [[29], [30], [31], [31], [39]],
    change: 'edit in place',
    index: 2,
    next: [30],
    values: [{ 건수: '3' }, { 건수: '2' }],
  },
  T11: {
    sample: 'A',
    fields: ['이름', '분류'],
    defaults: { 수량: 0 },
    initial: [
      ['토요일', '소설'],
      ['토요일', '소설'],
      ['토요일', '시집'],
      ['일요일', '소설'],
      ['일요일', '시집'],
      ['일요일', '시집'],
      ['일요일', '시집'],
    ],
    change: 'append',
    next: ['일요일', '소설'],
    tables: [1, 2].map((n) => ({
      '그룹별 결과': [
        ['이름', '분류', '건수'],
        ['토요일', '소설', 2],
        ['토요일', '시집', 1],
        ['일요일', '소설', n],
        ['일요일', '시집', 3],
      ],
    })),
  },
  T13: {
    sample: 'B',
    fields: ['이름', '점수'],
    initial: [
      ['민지', 100],
      ['민지', 140],
      ['선우', 120],
      ['하늘', 90],
      ['하늘', 130],
    ],
    change: 'append',
    next: ['하늘', 170],
    tables: [110, 130].map((mean, i) => ({
      '그룹별 결과': [
        ['이름', '평균'],
        ['민지', 120],
        ['선우', 120],
        ['하늘', mean],
      ],
      '공동 선두 포함': [
        ['이름', '평균'],
        ...(i
          ? [['하늘', 130]]
          : [
              ['민지', 120],
              ['선우', 120],
            ]),
      ],
    })),
  },
}
const display = (v) => v.toLocaleString('ko-KR')
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
const runs = []
try {
  for (const [id, test] of Object.entries(scenarios)) {
    const { sample, fields, initial, next, change } = test
    const { name } = keys.find((v) => v.id === id && v.sample === sample)
    const { text } = goals.find((v) => v.id === id)
    const reference = first.find((v) => v.id === id && v.name === name)
    for (const viewport of [meta.desktop, meta.mobile]) {
      const page = await browser.newPage({
        viewport,
        locale: 'ko-KR',
        offline: true,
        reducedMotion: 'reduce',
      })
      page.setDefaultTimeout(3000)
      const run = {
        id,
        sample,
        name,
        viewport,
        change,
        fields,
        actions: 0,
        checkpoints: [],
        errors: [],
      }
      runs.push(run)
      page.on('pageerror', (e) => run.errors.push(e.message))
      page.on('console', (msg) => {
        if (msg.type() === 'error') run.errors.push(msg.text())
      })
      const start = performance.now()
      try {
        await page.setContent(builds[name])
        await page.fill('#text', text)
        await page.locator('#text').evaluate((el) => el.form.requestSubmit())
        const surface = page.locator('#surface')
        run.route = await page.locator('#route').innerText()
        assert.equal(run.route, reference.route)
        await page.locator('#process').click()
        const code = page
          .locator('#process-view details')
          .filter({ hasText: '실행 코드 보기' })
          .locator('code')
        assert.equal(await code.textContent(), reference.source)
        await page.locator('#live').click()
        run.sourceMatched = true
        const records = surface.locator('.pg-list button:visible')
        const field = (label) => surface.locator('[data-variable="' + label + '"]')
        const click = async (name) => {
          await surface.getByRole('button', { name, exact: true }).click()
          run.actions++
        }
        const expected = []
        async function enter(row, edit = false) {
          for (const [i, value] of row.entries()) {
            await field(fields[i]).fill(String(value))
            run.actions++
          }
          await click(edit ? '수정 저장' : test.add || '추가')
          const record = (id === 'T11' ? [...row, 0] : row).map(display).join(' · ')
          if (edit) expected[test.index] = record
          else expected.push(record)
        }
        async function check(stage, index) {
          const snapshot = await surface.evaluate((node) => ({
            records: [...node.querySelectorAll('.pg-list button')]
              .filter((b) => b.checkVisibility())
              .map((b) => b.innerText),
            values: Object.fromEntries(
              [...node.querySelectorAll('.pg-value output')].map((o) => [
                o.getAttribute('aria-label'),
                o.innerText,
              ])
            ),
            tables: Object.fromEntries(
              [...node.querySelectorAll('.pg-table')].map((t) => [
                t.caption.innerText,
                [...t.rows].map((row) => [...row.cells].map((cell) => cell.innerText)),
              ])
            ),
            overflow: document.documentElement.scrollWidth > innerWidth,
          }))
          run.checkpoints.push({ stage, ...snapshot })
          assert.equal(await surface.locator('.pg-error:visible,[aria-invalid=true]').count(), 0)
          assert.equal(
            await surface
              .locator('.pg-value output:not(:visible),.pg-table :is(th,td):not(:visible)')
              .count(),
            0
          )
          assert.deepEqual(snapshot.records, expected)
          assert.equal(snapshot.overflow, false)
          for (const [key, value] of Object.entries(test.defaults || {}))
            assert.equal(await field(key).inputValue(), String(value))
          if (index !== undefined) {
            assert.deepEqual(snapshot.values, test.values?.[index] || {})
            const tables = Object.fromEntries(
              Object.entries(test.tables?.[index] || {}).map(([name, rows]) => [
                name,
                rows.map((row) => row.map(display)),
              ])
            )
            assert.deepEqual(snapshot.tables, tables)
          }
        }
        for (const row of initial) {
          await enter(row)
          if (expected.length === 1) await check('first record')
        }
        await check('initial', 0)
        if (id === 'T13') {
          mkdirSync(file('screens/'), { recursive: true })
          await page.screenshot({
            path: file('screens/T13-' + viewport.width + '.png').pathname,
            fullPage: true,
          })
        }
        if (change === 'undo and re-enter') {
          await click('실행 취소')
          expected.pop()
          await check('undo')
        }
        if (change === 'edit in place') {
          await records.nth(test.index).click()
          run.actions++
          assert.equal(await field(fields[0]).inputValue(), '31')
        }
        await enter(next, change === 'edit in place')
        await check('changed', 1)
      } catch (e) {
        run.errors.push(e.message)
      } finally {
        run.elapsedMs = Math.round(performance.now() - start)
        await page.close()
        console.log(id, viewport.width, run.actions, run.elapsedMs, run.errors)
      }
    }
  }
} finally {
  await browser.close()
  writeFileSync(
    file('actions.json'),
    JSON.stringify({ browser: browser.version(), runs }, null, 2) + '\n'
  )
}
if (runs.some((r) => r.errors.length)) process.exitCode = 1

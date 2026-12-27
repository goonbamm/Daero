// Post-exposure test. Start a fresh offline page for each trial so a
// previous program can never substitute for the one the planner returned.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { readFile } from 'node:fs/promises'
import { lines, sha } from '../research/purpose/audit.js'
import { plan } from '../public/index.js'
import { study } from '../research/purpose/notebook.js'
import axe from 'axe-core'

const source = await readFile('research/purpose/corpus/paper.jsonl', 'utf8')
assert.equal(sha(source), 'cd97e956172d3c60e66522746055cfbc60b69ae379477f175a78d8aaa6d56c56')
const app = await readFile('dist/index.html', 'utf8')
const unanswerable = new Set([
  'n04',
  'n06',
  'n10',
  'n12',
  'n14',
  'n15',
  'n17',
  'n18',
  'n22',
  'n23',
  'n24',
])
const [archived] = study(['retest'])
assert.equal(archived.sha, 'e99f63fb4ba32c38fb56a1a69fa2d128b7eb8a79296fa58f747227de27816dd4')
assert.deepEqual(new Set(archived.rows.filter((r) => !r.result).map((r) => r.id)), unanswerable)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
const errors = []
const successes = []
try {
  const context = await browser.newContext({
    offline: true,
    locale: 'ko-KR',
    viewport: { width: 375, height: 850 },
    reducedMotion: 'reduce',
  })
  for (const { id, request } of lines(source)) {
    const out = plan(request)
    if (unanswerable.has(id)) {
      assert.equal(out, null, id)
      continue
    }
    assert.equal(out?.[0]?.type, 'program', id)
    const page = await context.newPage()
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('request', (r) => {
      if (/^https?:/.test(r.url())) errors.push('External request')
    })
    page.setDefaultTimeout(3000)
    await page.setContent(app)
    const root = page.locator('#surface')
    const field = (name) => root.getByLabel(name, { exact: true })
    const fill = async (data) => {
      for (const [key, value] of Object.entries(data)) await field(key).fill(value)
    }
    const button = root.getByRole('button', { name: '추가', exact: true })
    const add = async (data) => {
      await fill(data)
      await button.click()
    }
    const list = (i) => root.locator('.pg-list').nth(i)
    const click = async (i, label) => list(i).locator('button').filter({ hasText: label }).click()
    const results = () => root.locator('output').allTextContents()
    const visible = () =>
      root.locator('tbody tr').evaluateAll((rows) => rows.map((r) => r.cells[0].textContent))
    try {
      await page.fill('#text', request)
      await page.press('#text', 'Enter')
      await root.locator('.program').waitFor({ state: 'visible' })
      if (id === 'n01') {
        await add({ '할 일': '치아바타', 날짜: '2030-07-01', 시각: '20:30' })
        assert.match(await list(0).innerText(), /20:30/)
        await click(0, '치아바타')
        assert.match(await list(1).innerText(), /치아바타.*20:30/)
      } else if (id === 'n02') {
        await fill({ 시작일: '2030-01-01' })
        assert.deepEqual((await results()).slice(0, 2), ['2030-01-05', '2030-01-12'])
        await fill({ 시작일: '2030-01-06' })
        assert.deepEqual((await results()).slice(0, 2), ['2030-01-12', '2030-01-19'])
      } else if (id === 'n03') {
        assert.equal(await field('기준 도').inputValue(), '20')
        for (const n of [19, 20, 21]) {
          await fill({ '온도 도': String(n) })
          assert.equal((await results())[0], n > 20 ? '해당' : '해당 없음')
        }
      } else if (id === 'n05' || id === 'n09' || id === 'n16') {
        const key = id === 'n09' ? '항목' : '이름'
        const first = id === 'n09' ? '돗자리' : '해나',
          second = id === 'n09' ? '접이의자' : '윤수'
        for (const v of [first, second]) await add({ [key]: v })
        await click(0, first)
        assert.ok(!(await list(0).innerText()).includes(first))
        assert.ok((await list(0).innerText()).includes(second))
        assert.ok((await list(1).innerText()).includes(first))
        if (id !== 'n16') await click(1, first)
        await click(0, second)
        assert.ok((await list(1).innerText()).includes(second))
        assert.ok((await list(id === 'n16' ? 1 : 0).innerText()).includes(first))
        if (id === 'n05') assert.match(await root.innerText(), /운전가능/)
      } else if (id === 'n07') {
        await add({ '확인할 일': '온실 풀 확인', 날짜: '2030-05-02' })
        assert.ok(await button.isDisabled())
        await click(0, '온실')
        assert.ok(await button.isDisabled())
        await add({ 날짜: '2030-05-03' })
        assert.match(await list(0).innerText(), /05-03/)
        assert.match(await list(1).innerText(), /05-02/)
      } else if (['n08', 'n11', 'n21'].includes(id)) {
        const key = { n08: '본문', n11: '기록', n21: '특징' }[id]
        if (id === 'n08') await fill({ 목표일: '2030-07-01', 목표시각: '22:30' })
        const values =
          id === 'n21' ? ['갈색 단추', '청록색 줄무늬'] : ['원인과 결과\n가설', '목차와 실험']
        for (const [i, v] of values.entries()) {
          if (id === 'n21') await fill({ 이름: ['가디건', '티셔츠'][i] })
          await add({ [key]: v })
          assert.equal(await field(key).inputValue(), '')
        }
        const cells = await list(0).locator('.pg-cell').allTextContents()
        assert.equal(cells.length, 2)
        for (const [i, v] of values.entries()) assert.ok(cells[i].includes(v))
        if (id === 'n21') {
          assert.ok(cells[0].includes('가디건') && cells[1].includes('티셔츠'))
        } else if (id === 'n08') {
          assert.equal((await results())[0], String(values.join('').length))
          assert.equal(await field('목표시각').inputValue(), '22:30')
        }
      } else if (id === 'n13') {
        for (const 날짜 of ['2030-04-02', '2030-04-03'])
          await add({ '할 일': '외부 놀이', 날짜, 시각: '08:30' })
        await click(0, '04-02')
        assert.match(await list(0).innerText(), /외부 놀이.*04-03/)
        assert.match(await list(1).innerText(), /외부 놀이.*04-02/)
      } else if (id === 'n19') {
        for (const [n, free, comfortable] of [
          ['무대', false, true],
          ['복도', true, false],
          ['창가', true, true],
        ]) {
          await field('비어있음').setChecked(free)
          await field('편안함').setChecked(comfortable)
          await add({ 장소: n })
        }
        assert.deepEqual(await visible(), ['창가'])
        await click(0, '무대')
        await add({ 장소: '무대' })
        assert.deepEqual(await visible(), ['창가', '무대'])
      } else if (id === 'n20') {
        await fill({ 기준일: '2024-01-04' })
        await add({ 날짜: '2023-12-31', '지출액 원': '9700' })
        await add({ 날짜: '2024-01-01', '지출액 원': '5100' })
        assert.equal((await results())[0], '5,100')
        await add({ 날짜: '2024-01-07', '지출액 원': '1200' })
        assert.equal((await results())[0], '6,300')
        await fill({ 기준일: '2023-12-30' })
        assert.equal((await results())[0], '9,700')
      } else throw Error('Missing behavior check ' + id)
      if (['n02', 'n08', 'n19', 'n20'].includes(id)) {
        await page.addScriptTag({ content: axe.source })
        const issues = await page.evaluate(async () =>
          (
            await window.axe.run(document.querySelector('#surface'), {
              runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'],
            })
          ).violations.map((v) => v.id)
        )
        assert.deepEqual(issues, [])
      }
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        'overflow'
      )
      successes.push(id)
    } catch (e) {
      console.error(id, (await root.innerText()).slice(0, 240))
      throw e
    } finally {
      await page.close()
    }
  }
  assert.equal(successes.length, 13)
  assert.deepEqual(errors, [])
  console.log(
    'Notebook post-exposure,',
    successes.length + '/24 solved, 11 declined. Live checks:',
    successes.join(' ')
  )
} finally {
  await browser.close()
}

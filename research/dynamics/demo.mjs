// Run with Node 22+: node research/dynamics/demo.mjs NEW_DIR
// Override DAERO_ROOT or CHROMIUM when running outside this workspace.
// Development examples only.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'

const root = resolve(process.env.DAERO_ROOT ?? fileURLToPath(new URL('../../', import.meta.url)))
assert(process.argv[2] && !process.argv[2].startsWith('--'), 'Pass a new directory')
const dest = resolve(process.argv[2])
const require = createRequire(join(root, 'package.json'))
const { build } = require('esbuild')

const source = (name) => readFile(join(root, name), 'utf8')
const asset = async (name, mime) =>
  'data:' + mime + ';base64,' + (await readFile(join(root, 'public', name))).toString('base64')
const goals = [
  ['rows', '재고 관리', '창고 재고를 수량만큼 입고 출고하고 재고보다 많이 출고하지 못하게 해줘'],
  ['history', '입장 제한', '정원 12명인 강의실 입장 퇴장 버튼을 만들고 정원이 차면 입장을 막아줘'],
  ['coins', '잔액 보호', '입금과 출금 금액을 입력하고 잔액이 부족하면 출금을 막아줘'],
  ['checklist', '결과 집계', '성공 실패 버튼으로 합계랑 성공률을 표시하고 초기화'],
]
const ideas = [['history', '대기 순서', '대기자 이름을 등록하고 순서대로 호출하고 삭제']]
const examples = [
  ['checklist', '이름 추첨', '후보 이름을 중복 없이 추가하고 추첨'],
  ['timer', '연습 점수', '점수를 기록해서 최근 두 건 평균과 전체 최고점 보여줘'],
]
const request = goals[0][2]
const { createDynamics } = await import(pathToFileURL(join(root, 'research/dynamics/planner.mjs')))
const planner = createDynamics()
const { specs, path, graph } = planner.inspect(request)
assert.equal(path, 'dynamics')
assert(graph?.length)
assert.deepEqual(planner(request), specs)
assert.equal(specs[0].type, 'program')
await mkdir(dest)
function attachDynamics(book, inspectPlanner) {
  const box = document.querySelector('#guard-details')
  const input = document.querySelector('#text')
  const output = box.querySelector('div')
  const terms = {
    state: '저장 상태',
    input: '입력',
    inc: '증가',
    dec: '감소',
    reset: '초기화',
    room: '남은 자리',
    reached: '도달 여부',
    transfer: '이체',
    main: '주 상태',
    aux: '보조 상태',
    both: '두 상태',
    one: '한 번에 1',
    field: '입력값 사용',
    cost: '교환 비용',
    floor: '잔량 부족 시 차단',
    cap: '상한 초과 시 차단',
  }
  function describe(x, i) {
    const parts = [x.op, x.target, x.source, x.guard]
      .filter((v) => v && v !== 'none')
      .map((v) => terms[v] || v)
    if (x.value > 0) parts.push('기준 ' + x.value)
    return i + 1 + '. ' + (x.label ? x.label + ' → ' : '') + parts.join(' · ')
  }
  let last
  function display() {
    const text = input.value.trim()
    box.hidden = !text || last?.text !== text
    if (box.hidden || !box.open) return
    const r = last.result
    output.textContent =
      r.path === 'dynamics'
        ? ['Daero Dynamics · 그래프', ...r.graph.map(describe)].join('\n')
        : '기존 Nodes 경로'
  }
  box.ontoggle = display
  function planner(text, base) {
    const result = inspectPlanner.inspect(text, base)
    if (input.value.trim() === text.trim()) last = { text: text.trim(), result }
    return result.specs
  }
  return Object.assign(book, {
    planner,
    interimPlanner: planner,
    guard: inspectPlanner.guard ?? book.guard,
    display,
  })
}
// Like scripts/build.js, inline resources and supply an injected withTransformer hook.
// App initialization and the example shortcuts call ordinaryBook.planner directly.
// Use the same planner for these as for committed and interim typed requests.
const inject = join(dest, 'hook.mjs')
await writeFile(
  inject,
  `import { createDynamics } from ${JSON.stringify(join(root, 'research/dynamics/planner.mjs'))}
export function withTransformer(book) {
  return (${attachDynamics.toString()})(book, createDynamics())
}
`
)
const options = {
  absWorkingDir: root,
  bundle: true,
  write: false,
  minify: true,
  charset: 'utf8',
  platform: 'browser',
  target: 'es2022',
}
const viewer = (await build({ ...options, entryPoints: ['public/widgets.js'], format: 'esm' }))
  .outputFiles[0].text
// Supply a development request for startup in the temporary bundle only.
const original = await source('public/app.js')
const entry = original
  .replace(
    /const examples = \[.*?\nlet worker =/s,
    () =>
      'const examples = ' +
      JSON.stringify(examples) +
      '\nconst goals = ' +
      JSON.stringify(goals) +
      '\nconst ideas = ' +
      JSON.stringify(ideas) +
      '\nlet worker ='
  )
  .replace("ideas.find(([, label]) => label === '유리 공예')[2]", 'goals[0][2]')
  .replace('  current = specs', '  current = specs\n  book.display()')
  .replace('  if (!next) {', '  if (!next) {\n    book.display()')
assert(entry.includes(request) && entry.includes('book.display()'))
const bundled = await build({
  ...options,
  stdin: { contents: entry, resolveDir: join(root, 'public'), sourcefile: 'app.js' },
  inject: [inject],
  metafile: true,
  format: 'iife',
  define: {
    GENLET_VIEWER: JSON.stringify(viewer),
    GRAPH_BUILD: 'false',
    WIRING_BUILD: 'undefined',
    FLOW_BUILD: 'undefined',
    TINY_PLANNER: 'undefined',
  },
})
let html = (await source('public/index.html')).replace(
  '<html lang="ko">',
  '<html lang="ko" data-static>'
)
for (const name of ['process', 'style', 'widgets']) {
  let css = await source('public/' + name + '.css')
  if (name === 'widgets')
    css = css.replaceAll('./valley.webp', await asset('valley.webp', 'image/webp'))
  html = html.replace(
    `<link rel="stylesheet" href="./${name}.css" />`,
    () => `<style${name === 'widgets' ? ' id="widget-css"' : ''}>${css}</style>`
  )
}
const license = await source('LICENSE')
html = html
  .replace(
    '</head>',
    `<style>
    #guard-details {margin-top:12px;font-size:13px;line-height:1.7;color:var(--gray);overflow-wrap:anywhere}
    #guard-details summary {cursor:pointer;color:var(--blue);font-weight:600}
    #guard-details div {padding:8px 0;white-space:pre-wrap}
  </style></head>`
  )
  .replace(
    '<div role="status" id="message"',
    `<details id="guard-details" hidden>
    <summary>입력과 결과가 어떻게 연결되나요?</summary><div></div>
  </details><div role="status" id="message"`
  )
  .replace('<link rel="preload" as="image" href="./valley.webp" />', '')
  .replaceAll('./logo.svg', await asset('logo.svg', 'image/svg+xml'))
  .replace('<script type="module" src="./app.js"></script>', '')
  .replace(
    '</body>',
    () => '<script>' + bundled.outputFiles[0].text + '</script>\n<!--\n' + license + '-->\n</body>'
  )
assert(!html.includes('src="./') && !html.includes('href="./'))
const name = 'Daero-Dynamics.html'
await writeFile(join(dest, name), html)
if (process.argv.includes('--build-only')) process.exit()
const { chromium } = require('playwright')
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
})
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ offline: true, viewport: { width, height: 900 } })
    page.setDefaultTimeout(4000)
    await page.setContent(html)
    const surface = page.locator('#surface')
    const press = (name) => surface.getByRole('button', { name, exact: true }).click()
    const field = surface.getByLabel('수량', { exact: true })
    const out = surface.getByRole('button', { name: '출고', exact: true })
    const values = () => surface.locator('.pg-value output').allTextContents()
    await field.fill('4')
    assert(await out.isDisabled())
    await press('입고')
    assert((await values()).includes('4'))
    await field.fill('5')
    assert(await out.isDisabled())
    await field.fill('3')
    await press('출고')
    assert((await values()).includes('1'))
    await press('실행 취소')
    assert((await values()).includes('4'))
    await page.locator('#guard-details summary').click()
    assert((await page.locator('#guard-details div').innerText()).includes('Dynamics'))
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
    await page.locator('[data-idea]').nth(1).click()
    for (let i = 0; i < 12; i++) await press('입장')
    assert(await surface.getByRole('button', { name: '입장', exact: true }).isDisabled())
    assert.deepEqual(await values(), ['12', '0'])
    await press('퇴장')
    assert.deepEqual(await values(), ['11', '1'])
    await page.locator('[data-idea]').nth(2).click()
    await surface.getByLabel('금액', { exact: true }).fill('30')
    await press('입금')
    assert.deepEqual(await values(), ['30'])
    await press('출금')
    assert.deepEqual(await values(), ['0'])
    await page.locator('[data-idea]').nth(3).click()
    await press('성공')
    await press('실패')
    assert((await values()).includes('50'))
    console.log('PASS', width)
    await page.close()
  }
} finally {
  await browser.close()
}

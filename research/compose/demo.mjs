// Run with Node 22+: node research/compose/demo.mjs NEW_DIR
// Override DAERO_ROOT or CHROMIUM when running outside this workspace.
// The only example used here comes from research/compose/planner.test.mjs.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { join, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

const root = resolve(process.env.DAERO_ROOT ?? fileURLToPath(new URL('../../', import.meta.url)))
assert(process.argv[2] && !process.argv[2].startsWith('--'), 'Pass a new directory')
const dest = resolve(process.argv[2])
const require = createRequire(join(root, 'package.json'))
const { build } = require('esbuild')
const { chromium } = require('playwright')
const source = (name) => readFile(join(root, name), 'utf8')
const asset = async (name, mime) =>
  'data:' + mime + ';base64,' + (await readFile(join(root, 'public', name))).toString('base64')
const sha256 = (data) => createHash('sha256').update(data).digest('hex')
const request = '학생 이름과 거리를 적을게. 학생마다 가장 멀리 뛴 기록이 궁금해.'
const { createCompose } = await import(pathToFileURL(join(root, 'research/compose/planner.mjs')))
const plan = createCompose()
const { specs, path, checks, contract } = plan.inspect(request)
assert.deepEqual(plan(request), specs)
assert.equal(specs[0].type, 'program')
await mkdir(dest)
const cases = [
  ['서현', '130'],
  ['윤호', '122'],
  ['윤호', '148'],
  ['서현', '135'],
]
const counts = [
  ['서현', '135'],
  ['윤호', '148'],
]
// Only the demo bundle includes this panel. It never enters the saved app.
function attachGuard(book, plan) {
  const box = document.querySelector('#guard-details')
  const input = document.querySelector('#text')
  const output = box.querySelector('div')
  let last
  function display() {
    const text = input.value.trim()
    box.hidden = !text
    if (!text || !box.open) return
    const result = last?.text === text ? last.result : plan.inspect(text)
    const lines = result.specs
      ? ['선택한 방식 · ' + result.path]
      : ['적용할 후보가 없어요. 이전 화면을 유지합니다.']
    const roles = {
      HIGH: '최댓값',
      LOW: '최솟값',
      GROUP: '그룹',
      KEY: '이름',
      NUM: '수치',
      FLAG: '참거짓',
      NEG: '제외',
      COUNT: '건수',
      VALUE: '고정값',
      STEP: '버튼',
      DISTINCT: '중복 제거',
      TASK: '할 일',
      RATIO: '비례',
      MEAN: '평균',
      SUM: '합계',
      RAW: '목록',
      PAIR: '짝짓기',
      QUIZ: '복습',
      TIMER: '타이머',
      VOTE: '투표',
      MUL: '곱셈',
      DIV: '나눗셈',
      ADD: '덧셈',
      SUB: '뺄셈',
    }
    if (result.tags.length)
      lines.push(
        '모델이 찾은 구절',
        ...result.tags.map((x) => '“' + x.text + '” → ' + (roles[x.tag] || x.tag))
      )
    if (result.rejected?.length)
      lines.push('이전 설계기로 전환 · ' + result.rejected.map((x) => x.span || x.code).join(', '))
    const c = result.contract
    if (c.scope === 'record') {
      const ops = { ge: '이상', gt: '초과', lt: '미만', le: '이하' }
      const reducers = {
        mean: '평균',
        sum: '합계',
        count: '건수',
        high: '최댓값',
        low: '최솟값',
        raw: '목록',
        distinct: '중복 제거 목록',
      }
      const fields = [
        c.key && (c.groupName || '이름'),
        c.numbers && (c.operands.join(' · ') || '숫자 ' + c.numbers + '개'),
        c.flag && c.flag + ' 여부',
      ].filter(Boolean)
      const conditions = [
        c.flag && c.flag + (c.polarity === 'yes' ? ' 표시' : ' 미표시'),
        ...c.bound.map((b) => b.n + ' ' + ops[b.op]),
      ].filter(Boolean)
      lines.push(
        '입력 · ' + fields.join(', '),
        '조건 · ' + (conditions.join(c.logic === 'or' ? ' 또는 ' : ' 그리고 ') || '모든 행'),
        '저장 · ' + (c.write === 'append' ? '계속 추가' : '같은 항목 갱신'),
        '결과 · ' + (c.group ? c.groupName + '별 ' : '') + reducers[c.reduce]
      )
      lines.push('원문에서 인식한 범위만 검사합니다.')
    } else if (result.specs)
      lines.push('기록형 검사 범위 밖이라 이 제안은 별도 검증하지 않았습니다.')
    for (const { candidate, issues } of result.checks ?? []) {
      lines.push(candidate + ' · ' + (issues.length ? issues.join(', ') : '검사 통과'))
    }
    output.textContent = lines.join('\n')
  }
  box.ontoggle = display
  function planner(text, base) {
    const result = plan.inspect(text, base)
    if (input.value.trim() === text.trim()) last = { text: text.trim(), result }
    return result.specs
  }
  return Object.assign(book, { planner, interimPlanner: planner, guard: plan.guard, display })
}
// Like scripts/build.js, inline resources and supply an injected withTransformer hook.
// App initialization and the example shortcuts call ordinaryBook.planner directly.
// Use the same planner for these as for committed and interim typed requests.
const inject = join(dest, 'hook.mjs')
await writeFile(
  inject,
  `import { createCompose } from ${JSON.stringify(join(root, 'research/compose/planner.mjs'))}
export function withTransformer(book) {
  return (${attachGuard.toString()})(book, createCompose())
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
    'const ideas = [',
    'const ideas = [' +
      [
        ['coffee', '절약 기록', '한 잔 마실 때마다 버튼을 눌러 800원씩 절약한 걸 기록할래'],
        ['history', '복습 카드', '단어와 뜻을 적어 두고 퀴즈 풀래'],
        ['rows', '짝 나누기', '친구들 둘씩 짝을 지어 줘'],
      ]
        .map((x) => JSON.stringify(x) + ',')
        .join('')
  )
  .replace(
    'const goals = [',
    'const goals = [' + JSON.stringify(['rows', '멀리뛰기', request]) + ','
  )
  .replace("location.hash === '#purpose' ? 1", "location.hash === '#purpose' ? 2")
  .replace('  current = specs', '  current = specs\n  book.display()')
  .replace('  if (!next) {', '  if (!next) {\n    book.display()')
assert.notEqual(entry, original)
const bundled = await build({
  ...options,
  stdin: { contents: entry, resolveDir: join(root, 'public'), sourcefile: 'app.js' },
  inject: [inject],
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
  .replace('<title>Daero ·', '<title>Daero ·')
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
    <summary>문장을 어떻게 읽었나요?</summary><div></div>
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
const name = 'Daero-Compose.html'
await writeFile(join(dest, name), html)
const report = {
  demo: name,
  bytes: Buffer.byteLength(html),
  sha256: sha256(html),
  node: process.version,
  planner: 'research/compose/planner.mjs createCompose()',
  inputSource: 'research/compose/planner.test.mjs',
  inputId: 'group-high',
  decision: { path, checks, contract },
  inputs: cases,
  request,
  program: specs[0].source,
  sourceHashes: {},
  checks: [],
}
for (const file of [
  'research/compose/planner.mjs',
  'research/compose/network.json',
  'research/compose/tag.mjs',
  'research/compose/evidence.mjs',
  'research/compose/interactive.mjs',
  'research/execute/weights.json',
  'public/app.js',
  'public/widgets.js',
  'public/program-view.js',
  'public/widgets.css',
  'public/style.css',
]) {
  report.sourceHashes[file] = sha256(await source(file))
}
if (process.argv.includes('--build-only')) {
  console.log('Built', name, report.bytes, 'bytes')
  process.exit(0)
}
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
})
report.chromium = browser.version()
try {
  for (const [device, width, height] of [
    ['desktop', 1440, 960],
    ['narrow', 390, 844],
  ]) {
    const viewport = { width, height }
    const context = await browser.newContext({
      viewport,
      isMobile: device === 'narrow',
      hasTouch: device === 'narrow',
      locale: 'ko-KR',
      serviceWorkers: 'block',
      offline: true,
    })
    const page = await context.newPage()
    const externalRequests = [],
      errors = []
    page.setDefaultTimeout(6000)
    page.on('pageerror', (error) => {
      errors.push(error.message)
      console.error(error.message)
    })
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text())
    })
    await context.route('**/*', (route) => {
      const u = route.request().url()
      if (/^(data|blob):/.test(u)) return route.continue()
      externalRequests.push(u)
      return route.abort()
    })
    // Chromium policy blocks file navigation here. Load the complete HTML bytes offline.
    await page.setContent(await readFile(join(dest, name), 'utf8'))
    const surface = page.locator('#surface')
    const requestBox = page.locator('#text')
    assert.equal(await requestBox.inputValue(), request)
    await surface.locator('.pg-table').waitFor()
    const explanation = page.locator('#guard-details div')
    assert(await explanation.isHidden())
    await page.locator('#guard-details summary').click()
    await page.waitForFunction(() => document.querySelector('#guard-details div').textContent)
    const evidence = await explanation.innerText()
    assert(evidence.includes(path))
    for (const { candidate, issues } of checks ?? []) {
      assert(evidence.includes(candidate))
      for (const issue of issues) assert(evidence.includes(issue))
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
    await requestBox.fill('')
    assert(await explanation.isHidden())
    await requestBox.fill(request)
    await page.locator('#prompt .primary').click()
    assert.equal(await explanation.innerText(), evidence)
    await page.locator('#guard-details summary').click()
    await page.locator('#code').click()
    const actual = JSON.parse(await page.locator('dialog pre').innerText())
    assert.deepEqual(actual, specs)
    await page.locator('#close').click()
    const save = surface.getByRole('button', { name: '추가', exact: true })
    assert(await save.isDisabled())
    for (const [route, minutes] of cases) {
      await surface.getByLabel('학생', { exact: true }).fill(route)
      await surface.getByLabel('거리', { exact: true }).fill(minutes)
      await save.click()
    }
    const rows = () =>
      surface
        .locator('.pg-table tbody tr')
        .evaluateAll((list) => list.map((row) => Array.from(row.cells, (cell) => cell.textContent)))
    assert.deepEqual(await rows(), counts)
    await page.mouse.move(1, 1)
    await page.evaluate(async () => {
      await document.fonts.ready
      window.scrollTo(0, 0)
    })
    const layout = await page.evaluate(() => ({
      pageWidth: document.documentElement.scrollWidth,
      pageHeight: document.documentElement.scrollHeight,
      surfaceWidth: document.querySelector('#surface').clientWidth,
      surfaceScrollWidth: document.querySelector('#surface').scrollWidth,
    }))
    assert.equal(layout.pageWidth, width)
    assert.equal(layout.surfaceWidth, layout.surfaceScrollWidth)
    await page.screenshot({
      path: join(dest, device + '.png'),
      fullPage: true,
      animations: 'disabled',
    })
    const del = surface.locator('.pg-list button')
    assert.equal(await del.count(), 8)
    await del.nth(7).click()
    const afterDelete = await rows()
    assert.deepEqual(afterDelete, [
      ['서현', '130'],
      ['윤호', '148'],
    ])
    await surface.getByRole('button', { name: '실행 취소' }).click()
    const afterUndo = await rows()
    assert.deepEqual(afterUndo, counts)
    assert.deepEqual(externalRequests, [])
    assert.deepEqual(errors, [])
    report.checks.push({
      device,
      viewport,
      layout,
      offline: true,
      load: 'page.setContent',
      evidence,
      programMatchesPlanner: true,
      blankSaveDisabled: true,
      counts,
      afterDelete,
      afterUndo,
      externalRequests,
      errors,
    })
    console.log('PASS', device, layout)
    await context.close()
  }
  await writeFile(join(dest, 'results.json'), JSON.stringify(report, null, 2) + '\n')
} finally {
  await browser.close()
}

// Run with Node 22+: node research/edges/demo.mjs NEW_DIR
// Override DAERO_ROOT or CHROMIUM when running outside this workspace.
// Development examples only.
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

const source = (name) => readFile(join(root, name), 'utf8')
const asset = async (name, mime) =>
  'data:' + mime + ';base64,' + (await readFile(join(root, 'public', name))).toString('base64')
const sha256 = (data) => createHash('sha256').update(data).digest('hex')
const goals = [
  ['rows', '연습 점수', '점수를 기록해서 최근 두 건 평균과 전체 최고점 보여줘'],
  [
    'history',
    '다른 표현',
    '매일 점수를 입력할래. 평균은 마지막 두 번, 최고는 지금까지 전체로 부탁해.',
  ],
  ['coins', '매출과 지출', '매출과 지출을 입력할래. 매출 합계랑 지출 평균 알려줘'],
  ['timer', '야간 작업', '시작 시간과 종료 시간을 기록하면 총시간과 평균 시간 보여줘'],
  ['checklist', '기준 넘긴 날', '운동거리를 입력하고 전체 합계와 5km 이상인 건수만 보여줘'],
]
const ideas = [
  ['calculator', '나눠 내기', '금액에 10% 부가세를 붙여서 세금과 인당 금액을 알려줘'],
  ['wave', '구간 분석', '점수를 기록하고 10점 이상 30점 미만의 합계와 평균, 건수 보여줘'],
]
const examples = goals.slice(2, 4)
const request = goals[0][2]
const { createEdges } = await import(pathToFileURL(join(root, 'research/edges/planner.mjs')))
const planner = createEdges()
const { specs, path, graph } = planner.inspect(request)
assert.deepEqual(planner(request), specs)
assert.equal(specs[0].type, 'program')
assert.deepEqual(planner(goals[1][2]), specs, 'Both phrasings should compile to the same app')
await mkdir(dest)
const cases = ['70', '88', '50', '60']
const counts = ['55', '88']
// No strings or values from this inspector are sent to the VM or the saved app.
function attachEdges(book, inspectPlanner) {
  const box = document.querySelector('#guard-details')
  const input = document.querySelector('#text')
  const output = box.querySelector('div')
  let last
  function display() {
    const text = input.value.trim()
    box.hidden = !text || last?.text !== text
    if (box.hidden || !box.open) return
    const { path, graph, specs } = last.result
    if (!graph) {
      output.textContent = specs
        ? '기존 Graph 설계기를 사용했어요.'
        : '이 요청에는 제안할 앱이 없어요.'
      return
    }
    const op = {
      input: '입력',
      rows: '저장한 기록',
      group: '묶기',
      sum: '합계',
      count: '건수',
      min: '최소',
      max: '최대',
      mean: '평균',
      recent: '최근',
      filter: '조건 선택',
      mul: '곱하기',
      div: '나누기',
      add: '더하기',
      sub: '빼기',
      minutes: '경과 시간',
      ge: '이상',
      lt: '미만',
      le: '이하',
      gt: '초과',
      lower: '하한',
    }
    const lines = ['Daero · ' + path + '  /  ' + graph.title, '']
    const { links, tokens, names } = last.result
    for (const l of links) {
      const s = tokens[l.scope],
        v = tokens[l.field]
      const scope =
        s.token === 'all'
          ? '전체'
          : s.token === 'recent'
            ? '최근 ' + s.size + '건'
            : s.value + ' ' + (op[s.token] || s.token)
      lines.push((op[l.op] || l.op) + '  ←  ' + scope + '  ·  ' + names['xyz'.indexOf(v.token)])
    }
    lines.push('', '실행 그래프')
    const ref = (id) => '#' + (Number(id.slice(1)) + 1)
    for (const n of graph.nodes)
      lines.push(
        ref(n.id) +
          '   ' +
          (op[n.op] || n.op) +
          ' ' +
          (n.name ?? n.value ?? n.size ?? '') +
          (n.args.length ? '  ←  ' + n.args.map(ref).join(', ') : '')
      )
    lines.push('')
    for (const o of graph.outputs) lines.push(o.label + '  ←  ' + o.refs.map(ref).join(', '))
    output.textContent = lines.join('\n')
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
  `import { createEdges } from ${JSON.stringify(join(root, 'research/edges/planner.mjs'))}
export function withTransformer(book) {
  return (${attachEdges.toString()})(book, createEdges())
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
const name = 'Daero-Edges.html'
await writeFile(join(dest, name), html)
const report = {
  demo: name,
  bytes: Buffer.byteLength(html),
  sha256: sha256(html),
  node: process.version,
  planner: 'research/edges/planner.mjs createEdges()',
  inputSource: 'edges/demo.mjs',
  decision: { path, graph },
  inputs: cases,
  request,
  program: specs[0].source,
  sourceHashes: {},
  checks: [],
}
// Include the model files actually loaded by the planner and its fallbacks.
const files = Object.keys(bundled.metafile.inputs).filter((name) =>
  /^(?:public|research)\//.test(name)
)
for (const file of new Set([
  ...files,
  'research/edges/demo.mjs',
  'public/app.js',
  'public/index.html',
  'public/process.css',
  'public/widgets.css',
  'public/style.css',
])) {
  report.sourceHashes[file] = sha256(await source(file))
}
if (process.argv.includes('--build-only')) {
  console.log('Built', name, report.bytes, 'bytes')
  process.exit(0)
}
const { chromium } = require('playwright')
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
    await surface.locator('.pg-value output').first().waitFor()
    const explanation = page.locator('#guard-details div')
    assert(await explanation.isHidden())
    await page.locator('#guard-details summary').click()
    await page.waitForFunction(() => document.querySelector('#guard-details div').textContent)
    const evidence = await explanation.innerText()
    assert(evidence.includes(path))
    assert(evidence.includes('최근 2건') && evidence.includes('전체 점수 최댓값'))
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
    await page.locator('[data-idea]').nth(1).click()
    assert.equal(await requestBox.inputValue(), goals[1][2])
    assert((await explanation.innerText()).includes('최근 2건'))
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
    for (const value of cases) {
      await surface.locator('input[type="number"]').fill(value)
      await save.click()
    }
    const rows = () => surface.locator('.pg-value output').allTextContents()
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
    assert.deepEqual(afterDelete, ['69', '88'])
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
      paraphrase: goals[1][2],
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

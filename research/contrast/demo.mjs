// Run with Node 22+: node research/contrast/demo.mjs NEW_DIR
// Override DAERO_ROOT or CHROMIUM when running outside this workspace.
// The demo uses synthetic development families from corpus.py --dev.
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
// D0040, D0024, D0056, D0099. The first two buttons ask for the same app.
const goals = [
  [
    'rows',
    '사료 소비량',
    '사육장 이름과 사료소비량을 쓸 테니까 같은 사육장끼리 65kg 이하인 경우의 가장 큰 값 표시해 줘',
  ],
  [
    'history',
    '다른 표현',
    '65kg 이하에 해당하는 것만 사육장별로 최댓값 내줘요. 사육장 이름과 사료소비량 써넣을게요',
  ],
  ['checklist', '횟수 세기', '줄넘기 1번 할 때마다 눌러서 셀래'],
  ['timer', '최근 2건', '지금까지 기록한 조리시간 마지막 2건만 최솟값 내주세요'],
  ['coins', '수량 합산', '줄넘기 할 때마다 몇 번 했는지 적어서 그동안 총 몇 번인지 알려줘'],
]
// D0048, D0062, D0014, D0085
const ideas = [
  ['wave', '어획량', '해역 이름과 어획량 재면서 해역별 27kg 초과인 기록만 다 합치면 얼마인지 보자'],
  [
    'calculator',
    '식당 수익',
    '기록마다 매출에서 경비를 뺀 값을 모아서 식당별로 최대치 볼 수 있을까요?',
  ],
]
const examples = [
  ['timer', '조리시간', '각 조리사의 조리시간 합계 한눈에 보여줘'],
  [
    'checklist',
    '수강 신청',
    '신입생 이름과 수강신청 여부 입력할 때 같은 이름은 덮어쓰고 수강신청한 이름 목록이 필요해',
  ],
]
const request = goals[0][2]
const { createContrast } = await import(pathToFileURL(join(root, 'research/contrast/planner.mjs')))
const planner = createContrast()
const { specs, path, tests, plan, reference } = planner.inspect(request)
assert.deepEqual(planner(request), specs)
assert.equal(specs[0].type, 'program')
assert(
  tests?.some((t) => t.ok && t.steps > 0),
  'The startup example must pass virtual execution'
)
const selected = path === 'corrected' ? reference : plan
assert.equal(selected.group, 'yes')
assert.equal(selected.reduce, 'high')
assert.equal(selected.where, 'le')
assert.equal(selected.limit, 65)
assert.deepEqual(planner(goals[1][2]), specs, 'Both phrasings should compile to the same app')
await mkdir(dest)
const cases = [
  ['동관', '56'],
  ['서관', '65'],
  ['남관', '66'],
  ['동관', '61'],
]
const counts = [
  ['동관', '61'],
  ['서관', '65'],
]
// No strings or values from this inspector are sent to the VM or the saved app.
function attachContrast(book, inspectPlanner) {
  const box = document.querySelector('#guard-details')
  const input = document.querySelector('#text')
  const output = box.querySelector('div')
  let last
  const ops = { ge: '이상', gt: '초과', lt: '미만', le: '이하' }
  const reducers = {
    mean: '평균',
    sum: '합계',
    count: '건수',
    high: '최댓값',
    low: '최솟값',
    raw: '목록',
    distinct: '중복 없는 목록',
  }
  const reason = {
    unsupported: '검사 범위 밖',
    program: '프로그램 형식',
    nondeterministic: '무작위 연산',
    inputs: '입력 구성',
    controls: '버튼 구성',
    output: '출력 구성',
    goal: '목표 진행률',
    initial: '초기값',
    underflow: '최솟값 제한',
    input: '입력 처리',
    control: '버튼 동작',
    value: '계산 결과',
    undo: '실행 취소',
    replay: '다시 입력',
    vm: '실행 오류',
  }
  function describe(p) {
    if (p?.mode === 'step')
      return [
        '상태 · 누른 횟수',
        '동작 · 한 번 추가하거나 빼기',
        '계산 · 횟수 × ' +
          p.step +
          (p.unit || '회') +
          (p.goal ? ' / 목표 ' + p.goal + (p.unit || '회') : ''),
      ]
    if (p?.mode !== 'record') return []
    const key = p.labels?.key || '이름'
    const flag = p.labels?.flag || '해당여부'
    const [x = '수치', y = '비교값'] = p.labels?.nums ?? []
    const op = { mul: '×', div: '÷', add: '+', sub: '−' }[p.map]
    const numeric = p.where !== 'any' || !['count', 'raw', 'distinct'].includes(p.reduce)
    const inputs = [p.key === 'yes' && key, numeric && x, op && y, p.flag !== 'no' && flag].filter(
      Boolean
    )
    const filter = [
      p.flag !== 'no' && flag + (p.flag === 'yes' ? ' 표시' : ' 미표시'),
      p.where !== 'any' && p.limit + ' ' + ops[p.where],
    ].filter(Boolean)
    return [
      '입력 · ' + inputs.join(', '),
      '저장 · ' + (p.write === 'upsert' ? '같은 ' + key + ' 항목 갱신' : '매번 추가'),
      '범위 · ' + (p.window === 'last' ? '최근 ' + p.n + '건' : '전체 기록'),
      op && '계산 · ' + x + ' ' + op + ' ' + y,
      filter.length && '조건 · ' + filter.join(' 그리고 '),
      '결과 · ' + (p.group === 'yes' ? key + '별 ' : '') + reducers[p.reduce],
    ].filter(Boolean)
  }
  function display() {
    const text = input.value.trim()
    box.hidden = !text || last?.text !== text
    if (box.hidden || !box.open) return
    const { plan, reference, specs, path, tests = [] } = last.result
    const routes = {
      record: '기록과 집계',
      step: '누적 버튼',
      corrected: '조건을 반영해 다시 설계',
      action: '기본 동작',
    }
    const lines = [
      specs
        ? (routes[path] || '기존 설계기 사용') + ' · ' + path
        : '적용할 후보가 없어 이전 화면을 유지해요.',
    ]
    const { review, proposal, selected, edits, conflicts } = last.result
    if (review) {
      const roles = {
        mode: '종류',
        key: '이름',
        group: '묶음',
        write: '저장',
        window: '범위',
        flag: '체크',
        map: '연산',
        reduce: '집계',
        where: '조건',
      }
      const types = {
        record: '기록',
        step: '누적 버튼',
        timer: '타이머',
        task: '할 일',
        quiz: '퀴즈',
        pair: '짝 정하기',
        score: '점수판',
        vote: '투표',
        draw: '추첨',
        ratio: '분량',
        queue: '대기열',
        other: '기타',
      }
      const name = (p) => types[p.mode] + (p.mode === 'record' ? ' · ' + reducers[p.reduce] : '')
      lines.push(
        '',
        '같은 문장을 따로 읽은 두 모델',
        '생성기 · ' + name(proposal.plan),
        '검증기 · ' + name(review.plan)
      )
      if (conflicts.length) lines.push('강한 이견 · ' + conflicts.map((k) => roles[k]).join(', '))
      lines.push(
        edits.length
          ? '검증기 의견을 반영한 항목 · ' + edits.map((k) => roles[k]).join(', ')
          : '검증기 의견으로 바뀐 항목 없음'
      )
      if (path.startsWith('probe/')) lines.push('최종 제안은 이전 설계기에서 가져왔어요.')
    } else lines.push('독립 모델의 검증 범위를 벗어났어요.')
    if (tests.length) {
      if (path === 'corrected') lines.push(...describe(reference))
      else if (path === 'record' || path === 'step') lines.push(...describe(plan))
      else if (specs) lines.push('검사를 통과하지 못한 후보는 적용하지 않았어요.')
      lines.push('', '가상 입력으로 확인한 결과')
      for (const [i, t] of tests.entries()) {
        lines.push(
          '후보 ' +
            (i + 1) +
            ' · ' +
            (t.ok ? '통과' : '실패 (' + (reason[t.reason] || t.reason) + ')') +
            ' · ' +
            t.steps +
            '단계'
        )
        if (!t.ok && t.row?.length) lines.push('가상 입력 · ' + t.row.join(', '))
        if (!t.ok && t.expected !== undefined && t.actual !== undefined) {
          const format = (x) =>
            Array.isArray(x)
              ? x.map((v) => (Array.isArray(v) ? v.join(' ') : v)).join(', ') || '없음'
              : String(x)
          lines.push('예상 · ' + format(t.expected), '실제 · ' + format(t.actual))
        }
      }
      lines.push(
        '가상 입력에서의 동작을 검사했어요. 요청을 제대로 이해했는지는 직접 확인해 주세요.'
      )
    } else lines.push('새 설계기의 가상 입력 검사는 적용하지 않았어요.')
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
  `import { createContrast } from ${JSON.stringify(join(root, 'research/contrast/planner.mjs'))}
export function withTransformer(book) {
  return (${attachContrast.toString()})(book, createContrast())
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
    <summary>어떻게 만들고 확인했나요?</summary><div></div>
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
const name = 'Daero-Contrast.html'
await writeFile(join(dest, name), html)
const report = {
  demo: name,
  bytes: Buffer.byteLength(html),
  sha256: sha256(html),
  node: process.version,
  planner: 'research/contrast/planner.mjs createContrast()',
  inputSource: 'research/probe/corpus.py --dev',
  inputId: 'D0040',
  variant: 3,
  decision: { path, tests, plan, reference },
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
  'research/contrast/demo.mjs',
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
    await surface.locator('.pg-table').waitFor()
    const explanation = page.locator('#guard-details div')
    assert(await explanation.isHidden())
    await page.locator('#guard-details summary').click()
    await page.waitForFunction(() => document.querySelector('#guard-details div').textContent)
    const evidence = await explanation.innerText()
    assert(evidence.includes(path))
    assert(evidence.includes('65 이하') && evidence.includes('사육장별 최댓값'))
    assert(evidence.includes('통과 · ' + tests.find((t) => t.ok).steps + '단계'))
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
    await page.locator('[data-idea]').nth(1).click()
    assert.equal(await requestBox.inputValue(), goals[1][2])
    assert((await explanation.innerText()).includes('사육장별 최댓값'))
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
    for (const [room, kg] of cases) {
      await surface.getByLabel('사육장', { exact: true }).fill(room)
      await surface.locator('input[type="number"]').fill(kg)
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
      ['동관', '56'],
      ['서관', '65'],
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

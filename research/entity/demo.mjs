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
  ['rows', '제출과 검토', '보고서를 제출하고 반려되면 수정해서 재제출하고 승인되면 잠가줘'],
  [
    'history',
    '대여와 수리',
    '여러 물건을 대여하고 반납할래. 고장난 건 수리가 끝나야 다시 빌릴 수 있게 해줘',
  ],
  ['coins', '예약 제작', '주문을 등록해 예약금이 들어온 것만 제작 시작하고 완성 후 수령 처리할래'],
  ['checklist', '점수 기록', '성공 실패 버튼으로 합계랑 성공률을 표시하고 초기화'],
]
const ideas = goals.slice(1, 3)
const examples = goals.slice(0, 2)
const request = goals[0][2]
await mkdir(dest)
function attachEntity(book, makePlanner, lexical) {
  const live = location.protocol === 'http:' && location.hostname === '127.0.0.1'
  const predict = live
    ? (text) => {
        const req = new XMLHttpRequest()
        req.open('POST', '/intent', false)
        req.setRequestHeader('Content-Type', 'application/json')
        req.send(JSON.stringify(text))
        if (req.status !== 200) throw new Error('Local E5 unavailable')
        return JSON.parse(req.responseText)
      }
    : lexical
  document.querySelector('#guard-details summary').textContent = live
    ? 'E5 · 개체 상태 설계 보기'
    : '오프라인 문자 모델 · 설계 보기'
  const inspectPlanner = makePlanner(predict)
  const box = document.querySelector('#guard-details'),
    input = document.querySelector('#text'),
    output = box.querySelector('div')
  let last
  function display() {
    const text = input.value.trim()
    box.hidden = !text || last?.text !== text
    if (box.hidden || !box.open) return
    const r = last.result
    output.textContent =
      (r.path === 'entity'
        ? '선택한 상태 머신 · ' + r.specs[0].source.split('\n')[0].slice(4)
        : '기존 Dynamics 경로') +
      '\n' +
      (live
        ? '로컬 E5 인코더 사용'
        : '이 HTML 파일은 문자 분류기를 사용합니다. E5는 ZIP의 로컬 서버에서 실행됩니다.')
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
  `import { makePlanner,lexical } from ${JSON.stringify(join(root, 'research/entity/planner.mjs'))}
export function withTransformer(book) {
  return (${attachEntity.toString()})(book,makePlanner,lexical)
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
const name = 'Daero-Entity.html'
await writeFile(join(dest, name), html)
if (process.argv.includes('--build-only')) process.exit()
const { chromium } = require('playwright')
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
})
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({
      offline: !process.env.ENTITY_URL,
      viewport: { width, height: 900 },
    })
    page.setDefaultTimeout(4000)
    if (process.env.ENTITY_URL) await page.goto(process.env.ENTITY_URL)
    else await page.setContent(html)
    const surface = page.locator('#surface')
    const press = (name) => surface.getByRole('button', { name, exact: true }).click()
    const field = surface.getByLabel('이름', { exact: true })
    for (const id of ['A', 'B']) {
      await field.fill(id)
      await press('등록')
      await press('제출')
    }
    await press('반려')
    assert(await surface.getByRole('button', { name: '승인', exact: true }).isDisabled())
    await press('재제출')
    await press('승인')
    assert.deepEqual(await surface.locator('.pg-table tbody tr').allTextContents(), [
      'A검토 중',
      'B승인',
    ])
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
    console.log('PASS', width)
    await page.close()
  }
} finally {
  await browser.close()
}

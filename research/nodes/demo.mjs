// Run with Node 22+: node research/nodes/demo.mjs NEW_DIR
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
  ['rows', '성공률', '성공 실패 버튼으로 합계랑 성공률을 표시하고 초기화'],
  ['history', '대기 순서', '대기자 이름을 등록하고 순서대로 호출하고 삭제'],
  ['coins', '재고', '수량을 입력하고 입고와 출고, 재고 초기화'],
  ['checklist', '이름 추첨', '후보 이름을 중복 없이 추가하고 추첨'],
  ['timer', '연습 점수', '점수를 기록해서 최근 두 건 평균과 전체 최고점 보여줘'],
]
const ideas = goals.slice(1, 3)
const examples = goals.slice(2, 4)
const request = goals[0][2]
const { createNodes } = await import(pathToFileURL(join(root, 'research/nodes/planner.mjs')))
const planner = createNodes()
const { specs, path, graph } = planner.inspect(request)
assert.deepEqual(planner(request), specs)
assert.equal(specs[0].type, 'program')
await mkdir(dest)
function attachNodes(book, inspectPlanner) {
  const box = document.querySelector('#guard-details')
  const input = document.querySelector('#text')
  const output = box.querySelector('div')
  let last
  function display() {
    const text = input.value.trim()
    box.hidden = !text || last?.text !== text
    if (box.hidden || !box.open) return
    const r = last.result
    output.textContent = r.nodes
      ? [
          'Daero Nodes · 학습한 연결',
          ...r.nodes.map((x) =>
            [x.id, x.op, x.target, x.source].filter((y) => y !== 'none').join(' · ')
          ),
        ].join('\n')
      : '기존 Edges 경로'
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
  `import { createNodes } from ${JSON.stringify(join(root, 'research/nodes/planner.mjs'))}
export function withTransformer(book) {
  return (${attachNodes.toString()})(book, createNodes())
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
const name = 'Daero-Nodes.html'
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
    await press('성공')
    await press('실패')
    const values = () => surface.locator('.pg-value output').allTextContents()
    assert.deepEqual(await values(), ['1', '1', '2', '50'])
    await press('전체 비우기')
    assert.deepEqual(await values(), ['0', '0', '0', '0'])
    await press('실행 취소')
    assert.deepEqual(await values(), ['1', '1', '2', '50'])
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
    console.log('PASS', width)
    await page.close()
  }
} finally {
  await browser.close()
}

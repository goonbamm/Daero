// Run with Node 22+: node research/parallel/demo.mjs NEW_DIR
// Override DAERO_ROOT or CHROMIUM when running outside this workspace.
// The only example used here comes from research/parallel/grammar/grammar.test.mjs.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { join, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

const root = resolve(process.env.DAERO_ROOT ?? fileURLToPath(new URL('../../', import.meta.url)))
assert(process.argv[2] && !process.argv[2].startsWith('--'), 'Pass a new directory')
const dest = resolve(process.argv[2])
await mkdir(dest)
const require = createRequire(join(root, 'package.json'))
const { build } = require('esbuild')
const { chromium } = require('playwright')
const source = (name) => readFile(join(root, name), 'utf8')
const asset = async (name, mime) =>
  'data:' + mime + ';base64,' + (await readFile(join(root, 'public', name))).toString('base64')
const sha256 = (data) => createHash('sha256').update(data).digest('hex')
const request = '최종 등록한 팀별 점수의 순위를 매겨 줘.'
assert((await source('research/parallel/grammar/grammar.test.mjs')).includes(request))
const { createParallel } = await import(pathToFileURL(join(root, 'research/parallel/planner.mjs')))
const specs = createParallel()(request)
assert.equal(specs[0].type, 'program')
const cases = [
  ['가', '2'],
  ['나', '8'],
  ['다', '8'],
]
const ranked = [
  ['나', '8', '1'],
  ['다', '8', '1'],
  ['가', '2', '3'],
]

// Like scripts/build.js, inline resources and supply an injected withTransformer hook.
// App initialization and the example shortcuts call ordinaryBook.planner directly.
// Use the same planner for these as for committed and interim typed requests.
const inject = join(dest, 'hook.mjs')
await writeFile(
  inject,
  `import { createParallel } from ${JSON.stringify(join(root, 'research/parallel/planner.mjs'))}
export function withTransformer(book) {
  const planner = createParallel()
  return Object.assign(book, {planner, interimPlanner: planner, guard: planner.guard})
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
const entry = original.replace(
  "['bike', '자전거 자금', '90일 안에 자전거 살 돈 45만 원을 모으고 싶어']",
  JSON.stringify(['rows', '팀 순위', request])
)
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
  .replace('<link rel="preload" as="image" href="./valley.webp" />', '')
  .replaceAll('./logo.svg', await asset('logo.svg', 'image/svg+xml'))
  .replace('<script type="module" src="./app.js"></script>', '')
  .replace(
    '</body>',
    () => '<script>' + bundled.outputFiles[0].text + '</script>\n<!--\n' + license + '-->\n</body>'
  )
assert(!html.includes('src="./') && !html.includes('href="./'))
const name = 'Daero-parallel.html'
await writeFile(join(dest, name), html)
const report = {
  demo: name,
  bytes: Buffer.byteLength(html),
  sha256: sha256(html),
  node: process.version,
  planner: 'research/parallel/planner.mjs createParallel()',
  inputSource: 'research/parallel/grammar/grammar.test.mjs',
  inputs: cases,
  request,
  program: specs[0].source,
  sourceHashes: {},
  checks: [],
}
for (const file of [
  'research/parallel/planner.mjs',
  'research/parallel/model.json',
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
    await requestBox.fill('')
    await requestBox.fill(request)
    await page.locator('#prompt .primary').click()
    await page.locator('#code').click()
    const actual = JSON.parse(await page.locator('dialog pre').innerText())
    assert.deepEqual(actual, specs)
    await page.locator('#close').click()
    const save = surface.getByRole('button', { name: '저장', exact: true })
    assert(await save.isDisabled())
    for (const [team, score] of cases) {
      await surface.getByLabel('팀', { exact: true }).fill(team)
      await surface.getByLabel('점수', { exact: true }).fill(score)
      await save.click()
    }
    const rows = () =>
      surface
        .locator('.pg-table tbody tr')
        .evaluateAll((list) => list.map((row) => Array.from(row.cells, (cell) => cell.textContent)))
    assert.deepEqual(await rows(), ranked)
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
    assert.equal(await del.count(), 3)
    await del.nth(1).click()
    const afterDelete = await rows()
    assert.deepEqual(afterDelete, [
      ['다', '8', '1'],
      ['가', '2', '2'],
    ])
    await surface.getByRole('button', { name: '실행 취소' }).click()
    const afterUndo = await rows()
    assert.deepEqual(afterUndo, ranked)
    assert.deepEqual(externalRequests, [])
    assert.deepEqual(errors, [])
    report.checks.push({
      device,
      viewport,
      layout,
      offline: true,
      load: 'page.setContent',
      programMatchesPlanner: true,
      blankSaveDisabled: true,
      ranked,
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

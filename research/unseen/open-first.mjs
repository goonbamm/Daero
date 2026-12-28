import { chromium } from 'playwright'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import readline from 'node:readline'
const root =
  process.argv.slice(2).find((x) => !x.startsWith('--')) ||
  path.dirname(fileURLToPath(import.meta.url))
const fromRoot = (file) => fs.readFileSync(path.join(root, file), 'utf8')
const cases = fromRoot('free.jsonl')
  .trim()
  .split('\n')
  .map((x) => JSON.parse(x))
const html = Object.fromEntries(['left', 'right'].map((key) => [key, fromRoot(key + '.html')]))
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
})
const pages = new Map()
const raw = []
const inspect = async (surface) => await surface.ariaSnapshot({ timeout: 2500 })
async function fresh(item, side) {
  const page = await browser.newPage({ offline: true, locale: 'ko-KR' })
  page.setDefaultTimeout(3000)
  await page.setContent(html[side])
  const surface = page.locator('#surface')
  const initial = await inspect(surface)
  await page.fill('#text', item.request)
  await page.press('#text', 'Enter')
  await page.waitForTimeout(400)
  const state = await inspect(surface)
  const key = item.id + '-' + side
  const unchanged = state === initial
  if (!raw.length) console.log('demo', initial.slice(0, 550))
  console.log(key, unchanged ? 'DEMO' : state.slice(0, 800))
  raw.push({ id: item.id, side, unchanged, state })
  pages.set(key, page)
}
try {
  for (const item of cases) for (const side of ['left', 'right']) await fresh(item, side)
  const output = path.join(root, 'free-observations.jsonl')
  const save = () => fs.writeFileSync(output, raw.map((x) => JSON.stringify(x) + '\n').join(''))
  save()
  // Pass the directory with free.jsonl, left.html and right.html.
  // Replay the observed interactions unless reviewing interactively.
  const interactive = process.argv.includes('--interactive')
  const steps = [
    'f04-left fill 0 김민지',
    'f04-left click 추가',
    'f04-right fill 0 김민지',
    'f04-right click 추가',
    'f07-left fill 0 망치',
    'f07-left click 오늘',
    'f07-left fill 2 민수',
    'f07-left click 추가',
    'f07-left fill 0 펜치',
    'f07-left click 오늘',
    'f07-left fill 2 민수',
    'f07-left click 추가',
    'f07-left fill 0 톱',
    'f07-left click 오늘',
    'f07-left fill 2 지연',
    'f07-left click 추가',
    'f07-right fill 0 망치',
    'f07-right click 오늘',
    'f07-right fill 2 민수',
    'f07-right click 추가',
    'f07-right fill 0 펜치',
    'f07-right click 오늘',
    'f07-right fill 2 민수',
    'f07-right click 추가',
    'f07-right fill 0 톱',
    'f07-right click 오늘',
    'f07-right fill 2 지연',
    'f07-right click 추가',
    'f07-left click 망치 · 오늘 · 민수',
    'f10-left fill 1 12',
    'f10-left click 추가',
    'f04-left fill 0 오수아',
    'f04-left click 추가',
    'f04-left fill 0 최하늘',
    'f04-left click 추가',
    'f04-left click 다음 호출',
    'f07-right click 망치 · 오늘 · 민수',
    'f10-right fill 1 12',
    'f10-right click 추가',
    'f04-right fill 0 오수아',
    'f04-right click 추가',
    'f04-right fill 0 최하늘',
    'f04-right click 추가',
    'f04-right click 다음 호출',
    'f09-left fill 0 민수',
    'f09-left click 추가',
    'f09-left fill 0 지연',
    'f09-left click 추가',
    'f09-left fill 0 윤호',
    'f09-left click 추가',
    'f09-left fill 0 은정',
    'f09-left click 추가',
    'f09-left click 다음 조합',
    'f09-right fill 0 민수',
    'f09-right click 기록',
    'f07-left fill 0 망치',
    'f07-left fill 2 현우',
    'f07-left click 추가',
    'f07-right fill 0 망치',
    'f07-right fill 2 현우',
    'f07-right click 추가',
  ]
  {
    if (interactive)
      console.log(
        'Ready. Commands are "id-side action" with show, click LABEL, fill INDEX VALUE, wait MS or quit.'
      )
    const rl = interactive
      ? readline.createInterface({ input: process.stdin, output: process.stdout })
      : steps
    for await (const cmd of rl) {
      if (cmd === 'quit') {
        rl.close()
        process.stdin.unref()
        break
      }
      const [key, action, ...args] = cmd.split(' ')
      try {
        const p = pages.get(key)
        const surface = p.locator('#surface')
        if (action === 'click' && args[0] === '망치' && args.includes('민수'))
          await surface.getByRole('button', { name: /^망치 · .* · 민수$/ }).click()
        else if (action === 'click')
          await surface.getByText(args.join(' '), { exact: true }).first().click()
        else if (action === 'fill')
          await surface
            .locator('input:visible, textarea:visible')
            .nth(Number(args.shift()))
            .fill(args.join(' '))
        else if (action === 'wait') await p.waitForTimeout(Number(args[0]))
        else if (action !== 'show') throw Error('Unknown action')
        const state = await inspect(surface)
        raw.push({ cmd, state })
        save()
        console.log(state)
      } catch (e) {
        console.log(e.message)
      }
    }
  }
} finally {
  await browser.close()
}

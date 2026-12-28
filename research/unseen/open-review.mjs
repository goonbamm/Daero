import fs from 'node:fs'
import { chromium } from 'playwright'
// Replay the final reviewer's visible actions. Separate qualitative grading.
const [left, right, observations] = process.argv.slice(2)
if (!observations)
  throw Error(
    'Usage: node research/unseen/open-review.mjs BEFORE.html FINAL.html NEW_RECEIPT.jsonl'
  )
const versions = { left, right }
const requests = fs
  .readFileSync('research/unseen/cases3/free.jsonl', 'utf8')
  .trimEnd()
  .split('\n')
  .map((line) => JSON.parse(line))

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  headless: true,
  args: ['--disable-dev-shm-usage'],
})
const ops = 'research/unseen/results3/steps.jsonl'
const pages = new Map()
const snap = async (page) => page.locator('#surface').ariaSnapshot()
const save = (data) => {
  fs.appendFileSync(observations, JSON.stringify(data) + '\n')
  console.log(data.id, data.side, data.actions || '', data.error || '', data.state)
}
async function open(id, side) {
  const { request } = requests.find((r) => r.id === id)
  const page = await browser.newPage({ offline: true, locale: 'ko-KR' })
  page.setDefaultTimeout(10000)
  pages.set(id + side, page)
  await page.setContent(fs.readFileSync(versions[side], 'utf8'))
  await page.locator('#text').fill(request)
  await page.locator('#text').press('Enter')
  await page.waitForTimeout(400)
  save({ id, side, state: await snap(page) })
}
async function act({ id, side, actions }) {
  const page = pages.get(id + side)
  const surface = page.locator('#surface')
  let error
  const results = []
  for (const [op, which, arg] of actions) {
    try {
      if (op === 'wait') {
        await page.waitForTimeout(which)
        continue
      }
      const [role, name, index] = which
      const candidate =
        role === 'text'
          ? surface.getByText(name, { exact: true })
          : surface.getByRole(role, name === null ? {} : { name, exact: true })
      const locator = index === undefined ? candidate : candidate.nth(index)
      switch (op) {
        case 'click':
          await locator.click()
          break
        case 'fill':
          await locator.fill(arg)
          break
        case 'select':
          await locator.selectOption({ label: arg })
          break
        case 'press':
          await locator.press(arg)
          break
        case 'read':
          results.push(await locator.inputValue())
          break
        default:
          throw Error(op)
      }
    } catch (e) {
      error = e.message
      break
    }
  }
  save({ id, side, actions, results, error, state: await snap(page) })
}
try {
  fs.writeFileSync(observations, '', { flag: 'wx' })
  for (const cmd of fs.readFileSync(ops, 'utf8').trim().split('\n').map(JSON.parse)) {
    if (cmd.end) break
    if (cmd.open)
      for (const id of cmd.open) for (const side of ['left', 'right']) await open(id, side)
    else if (cmd.close)
      for (const id of cmd.close)
        for (const side of ['left', 'right']) {
          await pages.get(id + side).close()
          pages.delete(id + side)
        }
    else await act(cmd)
  }
} finally {
  await browser.close()
}

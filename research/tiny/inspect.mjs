// Replay the first viable interface, assert UI behavior and retain evidence.
import { chromium } from 'playwright'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
const [a, b, steps, out] = process.argv.slice(2)
const local = (path) => fs.readFileSync(new URL(path, import.meta.url), 'utf8')
const prompts = JSON.parse(local('goals.json'))
const files = [a, b].map((f) => fs.readFileSync(f, 'utf8'))
const [meta, ...runs] = local('runs.jsonl').trim().split('\n').map(JSON.parse)
assert.deepEqual(
  files.map((f) => createHash('sha256').update(f).digest('hex')),
  meta.html
)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
try {
  fs.writeFileSync(out, '', { flag: 'wx' })
  for (const { i, arm, actions } of JSON.parse(fs.readFileSync(steps))) {
    const page = await browser.newPage({
      locale: 'ko-KR',
      offline: true,
      viewport: { width: 1280, height: 880 },
      reducedMotion: 'reduce',
    })
    page.setDefaultTimeout(3500)
    await page.setContent(files[arm])
    await page.fill('#text', prompts[i - 1].text)
    await page.press('#text', 'Enter')
    const ui = page.locator('#surface')
    const trace = []
    const record = async () => trace.push(await ui.ariaSnapshot())
    await record()
    let error
    try {
      assert.equal(await ui.innerText(), runs.find((r) => r.i === i && r.arm === arm).screen)
      for (const [op, key, value] of actions) {
        if (op === 'type') await ui.locator('input:visible,textarea:visible').nth(key).fill(value)
        else if (op === 'press') await ui.getByRole('button', { name: key, exact: true }).click()
        else if (op === 'check') assert.ok((await ui.innerText()).includes(key), key)
        else throw Error(op)
        await record()
      }
    } catch (e) {
      error = e.message.slice(0, 250)
    }
    fs.appendFileSync(out, JSON.stringify({ i, arm, actions, trace, error }) + '\n')
    console.log(i, arm, error ?? 'ok')
    await page.close()
  }
} finally {
  await browser.close()
}

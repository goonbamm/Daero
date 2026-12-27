// Record real browser actions. Frames are held for reading, so leave the
// two-frame estimate out of the crop. Timing data lives in the research runs.
import { chromium } from 'playwright'
import { once } from 'node:events'
import { execFileSync } from 'node:child_process'
import { copyFile, mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { createApp } from '../server.js'

const dir = await mkdtemp(join(tmpdir(), 'genlet-behavior-'))
const server = createApp({ ai: false }).listen(0, '127.0.0.1')
await once(server, 'listening')
let browser
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
  const page = await browser.newPage({
    viewport: { width: 1030, height: 1110 },
    reducedMotion: 'reduce',
  })
  await page.goto('http://127.0.0.1:' + server.address().port)
  await page.waitForSelector('.widget.program')
  await page.locator('#metric').evaluate((element) => {
    element.hidden = true
  })
  const brightness = page.getByLabel('밝기', { exact: true })
  const forecast = page.locator('.pg-value output')
  const notice = page.locator('.pg-alert')
  const request = async (text) => {
    await page.fill('#text', text)
    await page.press('#text', 'Enter')
    await page.locator('#text').blur()
  }
  let index = 0
  const path = (i) => join(dir, 'frame' + i + '.png')
  async function capture(count) {
    const original = path(index++)
    const prompt = await page.locator('#prompt').boundingBox()
    const app = await page.locator('#surface').boundingBox()
    const clip = { x: 29, y: Math.floor(prompt.y) - 18, width: 972, height: 916 }
    assert.ok(
      app.y + app.height < clip.y + clip.height - 5,
      'App exceeds the capture area by ' + (app.y + app.height - clip.y - clip.height + 5) + 'px'
    )
    await page.screenshot({ path: original, clip })
    for (let i = 1; i < count; i++) await copyFile(original, path(index++))
  }
  const press = async (button, value, frames) => {
    const ctl = page.locator('.pg-actions').getByRole('button', { name: button })
    await ctl.click()
    await ctl.focus()
    assert.equal(await brightness.inputValue(), String(value))
    assert.equal(await forecast.textContent(), String(2 * value + 1))
    await capture(frames)
  }
  await request('발광 실험: 펄스 버튼을 누르면 밝기가 1에서 3, 3에서 7, 7에서 15로 바뀌어.')
  assert.equal(await brightness.inputValue(), '1')
  await capture(9)
  for (const v of [3, 7, 15, 31]) await press('펄스', v, v === 31 ? 7 : 3)
  await request('냉각 버튼을 누르면 밝기가 4 줄어. 밝기가 20 이상이면 과열 표시')
  assert.equal(await brightness.inputValue(), '31')
  assert.equal(await notice.textContent(), '과열')
  await capture(10)
  for (const v of [27, 23, 19]) {
    await press('냉각', v, 3)
    assert.equal(await notice.isVisible(), v >= 20)
  }
  await mkdir('docs/media', { recursive: true })
  execFileSync('ffmpeg', [
    '-nostdin',
    '-v',
    'error',
    '-y',
    '-framerate',
    '5',
    '-i',
    join(dir, 'frame%d.png'),
    '-filter_complex',
    'split[a][b];[a]palettegen[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle',
    '-final_delay',
    '155',
    '-loop',
    '0',
    'docs/media/generation.gif',
  ])
} finally {
  await browser?.close()
  server.close()
  server.closeAllConnections()
  await rm(dir, { recursive: true, force: true })
}

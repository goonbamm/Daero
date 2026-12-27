// Recreate the README clip from the application using Chromium's virtual clock.
import { chromium } from 'playwright'
import { once } from 'node:events'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp } from '../server.js'

const dir = await mkdtemp(join(tmpdir(), 'genlet-capture-'))
const server = createApp({ ai: false }).listen(0, '127.0.0.1')
await once(server, 'listening')
let browser
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
  const page = await browser.newPage({
    viewport: { width: 1040, height: 1180 },
    reducedMotion: 'reduce',
  })
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await page.clock.pauseAt(new Date('2026-01-01T00:00:02Z'))
  await page.goto('http://127.0.0.1:' + server.address().port + '/#lab')
  const box = await page.locator('#lab .console').boundingBox()
  const clip = {
    x: Math.floor(box.x) - 18,
    y: Math.floor(box.y) - 16,
    width: Math.ceil(box.width) + 36,
    height: 760,
  }
  for (let i = 0; i <= 32; i++) {
    if (i) await page.clock.runFor(160)
    await page.screenshot({ path: join(dir, 'frame' + i + '.png'), clip })
  }
  if (
    (await page.locator('#a-phase').textContent()) !== '1.84초에 표시' ||
    (await page.locator('#b-phase').textContent()) !== '4.96초에 표시'
  )
    throw new Error('Unexpected lab state')
  await mkdir('docs/media', { recursive: true })
  execFileSync('ffmpeg', [
    '-nostdin',
    '-v',
    'error',
    '-y',
    '-framerate',
    '25/4',
    '-i',
    join(dir, 'frame%d.png'),
    '-filter_complex',
    'split[a][b];[a]palettegen[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle',
    '-final_delay',
    '220',
    '-loop',
    '0',
    'docs/media/replay.gif',
  ])
} finally {
  await browser?.close()
  server.close()
  server.closeAllConnections()
  await rm(dir, { recursive: true, force: true })
}

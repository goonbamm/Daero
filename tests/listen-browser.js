// Use actual browser audio elements. A replay never requests microphone
// access. Complete speech clips only contain synthetic public examples.
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import axe from 'axe-core'
import clips from '../public/utterances.js'

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
try {
  const page = await browser.newPage({
    offline: true,
    locale: 'ko-KR',
    reducedMotion: 'reduce',
    viewport: { width: 1200, height: 920 },
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push('Network request')
  })
  page.setDefaultTimeout(6000)
  await page.evaluate(() => {
    window.sounds = []
    window.Audio = class extends Audio {
      constructor(url) {
        super(url)
        window.sounds.push(this)
      }
    }
    window.SpeechRecognition = class {
      start() {
        throw Error('This should not start the microphone')
      }
    }
  })
  await page.setContent(await readFile('dist/index.html', 'utf8'))
  await page.addScriptTag({ content: axe.source })
  const root = page.locator('#a-view')
  const button = (name) => root.getByRole('button', { name, exact: true })
  const input = (name) => root.getByLabel(name, { exact: true })
  const seek = (at) =>
    page.evaluate((value) => {
      const range = document.querySelector('#seek')
      range.value = value ?? range.max
      range.dispatchEvent(new Event('input'))
    }, at)
  const paused = () => page.evaluate(() => window.sounds.every((a) => a.paused))
  const ensureVisible = async () => {
    for (const width of [320, 390, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 })
      assert.ok(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <= innerWidth &&
            [...document.querySelectorAll('#lab button,#lab select,#lab input')].every((b) => {
              const rect = b.getBoundingClientRect()
              return rect.width === 0 || (rect.left >= -1 && rect.right <= innerWidth + 1)
            })
        ),
        'overflow at ' + width
      )
    }
  }
  await page.click('#listen')
  await page.waitForFunction(() => window.sounds.at(-1)?.currentTime > 0.12)
  await page.click('#run')
  assert.ok(await paused())
  assert.equal(await page.inputValue('#timing'), 'goals')
  assert.equal(await page.locator('#scenario option').count(), 3)
  assert.match(await page.textContent('#engine'), /합성 음성/)
  await page.selectOption('#speed', '2')
  await page.click('#run')
  await page.waitForFunction(
    () => window.sounds.at(-1).playbackRate === 2 && !window.sounds.at(-1).paused
  )
  await page.waitForFunction(
    () => document.querySelector('#run').getAttribute('aria-label') === '다시 재생',
    {},
    { timeout: 15000 }
  )
  assert.ok(await paused())
  for (const [i, clip] of clips.entries()) {
    if (i) {
      await page.selectOption('#scenario', String(i))
      await page.waitForFunction(() => window.sounds.at(-1)?.currentTime > 0.1)
      await seek(null)
    }
    assert.equal(await page.textContent('#transcript'), clip.events.at(-1)[1])
    assert.ok(await page.locator('#playback-error').isHidden())
    assert.ok(await paused())
    assert.ok(await root.locator('.program').isVisible())
    assert.match(await page.textContent('#a-phase'), /인식 확정/)
    assert.match(await page.textContent('#lab-note'), /최종 규칙/)
    if (i === 0) {
      await input('참여자').fill('지은')
      await button('참여자 추가').click()
      await input('참여자').fill('유리')
      await input('결제 원').fill('8000')
      await button('결제 기록').click()
      assert.match(await root.locator('table').innerText(), /4,000/)
    } else if (i === 1) {
      const fields = root.locator('input[type=text]')
      await fields.first().fill('요거트')
      await input('소비기한').fill('2032-03-04')
      await button('추가').click()
      assert.match(await root.locator('.pg-list').first().innerText(), /요거트/)
    } else {
      await input('대상').fill('별이')
      await input('약품명').fill('예시')
      await input('담당자').fill('민수')
      await button('날짜 오늘로 설정').click()
      await button('추가').click()
      await input('담당자').fill('영희')
      assert.ok(await button('추가').isDisabled())
      assert.match(await root.innerText(), /중복/)
    }
    await ensureVisible()
    const violations = await page.evaluate(async () =>
      (
        await window.axe.run(document.querySelector('#lab'), {
          runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'],
        })
      ).violations.map((v) => [v.id, v.nodes.map((n) => n.target)])
    )
    assert.deepEqual(violations, [])
    await seek(0)
    assert.equal(await root.locator('.program').count(), 0)
    assert.ok(await paused())
  }
  // A backward seek starts a new session. The editor is untouched.
  await page.click('#run')
  await page.waitForFunction(() => !window.sounds.at(-1).paused)
  await page.click('#back')
  await page.waitForSelector('#editor')
  assert.ok(await paused())
  assert.ok(!(await page.textContent('#surface')).includes('별이'))
  assert.deepEqual(errors, [])
  console.log(
    'Verified three offline voice examples, playback, controls, seeking, accessibility and isolation'
  )
} finally {
  await browser.close()
}

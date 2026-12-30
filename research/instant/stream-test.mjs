import { chromium } from 'playwright'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium' })
try {
  const p = await b.newPage({ offline: true })
  p.setDefaultTimeout(8000)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.route('http://127.0.0.1:8137/', (r) =>
    r.fulfill({ body: fs.readFileSync('live.html'), contentType: 'text/html; charset=utf-8' })
  )
  await p.addInitScript(() => {
    window.SpeechRecognition = class {
      start() {
        window.mic = (s, isFinal) =>
          this.onresult({ results: [Object.assign([{ transcript: s }], { isFinal })] })
      }
      abort() {}
    }
    window.calls = []
    window.fetch = async (_, opts) => {
      const { text } = JSON.parse(opts.body)
      calls.push(text)
      const src = '계산기\n?값=3\n>합계=값+' + (text.endsWith('수정') ? 5 : 2)
      const data = (o) => new TextEncoder().encode(JSON.stringify(o) + '\n')
      return new Response(
        new ReadableStream({
          start(c) {
            c.enqueue(data({ delta: src.split('>')[0] }))
            window.release = () => {
              c.enqueue(data({ delta: '>' + src.split('>')[1] }))
              if (text !== '중단') c.enqueue(data({ src }))
              c.close()
            }
          },
        })
      )
    }
  })
  await p.goto('http://127.0.0.1:8137/')
  await p.check('#early')
  const say = (final, suffix = '') =>
    p.evaluate(([f, s]) => mic('한국어로 숫자 계산을 해 주는 앱' + s, f), [final, suffix])
  await p.click('#voice')
  await say(false)
  await p.waitForSelector('#preview input')
  await p.evaluate(() => release())
  await p.waitForFunction(() => document.querySelector('#code').textContent.includes('합계'))
  assert.equal(await p.locator('#app output').count(), 0)
  await say(true)
  await p.waitForSelector('#app output')
  assert.equal(await p.innerText('#app output'), '5')
  await p.click('#voice')
  await say(false)
  await p.waitForSelector('#preview input')
  await say(true, '수정')
  await p.waitForFunction(() => calls.length === 3)
  await p.evaluate(() => release())
  await p.waitForFunction(() => document.querySelector('#app output')?.textContent === '8')
  await p.fill('#goal', '중단')
  await p.click('#make')
  await p.waitForSelector('#preview input')
  await p.evaluate(() => release())
  await p.waitForFunction(() => document.querySelector('#status').textContent === '응답 중단')
  assert.equal(await p.innerText('#app output'), '8')
  await p.fill('#goal', '금액에 3을 곱해 줘')
  await p.click('#make')
  await p.locator('[data-variable="금액"]').fill('7')
  assert.equal(await p.innerText('#app output'), '21')
  assert.equal(await p.evaluate(() => calls.length), 4)
  assert.deepEqual(errors, [])
  console.log('Synthetic speech and SSE: preview, reuse, change, interrupted stream passed')
} finally {
  await b.close()
}

// Optional browser dependency. No remote API, microphone or model is used.
import { createRequire } from 'node:module'
import { once } from 'node:events'
import { createApp } from './server.js'

const { chromium } = createRequire(import.meta.url)('playwright')
const server = createApp({ ai: false }).listen(0, '127.0.0.1')
await once(server, 'listening')
const address = 'http://127.0.0.1:' + server.address().port
let browser
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
  const page = await browser.newPage()
  await page.goto(address)
  await page.waitForSelector('.digits')
  console.log('Node', process.version, 'Chromium', browser.version())
  // Rotate through all seven modules. Force layout and verify the first control
  // is enabled. Then wait for two animation frames, matching the UI readout.
  const samples = await page.evaluate(async () => {
    const cases = [
      ['장보기 체크리스트에 우유, 달걀, 빵 넣어 줘', '.checklist input'],
      ['86,000원 4명이서 더치페이', '.split input'],
      ['물 8잔 마시기 카운터', '.counter button'],
      ['메모장', '.notes textarea'],
      ['운동 기록표에 날짜, 운동명, 무게(kg), 횟수(회)', '.tracker input'],
      ['주문 계산기: 단가 4500원 × 수량 12개 - 쿠폰 500원', '.calculator input'],
      ['25분 집중하고 5분 쉬는 타이머 만들어 줘', '.timer .primary'],
    ]
    const result = []
    const field = document.querySelector('#text')
    const next = () => new Promise((resolve) => requestAnimationFrame(resolve))
    for (let i = 0; i < 154; i++) {
      const [text, selector] = cases[i % cases.length]
      field.value = text
      const start = performance.now()
      field.dispatchEvent(new InputEvent('input', { bubbles: true }))
      const control = document.querySelector('.widget' + selector)
      if (!control || control.disabled || !control.getBoundingClientRect().width)
        throw new Error(text)
      const ready = performance.now() - start
      await next()
      await next()
      if (i >= 14) result.push({ ready, frame: performance.now() - start })
    }
    return result
  })
  for (const key of ['ready', 'frame']) {
    const sorted = samples.map((x) => x[key]).sort((a, b) => a - b)
    const quantile = (p) => sorted[Math.ceil(sorted.length * p) - 1].toFixed(2)
    console.log(key, sorted.length, 'samples, p50', quantile(0.5), 'ms, p95', quantile(0.95), 'ms')
  }
} finally {
  await browser?.close()
  server.close()
  server.closeAllConnections()
}

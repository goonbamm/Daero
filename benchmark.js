// Local Chromium only. No remote API, microphone or model is used.
import { chromium } from 'playwright'
import { once } from 'node:events'
import { writeFile } from 'node:fs/promises'
import { cpus, availableParallelism, arch, platform } from 'node:os'
import { createApp } from './server.js'

const server = createApp({ ai: false }).listen(0, '127.0.0.1')
await once(server, 'listening')
const address = 'http://127.0.0.1:' + server.address().port
let browser
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
  const page = await browser.newPage()
  await page.goto(address)
  await page.waitForSelector('.widget.program')
  const environment = {
    node: process.version,
    chromium: browser.version(),
    platform: platform(),
    arch: arch(),
    cpu: cpus()[0].model,
    parallelism: availableParallelism(),
  }
  console.log(environment)
  const samples = await page.evaluate(async () => {
    const { mount } = await import('./browser.js')
    const cases = [
      ['장보기 체크리스트에 우유, 달걀, 빵 넣어 줘', '.checklist input'],
      ['86,000원 4명이서 더치페이', '.split input'],
      ['물 8잔 마시기 카운터', '.counter button'],
      ['메모장', '.notes textarea'],
      ['운동 기록표에 날짜, 운동명, 무게(kg), 횟수(회)', '.tracker input'],
      ['주문 계산기: 단가 4500원 × 수량 12개 - 쿠폰 500원', '.calculator input'],
      ['25분 집중하고 5분 쉬는 타이머 만들어 줘', '.timer .primary'],
    ]
    const field = document.querySelector('#text')
    const target = document.querySelector('#surface')
    const next = () => new Promise((resolve) => requestAnimationFrame(resolve))
    const rows = []
    for (const mode of ['playground', 'newRenderer']) {
      for (let i = 0; i < 154; i++) {
        const [text, selector] = cases[i % cases.length]
        field.value = text
        let instance
        const start = performance.now()
        if (mode === 'playground') {
          // Repeated inputs can reuse widgets and include playground UI updates.
          field.dispatchEvent(new InputEvent('input', { bubbles: true }))
        } else {
          // Include session creation, app planning and new widget construction.
          // The module and assets are already loaded for both conditions.
          instance = mount(target)
          instance.session.begin().commit(text)
        }
        const control = target.querySelector('.widget' + selector)
        if (!control || control.disabled || !control.getBoundingClientRect().width)
          throw new Error(text)
        const ready = performance.now() - start
        await next()
        await next()
        if (i >= 14) rows.push({ mode, selector, ready, frame: performance.now() - start })
        instance?.destroy()
      }
    }
    return rows.map(({ mode, selector, ready, frame }) => [
      mode,
      selector,
      +ready.toFixed(3),
      +frame.toFixed(3),
    ])
  })
  const summary = {}
  for (const mode of ['playground', 'newRenderer']) {
    const rows = samples.filter((s) => s[0] === mode)
    for (const [index, key] of [
      [2, 'ready'],
      [3, 'frame'],
    ]) {
      const sorted = rows.map((x) => x[index]).sort((a, b) => a - b)
      const quantile = (p) => sorted[Math.ceil(sorted.length * p) - 1]
      summary[mode + ' ' + key] = {
        count: sorted.length,
        p50ms: quantile(0.5),
        p95ms: quantile(0.95),
      }
    }
  }
  console.table(summary)
  if (process.argv.includes('--write')) {
    const report = {
      environment,
      summary,
      columns: ['mode', 'selector', 'readyMs', 'frameMs'],
      samples,
    }
    await writeFile('research/results/browser.json', JSON.stringify(report) + '\n')
  }
} finally {
  await browser?.close()
  server.close()
  server.closeAllConnections()
}

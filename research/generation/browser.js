// Run this only against a trusted baseline checkout. Never fetch or execute
// external code in the test. Cross-version runs use a single Chromium process.
import { chromium } from 'playwright'
import { once } from 'node:events'
import { writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { cpus, availableParallelism, arch, platform } from 'node:os'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createApp } from '../../server.js'
import { task, summary } from './tasks.js'
import { anticipate } from '../../public/prefill.js'
import { jsonl } from './score.js'

const servers = []
const arg = process.argv.indexOf('--baseline')
const baseline = arg >= 0 ? resolve(process.argv[arg + 1]) : null
const write = process.argv.includes('--write')
if (write && !baseline)
  throw new Error('--write requires --baseline <path to a clean v0.2 checkout>')
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
async function pageFor(make, ai = false) {
  const server = make({
    ai,
    generator: async function* () {
      throw new Error('Offline benchmark')
    },
  }).listen(0, '127.0.0.1')
  servers.push(server)
  await once(server, 'listening')
  const page = await browser.newPage({ viewport: { width: 1280, height: 820 } })
  await page.goto('http://127.0.0.1:' + server.address().port)
  await page.waitForSelector('#surface .widget')
  if (ai) await page.waitForSelector('#ai')
  return page
}
async function measure(page, batch) {
  return page.evaluate(async (cases) => {
    const input = document.querySelector('#text')
    const output = document.querySelector('#surface')
    const next = () => new Promise((r) => requestAnimationFrame(r))
    const results = []
    await next()
    for (const t of cases) {
      input.value = t.text
      const start = performance.now()
      input.dispatchEvent(new InputEvent('input', { bubbles: true }))
      const control = document.querySelector(t.early ? t.selector : '#surface ' + t.selector)
      if (!control || control.disabled || !control.getBoundingClientRect().width)
        throw new Error(t.text)
      const ready = performance.now() - start
      await next()
      await next()
      const frame = performance.now() - start
      if (t.early) {
        const labels = Array.from(
          document.querySelectorAll('#early input'),
          (n) => n.getAttribute('aria-label').split(' 미리 입력')[0]
        )
        if (JSON.stringify(labels) !== JSON.stringify(t.early))
          throw new Error('Late fields ' + t.text)
        control.value = '3'
        if (control.value !== '3') throw new Error('Unusable input')
      }
      if (t.title) {
        if (output.querySelector('.program h2').textContent !== t.title)
          throw new Error('Stale UI for ' + t.text)
        if (t.set !== undefined) {
          control.value = t.set
          control.dispatchEvent(new InputEvent('input', { bubbles: true }))
        } else control.click()
        const value = output.querySelector(t.check || '.program output')?.textContent
        if (Number(value?.replaceAll(',', '')) !== t.expected)
          throw new Error(t.text + ' got ' + value + ' expected ' + t.expected)
      }
      results.push([+ready.toFixed(3), +frame.toFixed(3)])
    }
    return results
  }, batch)
}
try {
  const environment = {
    node: process.version,
    chromium: browser.version(),
    platform: platform(),
    arch: arch(),
    cpu: cpus()[0].model,
    parallelism: availableParallelism(),
    viewport: [1280, 820],
  }
  const modes = []
  if (baseline) {
    const git = (...args) =>
      execFileSync('git', ['-C', baseline, ...args], { encoding: 'utf8' }).trim()
    environment.baseline = git('rev-parse', 'HEAD')
    if (git('status', '--porcelain', '--untracked-files=no'))
      throw new Error('Use a clean baseline checkout')
    modes.push([
      'v0.2 catalog',
      await pageFor((await import(pathToFileURL(resolve(baseline, 'server.js')))).createApp),
      false,
    ])
  }
  modes.push(
    ['current catalog', await pageFor(createApp), false],
    ['current programs', await pageFor(createApp), true]
  )
  const samples = [],
    cold = {}
  for (let block = 0; block <= 10; block++) {
    // Rotate and reverse blocks to avoid always favoring the first page.
    let order = modes.map((_, i) => modes[(i + block) % modes.length])
    if (block % 2) order.reverse()
    for (const [mode, page, program] of order) {
      const batch = Array.from({ length: 14 }, (_, i) => task(block * 14 + i, program))
      const results = await measure(page, batch)
      if (!block) {
        cold[mode] = results[0]
        continue
      }
      for (const [i, values] of results.entries()) {
        const t = batch[i]
        samples.push([
          mode,
          t.kind,
          block * 14 + i,
          ...values,
          createHash('sha256').update(t.text).digest('hex').slice(0, 16),
        ])
      }
    }
  }
  const freeform = (
    await Promise.all(
      ['prompts', 'holdout'].map((file) => jsonl(new URL(file + '.jsonl', import.meta.url)))
    )
  ).flat()
  const cases = freeform
    .map(({ id, request: text }) => ({
      id,
      text,
      selector: '#early input',
      early: anticipate(text),
    }))
    .filter((v) => v.early.length)
  const earlyPage = await pageFor(createApp, true)
  const early = (await measure(earlyPage, cases)).map(([ready, frame], i) => [
    cases[i].id,
    cases[i].early,
    ready,
    frame,
  ])
  console.table(
    early.map(([id, labels, ready, frame]) => ({ id, labels: labels.join(' / '), ready, frame }))
  )
  const report = {
    environment,
    summary: summary(samples),
    cold,
    early,
    columns: ['mode', 'kind', 'index', 'readyMs', 'frameMs', 'promptHash'],
    samples,
  }
  console.log(environment, cold)
  console.table(report.summary)
  if (write)
    await writeFile(
      new URL('../results/program-browser.json', import.meta.url),
      JSON.stringify(report) + '\n'
    )
} finally {
  await browser.close()
  for (const server of servers) {
    server.close()
    server.closeAllConnections()
  }
}

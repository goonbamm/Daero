import { chromium } from 'playwright'
import { build } from 'esbuild'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { digest, file } from './deps.js'
import { cpus, availableParallelism, platform, arch } from 'node:os'
import assert from 'node:assert/strict'

export { digest, file, json, write } from './deps.js'

export async function withPage(run) {
  const code = (
    await build({
      entryPoints: [fileURLToPath(file('./driver.js'))],
      bundle: true,
      write: false,
      minify: true,
      format: 'iife',
      globalName: 'bench',
      define: { 'process.env.NODE_ENV': '"production"' },
    })
  ).outputFiles[0].text
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
  try {
    const page = await browser.newPage({
      offline: true,
      locale: 'ko-KR',
      viewport: { width: 1024, height: 768 },
    })
    const errors = [],
      urls = []
    page.on('pageerror', (error) => errors.push(error.message.slice(0, 200)))
    page.on('request', (r) => {
      if (/^https?:/.test(r.url())) urls.push(r.url())
    })
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text().slice(0, 200))
    })
    await page.setContent('<!doctype html><html lang="ko"><body><main></main></body></html>')
    await page.addStyleTag({ content: await readFile(file('../../public/widgets.css'), 'utf8') })
    await page.addScriptTag({ content: code })
    await page.evaluate(() => document.fonts.ready.then(() => true))
    await run(page, errors, {
      browser: browser.version(),
      cpu: cpus()[0].model,
      parallelism: availableParallelism(),
      system: platform() + '-' + arch(),
      node: process.version,
      bundle: digest(code),
      lock: digest(await readFile(file('package-lock.json'))),
    })
    assert.deepEqual(urls, [], 'Unexpected network request')
  } finally {
    await browser.close()
  }
}

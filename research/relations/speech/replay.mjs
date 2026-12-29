// Run one page at a time. Both arms see identical prerecorded callbacks, then
// isolated clean-text and final-ASR-text diagnostics in fresh pages.
import assert from 'node:assert/strict'
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { chromium } from 'playwright'
import { exercise } from './browser.mjs'
import {
  arms,
  fingerprints,
  hash,
  load,
  modes,
  schedule,
  steps,
  trials,
  viewport,
} from './fixture.mjs'

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { smoke: { type: 'boolean', default: false } },
})
if (positionals.length !== 3)
  throw Error('Usage: node replay.mjs control.html candidate.html out.jsonl [--smoke]')
const [control, candidate, out] = positionals
const paths = [control, candidate]
const builds = paths.map((path) => readFileSync(path))
const html = builds.map(hash)
const files = fingerprints()
const items = load().slice(0, values.smoke ? 1 : undefined)
const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM_PATH ||
    (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
})
async function trial({ arm, mode, item }) {
  const { goal, digest } = item
  const events = schedule(mode, item)
  const errors = []
  const row = { id: goal.id, arm, mode, trace: digest, errors }
  let page, timer
  try {
    page = await browser.newPage({
      viewport,
      locale: 'ko-KR',
      reducedMotion: 'reduce',
      offline: true,
      serviceWorkers: 'block',
    })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.setContent(builds[arm].toString())
    const result = await Promise.race([
      page.evaluate(exercise, { events, speech: mode === 'stream', steps }),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error('Replay timeout')), events.at(-1)[0] + 10000)
      }),
    ])
    Object.assign(row, result)
  } catch (e) {
    errors.push(e.message)
  } finally {
    clearTimeout(timer)
    await page?.close()
  }
  appendFileSync(out, JSON.stringify(row) + '\n')
  console.error(mode, goal.id, arms[arm], errors.length ? errors : 'complete')
}

try {
  const meta = {
    synthetic: true,
    cohort: 'development',
    smoke: values.smoke,
    count: items.length,
    arms,
    modes,
    steps,
    files,
    html,
    browser: browser.version(),
    viewport,
  }
  writeFileSync(out, JSON.stringify(meta) + '\n', { flag: 'wx' })
  for (const params of trials(items)) await trial(params)
  assert.deepEqual(files, fingerprints())
  paths.forEach((path, i) => assert.equal(hash(readFileSync(path)), html[i]))
} finally {
  await browser.close()
}

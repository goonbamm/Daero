// Optional integration test. Use local model directories and the synthetic
// audio made by speech.py. No real microphone or third-party API is opened.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { startSpeech } from '../../voice-bridge.js'
import { createApp } from '../../server.js'
import { jsonl } from './score.js'
import { trial } from './trial.js'
import { scenarios } from './coupled.js'
import { writeFile } from 'node:fs/promises'

const [models, audio, refine, address] = process.argv.slice(2).filter((s) => !s.startsWith('--'))
const coupled = process.argv.includes('--coupled')
if (!models || !audio || !refine)
  throw new Error('Expected models, synthetic WAV folder and faster-whisper directory')
if (address && !/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(address))
  throw new Error('Use a local server')
const goals = await jsonl(new URL('speech.jsonl', import.meta.url))
let browser, server, voice
try {
  let origin = address
  if (!origin) {
    voice = await startSpeech({
      model: join(models, 'vosk-model-small-ko-0.22'),
      refine,
      python: process.env.PYTHON,
    })
    server = createApp({ voice, ai: false }).listen(0, '127.0.0.1')
    await once(server, 'listening')
    origin = 'http://127.0.0.1:' + server.address().port
  }
  const config = await (await fetch(origin + '/config')).json()
  assert.deepEqual(config.speech, { language: 'ko', refine: true })
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
  if (coupled) {
    const rows = []
    for (const goal of scenarios)
      for (const speaker of ['F2', 'M2']) {
        const row = await trial(browser, origin, goal, speaker, audio, true)
        console.log(row.id, row.text, row.status)
        rows.push(row)
      }
    if (process.argv.includes('--write'))
      await writeFile(
        new URL('../results/generation/coupled-live.json', import.meta.url),
        JSON.stringify({ chromium: browser.version(), rows }, null, 2) + '\n'
      )
  } else
    for (const id of ['ko-bonus', 'ko-cultivate']) {
      const row = await trial(
        browser,
        origin,
        goals.find((g) => g.id === id),
        'F2',
        audio,
        true
      )
      console.log(row.id, row.candidate, '→', row.text, row.status)
      assert.ok(row.actual)
    }
} finally {
  await browser?.close()
  server?.close()
  server?.closeAllConnections()
  voice?.close()
}

// Run synthetic WAVs through Chromium's AudioWorklet, the local WebSocket,
// streaming Vosk and optional local second pass. Only replace getUserMedia.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFile, writeFile } from 'node:fs/promises'
import { createInterface } from 'node:readline'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { trial } from './trial.js'

const [models, audio, refine] = process.argv.slice(2)
if (!models || !audio || !refine)
  throw new Error('Pass Vosk models, the WAV directory and a local faster-whisper directory')
const goals = (await readFile(new URL('speech.jsonl', import.meta.url), 'utf8'))
  .trim()
  .split('\n')
  .map(JSON.parse)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
const rows = []

try {
  for (const [language, name] of [
    ['ko', 'vosk-model-small-ko-0.22'],
    ['en', 'vosk-model-small-en-us-0.15'],
  ]) {
    const proc = spawn(
      process.env.PYTHON || 'python3',
      [
        'examples/voice/server.py',
        '--model',
        join(models, name),
        '--port',
        '0',
        '--refine',
        refine,
        '--language',
        language,
      ],
      { stdio: ['ignore', 'pipe', 'inherit'] }
    )
    const output = createInterface({ input: proc.stdout })
    const exited = once(proc, 'exit')
    try {
      const origin = await Promise.race([
        once(output, 'line', { signal: AbortSignal.timeout(60000) }).then(([url]) => url),
        exited.then(() => {
          throw new Error('Voice server exited early')
        }),
      ])
      assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/)
      for (const goal of goals.filter((g) => g.lang === language)) {
        for (const voice of ['F2', 'M2']) {
          const row = await trial(browser, origin, goal, voice, audio)
          console.log(JSON.stringify(row))
          rows.push(row)
        }
      }
    } finally {
      output.close()
      proc.kill('SIGINT')
      await exited
    }
  }
} finally {
  await browser.close()
}
if (process.argv.includes('--write'))
  await writeFile(
    new URL('../results/generation/live.json', import.meta.url),
    JSON.stringify({ chromium: browser.version(), rows }, null, 2) + '\n'
  )

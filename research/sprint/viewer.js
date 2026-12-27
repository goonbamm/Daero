import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { loadRuns } from './report.js'

const names = ['before', 'after', 'blind-before', 'blind-after']

// Keep only the observations displayed in the standalone file.
function observation(row) {
  const {
    id,
    group,
    speaker,
    request,
    meaning,
    timely,
    passed,
    end,
    earliest,
    lag,
    finalLag,
    events,
    terminal,
    wrong,
    lost,
    error,
  } = row
  return {
    id,
    group,
    speaker,
    request,
    meaning,
    timely,
    passed,
    end,
    lag,
    finalLag,
    firstLag: Number.isFinite(earliest) && Number.isFinite(end) ? earliest - end : null,
    transcript: Number.isFinite(finalLag) ? events.at(-1)?.[1] : null,
    terminal: terminal?.filter(([key, value]) => key || value),
    wrong,
    lost,
    error,
  }
}

export function build(runs) {
  const data = names.map((name) => {
    const run = runs.find((r) => r.name === name)
    if (!run) throw new Error('Missing sprint run: ' + name)
    return { ...run, rows: run.rows.map(observation) }
  })
  const template = readFileSync(new URL('./timeline.html', import.meta.url), 'utf8')
  return template.replace('<!--DATA-->', () => JSON.stringify(data).replaceAll('<', '\\u003c'))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { runs } = loadRuns()
  const dir = new URL('../../dist/', import.meta.url)
  mkdirSync(dir, { recursive: true })
  writeFileSync(new URL('Daero-sprint.html', dir), build(runs))
}

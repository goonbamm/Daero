// Package saved, synthetic traces as an offline report. Never execute a
// generated app in the browser. Bracket each event with its recorded ready time.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { grade } from '../../grade.mjs'
import { incorrectCue } from '../judge.mjs'

const [manifest, folder, dest] = process.argv.slice(2)
if (!dest) throw Error('Usage: node make.mjs <holdout.jsonl> <results> <report.html>')
const read = (name) => readFileSync(join(folder, name))
const parse = (data) =>
  data
    .toString()
    .trim()
    .split('\n')
    .map((s) => JSON.parse(s))
const goals = parse(readFileSync(manifest))
const byId = new Map(parse(gunzipSync(read('runs.jsonl.gz'))).map((t) => [t.id, t]))
const scores = new Map(parse(read('cases.jsonl')).map((r) => [r.id + '/' + r.mode, r]))
const modes = JSON.parse(read('environment.json')).routes
const groups = JSON.parse(read('summary.json')).categories
assert.equal(goals.length, 180)
assert.equal(byId.size, goals.length)
const cases = goals.map(({ id, text, target, split, voice }) => {
  const { duration, stop, runs } = byId.get(id)
  const checked = new Map()
  const tracks = modes.map((mode) => {
    const m = scores.get(id + '/' + mode)
    const { events } = runs.find((x) => x.mode === mode)
    let prev = ''
    const changes = []
    let wrong = false
    for (const e of events) {
      const { source, partial, final, ready, transcript, prediction } = e
      if (!checked.has(source)) checked.set(source, grade(source, target))
      const ok = checked.get(source).pass
      const cue = partial && Object.keys(partial).length
      const state = source
        ? ok
          ? 'ok'
          : 'bad'
        : final
          ? target
            ? 'miss'
            : 'reject'
          : cue
            ? incorrectCue(partial, target)
              ? 'alert'
              : 'input'
            : 'wait'
      const info =
        prediction ?? (source ? source.split('\n')[0].replace(/^app /, '') : cue ? partial : null)
      const value = [state, info, transcript || '', !!final]
      const code = JSON.stringify(value)
      if (code !== prev) changes.push([ready, ...value])
      prev = code
      if (source && !ok && !final) wrong = true
      if (final) assert.equal(ok, m.pass)
    }
    assert.equal(wrong, m.wrong)
    assert(changes.at(-1)[4])
    return {
      changes,
      pass: m.pass,
      early: m.early,
      wrong: m.wrong,
      lead: m.lead,
      stop: m.stopMs,
      work: m.work,
    }
  })
  const ref = scores.get(id + '/staged')
  return { id, text, target, split, voice, duration, stop, tracks, novel: ref.novel }
})
const top = modes.map((mode) => {
  const { n, pass, early, wrong, rtf, stopMs } = groups.positive[mode]
  return { n, pass, early, wrong, rtf, p95: stopMs[1], falseApps: groups.outside[mode].app }
})
const encode = JSON.stringify({ modes, cases, top }).replaceAll('<', '\\u003c')
const template = readFileSync(new URL('./index.html', import.meta.url), 'utf8')
const logo = readFileSync(new URL('../../../../public/logo.svg', import.meta.url), 'utf8')
assert(template.includes('<!--PAYLOAD-->') && template.includes('<!--LOGO-->'))
writeFileSync(
  dest,
  template.replace('<!--LOGO-->', () => logo).replace('<!--PAYLOAD-->', () => encode)
)
console.log('Packaged', cases.length, 'utterances ×', modes.length, 'streaming modes')

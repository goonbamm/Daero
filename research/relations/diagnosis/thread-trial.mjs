// Three ways to call the earlier planner on a single completed request.
// Use the same disposable build for all arms. No blind or fresh test prompt.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, appendFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { sha, withBrowser } from '../ui/browser.mjs'
import { lines } from '../field/mask.mjs'

const labels = ['cold', 'lazy', 'early']
const scripts = [
  'measure.mjs',
  ...['thread.py', 'thread-hooks.js', 'thread.mjs', 'thread-trial.mjs'].map(
    (s) => '../diagnosis/' + s
  ),
]
const artifacts = {
  'worker.html': 'ddbb62e28ff5557078a53f1f6b8fb6124dd756d0c0dca2f0343b1e84a24e5dc0',
  'measure.mjs': 'a39eb27bc8df1a6a201adba653346fe2f69db91be4956c142a2bbfdd4d03d841',
  'isolated.js': '3bbfe673df244122425862f0495d5153a601cb63c68ae516b034cb271ebf3970',
}

const [firstMeta, ...earlier] = lines(new URL('./paired.jsonl.gz', import.meta.url))
const originals = earlier.filter((r) => r.arm === 'lab' && r.repeat === 1)
assert.equal(originals.length, 66)
const small = ['scope-1-a', 'example1', 'S13', 'external12', 'R09', 'external10']
function schedule(pilot) {
  const tasks = []
  for (const [index, row] of originals.entries()) {
    const { id, set, text, mode, width, height } = row
    if (pilot && !small.includes(id)) continue
    assert.equal(mode, 'submit')
    const windows = index % 2 ? [500, 150] : [150, 500]
    for (const idle of windows) {
      const order = idle === 150 ? labels : ['cold', 'early']
      const first = order.map((_, j) => order[(index + j) % order.length])
      for (const [i, rotation] of [first, first.toReversed()].entries()) {
        for (const [j, arm] of rotation.entries()) {
          tasks.push({
            id,
            set,
            text,
            mode,
            width,
            height,
            idle,
            repeat: i + 1,
            position: j + 1,
            arm,
          })
        }
      }
    }
  }
  assert.equal(tasks.length, pilot ? 60 : 660)
  return tasks
}

async function opportunity({ arm, idle }) {
  const frame = () => new Promise((done) => requestAnimationFrame(() => done(performance.now())))
  const snapshot = () =>
    JSON.stringify([
      document.querySelector('#text').value,
      document.querySelector('#surface').innerHTML,
    ])
  const before = snapshot()
  const start = await frame()
  const stamps = [start]
  const sample = () => {
    stamps.push(performance.now())
    if (!globalThis.trialClock?.end) requestAnimationFrame(sample)
  }
  globalThis.trialFrames = stamps
  requestAnimationFrame(sample)
  const t = performance.now()
  globalThis.beginTrial(arm)
  const cost = performance.now() - t
  let now
  do now = await frame()
  while (now - start < idle)
  return { cost, elapsed: now - start, stable: snapshot() === before }
}

function collect() {
  const stats = globalThis.endTrial()
  const origin = globalThis.trialFrames[0]
  const frames = globalThis.trialFrames.map((x) => x - origin)
  const times = Object.fromEntries(
    Object.entries(globalThis.trialClock).map(([k, t]) => [k, t - origin])
  )
  return { stats, frames, times }
}

async function run(directory, dest, flag) {
  assert(flag == null || flag === '--pilot')
  const pilot = !!flag
  const tasks = schedule(pilot)
  const file = (name) => resolve(directory, name)
  for (const [name, hash] of Object.entries(artifacts))
    assert.equal(sha(readFileSync(file(name))), hash, name)
  const { measure } = await import(pathToFileURL(file('measure.mjs')))
  await withBrowser(
    labels.map(() => file('worker.html')),
    scripts,
    async (meta, visit) => {
      for (const arm of labels)
        for (const key of ['css', 'widgets', 'header', 'head'])
          assert.equal(meta[arm][key], firstMeta.lab[key], key)
      writeFileSync(
        dest,
        JSON.stringify({ ...meta, artifacts, pilot, schedule: sha(JSON.stringify(tasks)) }) + '\n',
        { flag: 'wx' }
      )
      for (const task of tasks) {
        const row = { ...task }
        await visit(row, async (page) => {
          row.pre = await page.evaluate(opportunity, { arm: row.arm, idle: row.idle })
          await measure(page, row)
          Object.assign(row, await page.evaluate(collect))
        })
        appendFileSync(dest, JSON.stringify(row) + '\n')
        assert.deepEqual(row.errors, [], row.id + ' ' + row.arm + ' ' + JSON.stringify(row.errors))
      }
    },
    labels
  )
}
export { schedule, originals, scripts, artifacts, firstMeta }
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await run(...process.argv.slice(2))

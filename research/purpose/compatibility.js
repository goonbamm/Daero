// Check the actual npm payload against v0.6. Requires a full Git checkout,
// npm ci and a writable temporary directory. No network fetches.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const baseline = 'ba6218395df146db8ab94174786c2035478080f0'
const root = fileURLToPath(new URL('../..', import.meta.url))
const work = mkdtempSync(join(tmpdir(), 'daero-compat-'))
const old = join(work, 'before')
const next = join(work, 'node_modules', 'realtime-genapp')
const read = (file) => readFileSync(file, 'utf8')
const json = (file) => JSON.parse(read(file))
const load = (folder, file) => import(pathToFileURL(join(folder, 'public', file + '.js')).href)
const run = (name, args, options = {}) =>
  execFileSync(name, args, { cwd: root, maxBuffer: 64 * 1024 * 1024, ...options })
mkdirSync(old)
mkdirSync(next, { recursive: true })
run('tar', ['-xf', '-', '-C', old], {
  input: run('git', [
    'archive',
    baseline,
    'package.json',
    'public',
    'research',
    'docs',
    'recipes.md',
    'tests/sdk.ts',
  ]),
})
const [entry] = JSON.parse(
  run('npm', ['pack', '--json', '--offline', '--ignore-scripts', '--pack-destination', work])
)
run('tar', ['-xf', join(work, entry.filename), '--strip-components=1', '-C', next])
const prior = json(join(old, 'package.json'))
const pkg = json(join(next, 'package.json'))
assert.equal(prior.name, pkg.name)
for (const [key, value] of Object.entries(prior.exports)) assert.deepEqual(pkg.exports[key], value)
for (const name of prior.files) if (!name.includes('*')) readFileSync(join(next, name))

writeFileSync(join(work, 'package.json'), JSON.stringify({ type: 'module' }))
writeFileSync(join(work, 'legacy.ts'), read(join(old, 'tests', 'sdk.ts')))
writeFileSync(
  join(work, 'assign.ts'),
  `import * as old from './before/public/index.js'
import * as oldBrowser from './before/public/browser.js'
import * as sdk from 'realtime-genapp'
import * as browser from 'realtime-genapp/browser'
const priorSDK: typeof old = sdk
const priorBrowser: typeof oldBrowser = browser
`
)
writeFileSync(
  join(work, 'tsconfig.json'),
  JSON.stringify({
    compilerOptions: json(join(root, 'tsconfig.json')).compilerOptions,
    files: ['legacy.ts', 'assign.ts'],
  })
)
run(process.execPath, [join(root, 'node_modules/typescript/lib/tsc.js'), '-p', work], {
  stdio: 'inherit',
})
let named = 0
for (const file of ['index', 'browser']) {
  const before = await load(old, file)
  const after = await load(next, file)
  for (const key of Object.keys(before)) {
    assert.equal(typeof after[key], typeof before[key], key)
    named++
  }
}
const sdk = await load(old, 'index')
const packed = await load(next, 'index')
const specs = new Map()
function keep(spec) {
  const line = sdk.encodeLine(spec)
  specs.set(line, spec)
}
for (const [, app] of (await load(old, 'recipes')).default) {
  assert.equal(packed.valid(app), sdk.valid(app))
  for (const spec of app) keep(spec)
}
for (const { initial, target } of (await load(old, 'validation')).default)
  for (const spec of [...(initial ?? []), ...(target ?? [])]) keep(spec)
const source = new Set()
function sample(program) {
  if (typeof program === 'string' && /^app [^\n]+\n/.test(program) && sdk.isProgram(program))
    source.add(program)
}
function collect(data) {
  if (typeof data === 'string') sample(data)
  else if (data && typeof data === 'object') for (const v of Object.values(data)) collect(v)
}
for (const file of readdirSync(join(old, 'research'), { recursive: true })) {
  if (!/\.(jsonl|json)$/.test(file)) continue
  const body = read(join(old, 'research', file))
  if (file.endsWith('.json')) collect(JSON.parse(body))
  else
    for (const line of body.split('\n'))
      if (line.trim()) {
        const row = JSON.parse(line)
        collect(row)
        if (typeof row.request === 'string') sample(sdk.plan(row.request)?.[0]?.source)
      }
}
const guide = read(join(old, 'docs/program.md'))
for (const [, code] of guide.matchAll(/\`\`\`(?:genlet|text)\n(app [\s\S]*?)\n\`\`\`/g))
  sample(code)
for (const code of source) keep({ type: 'program', source: code })

let actions = 0
function digest(machine) {
  return { view: machine.view, title: machine.title, undo: machine.canUndo }
}
function outcomes(code, api) {
  const machine = api.createMachine(code)
  const history = [digest(machine)]
  if (/\b(?:random|shuffle|pick)\(/.test(code)) return history
  for (const v of machine.view) {
    try {
      let changed = false
      if (v.kind === 'num') changed = machine.set(v.label, 7)
      else if (v.kind === 'text') changed = machine.set(v.label, 'Oak')
      else if (v.kind === 'check') changed = machine.set(v.label, !v.value)
      else if (v.interactive && v.enabled !== false) changed = machine.press(v.id)
      if (changed) history.push(digest(machine))
    } catch (e) {
      history.push(e.name)
    }
  }
  while (machine.undo()) history.push(digest(machine))
  machine.reset()
  history.push(digest(machine))
  return history
}

for (const [line, spec] of specs) {
  assert.deepEqual(packed.decodeLine(line), spec)
  assert.equal(packed.encodeLine(spec), line)
  // A split linked to a tracker is serializable but invalid on its own.
  assert.equal(packed.valid([spec]), sdk.valid([spec]))
  if (spec.type === 'program') {
    const expected = outcomes(spec.source, sdk)
    assert.deepEqual(outcomes(spec.source, packed), expected)
    actions += expected.length
  }
}
assert.ok(specs.size > 100 && source.size > 90)
console.log(
  JSON.stringify({
    baseline,
    version: pkg.version,
    entryPoints: Object.keys(prior.exports).length,
    exports: named,
    strictTypes: true,
    records: specs.size,
    programs: source.size,
    observations: actions,
    archiveBytes: entry.size,
    unpackedBytes: entry.unpackedSize,
  })
)

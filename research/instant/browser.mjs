import fs from 'node:fs'
import { spawnSync } from 'node:child_process'
const read = (f) => JSON.parse(fs.readFileSync(f + '.json'))
const apps = read('items').filter((r) => r.passed)
const tests = ['a', 'b', 'c'].flatMap((k) => read('tests-' + k))
const cases = apps.flatMap(({ id, src }) =>
  tests.find((x) => x.id === id).suites.map((steps, i) => ({ id: id + '-' + i, src, steps }))
)
fs.writeFileSync('steps.json', JSON.stringify(cases, null, 2))
process.exitCode =
  spawnSync(process.execPath, ['../compact/browser.mjs', process.argv[2], 'steps.json'], {
    stdio: 'inherit',
  }).status ?? 1

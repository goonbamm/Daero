// Post-hoc control: overwrite predicted roles from explicit constraints
// without running synthetic interactions. No access to criteria or outcomes.
// This script is not a planner dependency or an additional primary contender.
import assert from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'
import { compile } from './compile.mjs'
import { createProbe } from './planner.mjs'
import { valid } from '../../public/schema.js'
import { createMachine } from '../../public/program.js'
import { read, lines, save } from './blind/common.mjs'
const direct = createProbe({ verify: false })
const results = {}
const get = (s) => read(new URL('results/' + s, import.meta.url))
for (const set of ['free', 'records', 'pairs']) {
  const capture = JSON.parse(get(set + '/capture.json'))
  process.env.DAERO_REFERENCE_DATE = capture.referenceDate
  const rows = lines(get(set + '/requests.jsonl')).map(({ id, text }) => {
    const { path, specs, reference } = direct.inspect(text)
    const stored = capture.answers[id]
    assert.deepEqual(specs ?? [], stored.direct)
    let candidate = stored.direct
    if (path === 'direct') {
      const result = compile(reference)
      if (result && valid(result)) {
        try {
          createMachine(result[0].source)
          candidate = result
        } catch (e) {
          if (!(e instanceof SyntaxError || e instanceof RangeError)) throw e
        }
      }
    }
    const same = isDeepStrictEqual(candidate, stored.probe)
    const changed = !isDeepStrictEqual(candidate, stored.direct)
    return { id, same, changed, ...(!same ? { candidate } : {}) }
  })
  const differences = rows.filter((r) => !r.same)
  results[set] = {
    n: rows.length,
    changedFromDirect: rows.filter((r) => r.changed).length,
    identicalToProbe: rows.length - differences.length,
    differences,
  }
  console.log(
    set,
    results[set].identicalToProbe,
    'of',
    rows.length,
    'identical to Probe',
    differences.map((r) => r.id)
  )
}
save(process.argv[2], JSON.stringify(results, null, 2) + '\n')

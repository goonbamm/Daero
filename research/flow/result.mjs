// Join the adjudications only after both A/B responses have been reviewed.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const read = (name) => JSON.parse(readFileSync(new URL(name + '.json', import.meta.url)))
const report = {}
for (const group of ['open', 'targeted']) {
  const first = read(group + '-first'),
    goals = read(group),
    key = read(group + '-review.json.key'),
    review = read(group + '-review')
  const grades = read(group + '-grades')
  assert.equal(grades.length, goals.length * 2)
  const rows = goals.flatMap(({ id }) =>
    ['wiring', 'flow'].map((name) => {
      const links = key.filter((k) => k.id === id && k.name === name)
      assert.equal(links.length, 1)
      const { sample } = links[0]
      const chosen = grades.filter((r) => r.id === id && r.sample === sample)
      assert.equal(chosen.length, 1, id + sample)
      const { pass, reason } = chosen[0]
      const arm = first.find((x) => x.id === id && x.name === name)
      const masked = review.find((x) => x.id === id && x.sample === sample)
      for (const [field, value] of Object.entries(masked))
        if (field !== 'sample') assert.deepEqual(value, arm[field])
      assert.equal(typeof pass, 'boolean')
      assert(typeof reason === 'string' && reason.trim())
      if (pass) assert(!arm.declined && !arm.errors.length && !arm.overflow && !arm.wideOverflow)
      return {
        id,
        name,
        sample,
        route: arm.declined ? 'declined' : (arm.proposal ?? 'ordinary'),
        pass,
        reason,
      }
    })
  )
  const summary = {}
  for (const name of ['wiring', 'flow']) {
    const r = rows.filter((x) => x.name === name)
    const ids = (fn) => r.filter(fn).map((x) => x.id)
    summary[name] = {
      attempts: r.length,
      passed: ids((x) => x.pass),
      direct: ids((x) => x.pass && x.route === name),
      fallback: ids((x) => x.pass && x.route === 'ordinary'),
      modelResponses: ids((x) => x.route === name).length,
      declined: ids((x) => x.route === 'declined').length,
    }
  }
  report[group] = { summary, rows }
}
console.log(JSON.stringify(report, null, 2))

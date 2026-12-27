// Timing of the endpoint decision is counted in samples, without recording
// values from recognition previews or any downstream application output.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

function check(fine) {
  const base = fine ? 'pause-fine' : 'pauses'
  const { sampleRate, cap, activeCap, minimumQuiet, rows } = JSON.parse(
    readFileSync(new URL('../results/purpose/' + base + '.json', import.meta.url))
  )
  assert.equal(sampleRate, 16000)
  assert.equal(cap, 16)
  assert.equal(activeCap, 96)
  assert.deepEqual(minimumQuiet, [10, 11, 12, 13, 14, 15, 16])
  assert.equal(rows.length, fine ? 324 : 600)
  const eligible = new Set(
    ['first', 'second', 'third'].flatMap((name) =>
      readFileSync(new URL('corpus/' + name + '.jsonl', import.meta.url), 'utf8')
        .trim()
        .split('\n')
        .map((line) => {
          const row = JSON.parse(line)
          return row.id + '-' + row.speaker
        })
    )
  )
  const observed = new Set()
  for (const [key, ms, ...times] of rows) {
    assert.ok(eligible.has(key))
    if (fine) assert.ok(['f12', 's09', 's21', 's36'].includes(key.split('-')[0]))
    assert.ok(
      Number.isInteger(ms) && ms >= 0 && ms <= (fine ? 640 : 64) && ms % (fine ? 8 : 16) === 0
    )
    assert.equal(times.length, minimumQuiet.length)
    assert.ok(
      times.every((offset, i) => Number.isSafeInteger(offset) && (!i || offset >= times[i - 1]))
    )
    const clip = key + ',' + ms
    assert.ok(!observed.has(clip))
    observed.add(clip)
  }
  console.log(
    '| Quiet blocks | Cuts before end | Changed gates | Median ms | p95 ms | Largest extra wait on previously uncut ms |'
  )
  console.log('| ---: | ---: | ---: | ---: | ---: | ---: |')
  for (const [i, k] of minimumQuiet.entries()) {
    const ms = rows.map((row) => row[i + 2] / 16).sort((a, b) => a - b)
    const n = ms.length
    const added = rows.filter((r) => r[2] >= 0).map((r) => (r[i + 2] - r[2]) / 16)
    const changed = rows.filter((row) => row[2] !== row[i + 2]).length
    console.log(
      '| ' +
        [
          k,
          ms.filter((v) => v < 0).length,
          changed,
          ((ms[n / 2 - 1] + ms[n / 2]) / 2).toFixed(1),
          ms[Math.ceil(n * 0.95) - 1].toFixed(1),
          Math.max(...added),
        ].join(' | ') +
        ' |'
    )
  }
}
check(false)
console.log('')
check(true)

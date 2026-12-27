// Offline cross-check for the original everyday calculation suite. The
// original probe can permute field values, so verify the *last actual*
// input/output tuple against roles as displayed, independently of order.
// A mismatch blocks publication of a report. This cannot add a success.
import assert from 'node:assert/strict'

const checks = {
  booth: [/최소판매수량/, (v) => Math.ceil(v(/고정비/) / (v(/판매가/) - v(/^비용/)))],
  ribbon: [/총비용.*원/, (v) => 2 * (v(/가로/) + v(/세로/)) * v(/미터당.*원/)],
  pool: [/시간h/, (v) => (Math.PI * v(/반지름/) ** 2 * v(/높이/)) / v(/시간당부피/)],
  apron: [/최대.*벌/, (v) => Math.floor(v(/보유.*m/) / v(/벌당.*m/))],
  tools: [/회수.*개월/, (v) => Math.ceil(v(/구매.*원/) / v(/월.*원/))],
  walk: [/시간/, (v) => v(/거리km/) / (v(/첫.*속도kmh/) + v(/둘.*속도kmh/))],
  cutout: [/남은면적m²/, (v) => v(/전체가로/) * v(/전체세로/) - v(/제외가로/) * v(/제외세로/)],
  discount: [/정가.*원/, (v) => v(/할인가.*원/) / (1 - v(/할인율/) / 100)],
  hill: [/평균속도km\/h/, (v) => 2 / (1 / v(/첫.*속도kmh/) + 1 / v(/둘.*속도kmh/))],
}

export function auditEveryday({ id, passed, terminal }) {
  if (!passed || !Object.hasOwn(checks, id)) return
  const [output, calculate] = checks[id]
  const read = (pattern) => {
    const items = terminal.filter(([name]) => name && pattern.test(name.replace(/[\s_·]/g, '')))
    assert.equal(items.length, 1, id + ' needs an unambiguous ' + pattern)
    const value = items[0][1]
    assert.ok(value.trim(), id)
    return Number(value.replaceAll(',', ''))
  }
  const expected = calculate(read)
  assert.ok(
    Number.isFinite(expected) &&
      Math.abs(read(output) - expected) < Math.max(0.006, Math.abs(expected) * 0.002),
    id + ' field meanings disagree with the retained numbers'
  )
}

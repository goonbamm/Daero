import { hash } from './source.js'
import { structure } from './check.js'
import { reading } from './speech.js'

export function select(train, known, rows) {
  const patterns = new Set(train.map((r) => structure(r.program, r.values.length)))
  const prior = new Set()
  return rows.map(({ mask, ...item }) => {
    const group = known.has(mask) ? 'train' : prior.has(mask) ? 'duplicate' : 'primary'
    prior.add(mask)
    return {
      ...item,
      group,
      seen: patterns.has(structure(item.program, item.values.length)),
      cue: /[+÷×*/−]|더하|더해|더한|더할|더했|덧셈|빼|뺀|뺄|뺐|뺄셈|차이|곱|나누|나눠|나눈|나눌|나눴|몫|나머지|합계|총합|평균/.test(
        item.request
      ),
    }
  })
}
export function listenSubset(rows) {
  const key = (r) => hash('daero-voice-v1:' + r.id)
  return rows
    .filter((r) => r.group === 'primary' && r.request.length <= 74)
    .sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0))
    .slice(0, 40)
}
export function manifest(rows) {
  return listenSubset(rows).map(({ id, request }, i) => ({
    id,
    speaker: i % 2 ? 'M1' : 'F1',
    seed: 28101 + i,
    request: reading(request),
  }))
}
export const lines = (records) => records.map((r) => JSON.stringify(r)).join('\n') + '\n'

// Each spoken syllable has a label. A distinct alphabet for syllables
// inside numeric literals lets the network separate homophones such as 이.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { reading } from './speech.js'
import { lines } from './selection.js'
import assert from 'node:assert/strict'

export function annotate(text) {
  const literals = text.match(/[0-9]+/g) ?? []
  const parts = text.split(/[0-9]+/)
  const letters = (t) => Array.from(t).filter((x) => /[가-힣]/.test(x))
  const tags = letters(parts[0])
  const values = []
  for (const [k, literal] of literals.entries()) {
    const after = parts[k + 1]
    const spoken = reading(literal + after)
    assert.ok(spoken.endsWith(after))
    const digits = spoken.slice(0, spoken.length - after.length).trim()
    if (!/^[가-힣]+$/.test(digits)) throw Error('Unexpected pronunciation')
    tags.push(...Array.from(digits, (x) => '#' + x))
    tags.push(...letters(after))
    if (k < literals.length - 1 && !letters(after).length) tags.push('·')
    values.push(Number(literal))
  }
  assert.deepEqual(
    tags.filter((x) => x !== '·').map((x) => x.at(-1)),
    letters(reading(text))
  )
  return { tags, values }
}

export function annotations(data) {
  return data.map(({ id, speaker, text, request, group }) => {
    assert.equal(request, reading(text))
    assert.ok(/^[td][0-9]+$/.test(id) && /^[MF][2-5]$/.test(speaker))
    assert.ok((group === 'd' && speaker.endsWith('5')) || (group === 't' && !speaker.endsWith('5')))
    return { file: id + '-' + speaker, group, ...annotate(text) }
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const path = process.argv[2]
  if (!path) throw Error('Usage: node research/math/acoustic-labels.js OUTPUT')
  const data = readFileSync(join(path, 'train-speech.jsonl'), 'utf8')
    .trim()
    .split('\n')
    .map(JSON.parse)
  const targets = annotations(data)
  writeFileSync(join(path, 'train-labels.jsonl'), lines(targets))
  console.log(
    'Numeric syllables',
    targets.flatMap((r) => r.tags).filter((t) => t.startsWith('#')).length
  )
}

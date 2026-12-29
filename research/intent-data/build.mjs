import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { validate } from './exercises.mjs'

export const records = (path) =>
  readFileSync(new URL(path, import.meta.url), 'utf8')
    .trim()
    .split('\n')
    .map(JSON.parse)
export async function build(group) {
  if (!/^[a-z][a-z_0-9]*$/.test(group)) throw Error('unknown group')
  const scenes = records('./sources/' + group + '.jsonl')
  const programs = (await import('./sources/' + group + '.mjs')).default
  return validate(group, scenes, programs)
}
export function stats(data) {
  const xs = data.flatMap((r) => r.solutions)
  const forms = xs.map((s) => s.fingerprint.at(-1))
  return {
    pairs: data.length,
    programs: xs.length,
    checks: xs.reduce((n, s) => n + s.checks, 0),
    wrong: xs.reduce((n, s) => n + s.counterexamples.length, 0),
    core: new Set(forms.map((f) => f.core)).size,
    ambiguous: forms.filter((f) => f.ambiguous).length,
  }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  for (const group of process.argv.slice(2)) {
    const data = await build(group)
    console.log(group, JSON.stringify(stats(data)))
    if (process.env.OUT) {
      mkdirSync(process.env.OUT, { recursive: true })
      writeFileSync(
        resolve(process.env.OUT, group + '.jsonl'),
        data.map((x) => JSON.stringify(x)).join('\n') + '\n'
      )
    }
  }
}

// Freeze all versions including transitive peers in the independent project.
// Do not import its packages in npm run check, the SDK or the demo.
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
export const digest = (s) => createHash('sha256').update(s).digest('hex')
export const file = (path) => new URL(path, import.meta.url)
export const json = async (path) => JSON.parse(await readFile(file(path), 'utf8'))
export const write = (record) => console.log(JSON.stringify(record))
export async function records(path) {
  const text = await readFile(file('../results/comparison/' + path + '.jsonl'), 'utf8')
  return text
    .trim()
    .split('\n')
    .map((s) => JSON.parse(s))
}

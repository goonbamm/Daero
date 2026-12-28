import { readFileSync } from 'node:fs'
import { infer, propose } from '../../public/transformer.js'
const load = (file) => JSON.parse(readFileSync(new URL(file, import.meta.url)))
const standalone = [...load('goals.json'), ...load('short.json')].map(({ id, text }) => ({
  id,
  text,
  ...infer(text),
  accepted: Boolean(propose(text)),
}))
console.log(JSON.stringify(standalone, null, 2))

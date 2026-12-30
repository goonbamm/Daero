import fs from 'node:fs'
import { build } from '../compact/compiler.mjs'
const file = process.argv[2]
if (!/^raw-[abc]\.json$/.test(file)) throw Error('filename')
const data = JSON.parse(fs.readFileSync(file))
const input = JSON.parse(fs.readFileSync(file.replace('raw', 'input')))
if (data.length !== input.length || data.some((r, i) => r.id !== input[i].id)) throw Error('IDs')
for (const { id, src } of data)
  try {
    if (!build(src).machine.view.length) throw Error('empty')
  } catch (e) {
    console.log(id, e.message)
    process.exitCode = 1
  }

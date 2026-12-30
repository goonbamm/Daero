import { forward } from './network.mjs'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const { tokens, logits } = JSON.parse(readFileSync(process.argv[2]))
let error = 0,
  checks = 0
tokens.forEach((row, r) => {
  const out = forward(row.filter(Boolean))
  out.forEach((mat, h) =>
    mat.forEach((vec, i) =>
      vec.forEach((n, j) => {
        checks++
        error = Math.max(error, Math.abs(n - logits[h][r][i][j]))
      })
    )
  )
})
console.log({ checks, error })
assert(error < 0.0003)

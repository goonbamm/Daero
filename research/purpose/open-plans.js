// Publish every output before inspecting the open-ended text. No scorer,
// retrieval corpus, speaker or expected operator is accessible to plan().
import { readFileSync, writeFileSync } from 'node:fs'
import { plan } from '../../public/index.js'
import { lines, sha } from './audit.js'
import assert from 'node:assert/strict'

const input = readFileSync(process.argv[2], 'utf8')
assert.equal(sha(input), '8c1d3c91da6c2a6e6594929677d87f8f0cfde196c9bb7327b8cdd1c01f181796')
const requests = lines(input)
assert.equal(requests.length, 12)
const results = requests.map(({ id, request }) => ({ id, result: plan(request) }))
const data = JSON.stringify(results, null, 2) + '\n'
writeFileSync(process.argv[3], data, { flag: 'wx' })
console.log('Open-ended output SHA-256', sha(data))

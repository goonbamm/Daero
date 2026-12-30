// Provide only review.jsonl to the independent reviewer.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { archive, jsonl, loadRun, read, save, sha } from './common.mjs'
import { reviewPacket } from './review.mjs'

const [dir, source] = process.argv.slice(2)
assert(source && process.argv.length === 4, 'Usage: node prepare.mjs OUT CRITERIA.jsonl')
const run = loadRun(dir)
const raw = read(source)
const packet = reviewPacket(run, raw)
archive(join(dir, 'criteria.jsonl'), raw)
save(join(dir, 'review.jsonl'), jsonl(packet))
console.log('masked offers', packet.length, 'review sha256', sha(jsonl(packet)))

import { writeFileSync } from 'node:fs'
import { encode, decode } from './binary.mjs'
import { parse, graph, program } from './ir.mjs'
import items from '../compact/items.json' with { type: 'json' }
import stats from '../compact/stats.json' with { type: 'json' }
import assert from 'node:assert/strict'
const graphs = []
const corpus = items.map(({ id, src, passed }) => {
  const tree = parse(src),
    dag = graph(tree)
  graphs.push({ id, ...dag })
  const prefix = encode(tree),
    edges = encode(dag, true)
  for (const bytes of [prefix, edges]) {
    const t = decode(bytes)
    assert.deepEqual(t, tree)
    // Emitted parentheses must preserve associativity, precedence and lexical scope.
    const round = parse(program(t))
    assert.deepEqual(round, tree)
  }
  const depths = []
  for (const n of dag.nodes) depths.push(1 + Math.max(0, ...n.inputs.map((i) => depths[i])))
  return {
    id,
    passed,
    qwen: stats[id - 1].tokens,
    nodes: dag.nodes.length,
    edges: dag.nodes.reduce((s, n) => s + n.inputs.length, 0),
    depth: Math.max(...depths),
    src,
    bytes: {
      dsl: Buffer.from(src).toString('base64'),
      prefix: Buffer.from(prefix).toString('base64'),
      dag: Buffer.from(edges).toString('base64'),
    },
  }
})
writeFileSync('corpus.json', JSON.stringify(corpus) + '\n')
writeFileSync('graphs.json', JSON.stringify(graphs) + '\n')

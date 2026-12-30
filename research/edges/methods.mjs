import { createGraph } from '../graph/planner.mjs'
import { createEdges } from './planner.mjs'
export function methods() {
  return { graph: createGraph(), near: createEdges({ near: true }), edges: createEdges() }
}

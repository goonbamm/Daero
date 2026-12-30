import { createEdges } from '../edges/planner.mjs'
import { createNodes } from './planner.mjs'
export function methods() {
  return { edges: createEdges(), nodes: createNodes() }
}

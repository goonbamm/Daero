import { createContrast } from '../contrast/planner.mjs'
import { createGraph } from './planner.mjs'
export function methods() {
  return { contrast: createContrast(), graph: createGraph() }
}

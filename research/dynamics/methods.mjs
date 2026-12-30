import { createNodes } from '../nodes/planner.mjs'
import { createDynamics } from './planner.mjs'
export function methods() {
  return { nodes: createNodes(), dynamics: createDynamics() }
}

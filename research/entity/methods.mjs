import { createDynamics } from '../dynamics/planner.mjs'
import { makePlanner, lexical } from './planner.mjs'
import { createEntity } from './runtime.mjs'
export function methods() {
  return { dynamics: createDynamics(), char: makePlanner(lexical), entity: createEntity() }
}

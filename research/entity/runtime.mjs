import { classifier } from './intent.mjs'
import { makePlanner } from './planner.mjs'
export function createEntity() {
  return makePlanner(classifier('encoder'))
}

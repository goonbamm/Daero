import plain from './plain.json' with { type: 'json' }
import { createProbe } from '../probe/planner.mjs'
import { createContrast } from './planner.mjs'
export function methods() {
  return {
    probe: createProbe(),
    plain: createContrast({ model: plain, verify: false }),
    paired: createContrast({ verify: false }),
    checked: createContrast({ model: plain }),
    contrast: createContrast(),
  }
}

import weights from './weights.json' with { type: 'json' }
import { createDesign } from './planner.mjs'
export const createSelected = () => createDesign(weights)
export const createControl = () => createDesign()

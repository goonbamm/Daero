import type { createPlanner, GoalDesign } from './index.js'
/** Generate an editable arithmetic app for a supported Korean question.
 * The score is the best tree's relative weight, not calibrated accuracy. */
export function designQuantities(text: string): GoalDesign | null
/** Use with createSession, or call .planner(text) directly. */
export function createQuantityPlanner(markdown?: string): ReturnType<typeof createPlanner>

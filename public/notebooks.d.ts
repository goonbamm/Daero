import type { createPlanner, GoalDesign } from './index.js'
export interface RecordCondition {
  readonly column: string
  readonly cmp: '=' | '<' | '>' | '<=' | '>='
  /** Copied literal or normalized numeric threshold. */
  readonly value: string
}
export interface RecordDesign extends GoalDesign {
  readonly isolated: true
  /** Initial interpretation of this request. Does not include entered rows. */
  readonly query: {
    readonly op: 'count' | 'list' | 'sum' | 'mean' | 'min' | 'max'
    readonly target: string | null
    readonly where: readonly RecordCondition[]
  }
}
export function designRecords(text: string): RecordDesign | null
export function createRecordPlanner(markdown?: string): ReturnType<typeof createPlanner>

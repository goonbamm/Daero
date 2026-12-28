import type { createPlanner, GoalDesign } from './index.js'
export interface RecordCondition {
  readonly column: string
  readonly cmp: '=' | '<' | '>' | '<=' | '>='
  /** Copied literal or normalized numeric threshold. */
  readonly value: string
}
export interface RecordOptions {
  /** Expand implicit Korean properties and comparison phrases. Defaults to false. */
  readonly infer?: boolean
}
export interface RecordDesign extends GoalDesign {
  /** Readable assumptions at design time, independent of subsequent edits. */
  readonly interpretation?: readonly string[]
  readonly isolated: true
  /** Initial interpretation of this request. Does not include entered rows. */
  readonly query: {
    readonly op: 'count' | 'list' | 'sum' | 'mean' | 'min' | 'max'
    readonly target: string | null
    readonly where: readonly RecordCondition[]
  }
}
export function designRecords(text: string, options?: RecordOptions): RecordDesign | null
export function createRecordPlanner(
  markdown?: string,
  options?: RecordOptions
): ReturnType<typeof createPlanner>

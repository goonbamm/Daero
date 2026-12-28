export type Timer = { readonly type: 'timer'; readonly seconds: number; readonly rest: number }
export type Checklist = { readonly type: 'checklist'; readonly items: readonly string[] }
export type Notes = { readonly type: 'notes' }
export type Split = {
  readonly type: 'split'
  readonly amount: number | { readonly sum: string }
  readonly people: number
}
export type Counter = { readonly type: 'counter'; readonly goal: number }
export type Field =
  | { readonly kind: 'text' | 'date'; readonly label: string; readonly unit?: never }
  | { readonly kind: 'number'; readonly label: string; readonly unit?: string }
export type Tracker = {
  readonly type: 'tracker'
  readonly title: string
  readonly fields: readonly Field[]
}
export type Calculator = {
  readonly type: 'calculator'
  readonly title: string
  readonly formula: string
}
export type Program = { readonly type: 'program'; readonly source: string }
export type Value = number | string | boolean | readonly Value[]
export type Part = Readonly<{
  id: number
  kind:
    | 'num'
    | 'text'
    | 'choice'
    | 'slider'
    | 'check'
    | 'button'
    | 'show'
    | 'meter'
    | 'alert'
    | 'grid'
    | 'list'
    | 'table'
    | 'chart'
    | 'draw'
    | 'section'
  label?: string
  /** Optional stricter text input with local calendar or 24-hour clock semantics. */
  format?: 'date' | 'time'
  /** A multiline text control. The regular text length limit still applies. */
  multiline?: boolean
  interactive?: boolean
  enabled?: boolean
  value?: Value
  cols?: number
  headers?: readonly string[]
  options?: readonly string[]
  lo?: number
  hi?: number
  step?: number
}>
export interface Machine {
  readonly title: string
  readonly view: readonly Part[]
  readonly canUndo: boolean
  read(name: string): Value
  set(name: string, value: number | string | boolean): boolean
  press(control: number | string, indexOrX?: number, y?: number): boolean
  undo(): boolean
  reset(): boolean
  fork(source: string, options?: { sameTurn?: boolean }): Machine
}
export type ExampleQuestion = Readonly<{
  action: string
  names: readonly string[]
  values: readonly number[]
}>
export type Synthesis = Readonly<{
  source: string | null
  complete: boolean
  unparsed: readonly string[]
  inferred?: string
  needsExamples?: string
  question?: ExampleQuestion
}>
export function inferRule(
  names: readonly string[],
  samples: readonly (readonly number[])[]
): string | null
export function anticipate(input: string): string[]
/** Simultaneous updates inferred from five to seventeen complete observations. */
export function inferEvolution(
  names: readonly string[],
  frames: readonly (readonly number[])[],
  extra?: readonly (readonly [readonly number[], readonly number[]])[]
): string[] | null
export function answerExample(
  request: string,
  question: ExampleQuestion,
  answer: string
): string | null
export function synthesize(input: string, previousSource?: string): Synthesis | null
/** A bounded column and operator language. Invalid combinations return null. */
export function compileOutline(text: string, title?: string): string | null
export function isProgram(source: unknown): source is string
export function createMachine(source: string): Machine
export type Spec = Program | Timer | Checklist | Notes | Split | Counter | Tracker | Calculator
export type App = readonly Spec[]
export type Policy = 'guarded' | 'eager' | 'confirmed' | 'final'
export type Phase = 'committed' | 'preview' | 'waiting' | 'cancelled' | 'unrecognized'
export interface Snapshot {
  readonly id: number
  readonly phase: Phase
  readonly visible: App
  readonly committed: App
  readonly changed: boolean
  readonly design: GoalDesign | null
}
export interface Turn {
  readonly id: number
  readonly active: boolean
  /** Send the entire replacement transcript. Stale callbacks return null. */
  preview(text: string): Snapshot | null
  commit(text: string): Snapshot | null
  /** Supply a complete, validated prefix from a separate planner. */
  stage(specs: App): Snapshot | null
  finish(specs: App): Snapshot | null
  cancel(): Snapshot | null
}
export interface SessionOptions {
  initial?: App
  policy?: Policy
  planner?: (text: string, previous: App) => App | null
  interimPlanner?: (text: string, previous: App) => App | null
  guard?: (text: string, next: App, previous: App) => boolean
  onChange?: (event: Snapshot) => void
}
export interface Session {
  readonly state: Snapshot
  readonly active: Turn | null
  begin(options?: { policy?: Policy }): Turn
  replace(specs: App): Snapshot
  cancel(): Snapshot | null
}
export interface Formula {
  readonly fields: readonly {
    readonly label: string
    readonly value: number
    readonly unit: string
  }[]
  evaluate(values: readonly number[]): number | null
}
export function createSession(options?: SessionOptions): Session
export function valid(input: unknown): input is App
export function plan(input: string, previous?: App, recipes?: ReadonlyMap<string, App>): App | null
export function ready(
  input: string,
  next: App,
  previous?: App,
  recipes?: ReadonlyMap<string, App>
): boolean
export function createPlanner(markdown?: string): {
  readonly aliases: readonly string[]
  readonly planner: (text: string, previous?: App) => App | null
  readonly interimPlanner: (text: string, previous?: App) => App | null
  readonly guard: (text: string, next: App, previous?: App) => boolean
}
export function parseFormula(source: string): Formula | null
export interface GoalDesign {
  /** Start with the requested defaults on each independent turn. */
  readonly isolated?: boolean
  readonly outline?: string
  readonly caption?: string
  readonly source: string
  readonly score: number
  readonly features: readonly string[]
  readonly examples: readonly string[]
}
export function designGoal(request: string): GoalDesign | null
export function decodeLine(line: string): Spec
export function encodeLine(spec: Spec): string
export function compileRecipes(markdown: string): Map<string, App>

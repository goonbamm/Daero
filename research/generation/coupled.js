import { synthesize, answerExample, createMachine } from '../../public/index.js'

// Use independently changed start values so two equally plausible rules
// cannot both pass. The paired replies start from a correctly typed trace.
const setup = '오르기 버튼을 누르면 씨앗과 줄기가 1 1 다음 2 2 다음 3 3 다음 4 4 다음 5 5'
const values = { 씨앗: 1, 줄기: 7 }
export const scenarios = [
  { id: 'demo1', setup, button: '오르기', before: values, after: { 씨앗: 2, 줄기: 8 } },
  { id: 'demo2', setup, button: '오르기', before: values, after: { 씨앗: 8, 줄기: 2 } },
  { id: 'demo3', button: '도약', before: { 가로: 7, 세로: 19 }, after: { 가로: 19, 세로: 26 } },
]
export function coupledAction(text, goal) {
  if (!goal) {
    const q = synthesize(text)?.question
    if (!q) return 'rejected'
    return q.names.join() === '씨앗,줄기' && q.values.join() === '1,0' && q.action === '오르기'
      ? 'match'
      : 'different'
  }
  const full = goal.setup ? answerExample(goal.setup, synthesize(goal.setup).question, text) : text
  const result = synthesize(full)
  if (!result?.complete) return 'rejected'
  try {
    const m = createMachine(result.source)
    for (const [k, v] of Object.entries(goal.before)) m.set(k, v)
    m.press(goal.button)
    return Object.entries(goal.after).every(([k, v]) => m.read(k) === v) ? 'match' : 'different'
  } catch {
    return 'different'
  }
}

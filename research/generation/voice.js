import { createMachine, plan, createSession } from '../../public/index.js'

export function action(text, goal) {
  return checkPlan(plan(text), goal)
}
function checkPlan(app, goal) {
  if (!app) return 'rejected'
  if (app.length !== 1 || app[0]?.type !== 'program') return 'different'
  try {
    const m = createMachine(app[0].source)
    const same = (s, t) => s.toLowerCase() === t.toLowerCase()
    const check = (fields) =>
      Object.entries(fields).every(([k, v]) =>
        m.view.some((row) => row.kind === 'num' && same(row.label, k) && row.value === v)
      )
    const ctl = m.view.find((v) => v.kind === 'button' && same(v.label, goal.button))
    return ctl && check(goal.before) && m.press(ctl.id) && check(goal.after) ? 'match' : 'different'
  } catch {
    return 'different'
  }
}

// Replay a fixed real-time transcript with today's compiler. This estimates
// when a value could be entered. The independent final press is stronger.
export function replayProgram(row, goal) {
  const turn = createSession({ initial: plan('지출 기록 만들어 줘') }).begin()
  let complete = null,
    firstInput = null,
    wrongAction = false
  for (const [index, [ms, text]] of row.events.entries()) {
    const last = index === row.events.length - 1
    const app = (last ? turn.commit(text) : turn.preview(text)).visible
    const result = checkPlan(app, goal)
    if (result === 'match') complete ??= ms
    else complete = null
    const program = app.find((s) => s.type === 'program')
    const view = program ? createMachine(program.source).view : []
    const correctInput = view.some(
      (v) =>
        v.kind === 'num' &&
        Object.entries(goal.before).some(
          ([name, n]) => name.toLowerCase() === v.label.toLowerCase() && v.value === n
        )
    )
    if (correctInput) firstInput ??= ms
    else firstInput = null
    if (!last && result !== 'match' && view.some((v) => v.kind === 'button' && v.enabled !== false))
      wrongAction = true
  }
  return { id: row.id, firstInput, complete, wrongAction }
}
export function voiceResults(goals, stream, decoded) {
  const rows = []
  const score = (method, goal, text, id) => {
    const status = action(text, goal)
    rows.push({ method, id, lang: goal.lang, status })
    return status
  }
  for (const goal of goals) score('clean', goal, goal.text, goal.id)
  for (const r of stream) {
    const goal = goals.find((g) => g.id === r.case)
    const first = r.events.at(-1)[1]
    const status = score('Vosk', goal, first, r.id)
    for (const d of decoded.filter((d) => d.id === r.id)) {
      score(d.model, goal, d.text, r.id)
      // Counterfactual replay only. A complete WAV can contain more speech
      // than a streaming decoder that stopped at the first endpoint.
      if (d.model === 'faster-whisper-small')
        score('Vosk then small (replay)', goal, status === 'rejected' ? d.text : first, r.id)
    }
  }
  return rows
}
export function counts(rows) {
  const stats = {}
  for (const method of new Set(rows.map((t) => t.method))) {
    const subset = rows.filter((t) => t.method === method)
    const match = subset.filter((t) => t.status === 'match')
    stats[method] = {
      n: subset.length,
      match: match.length,
      ko: match.filter((t) => t.lang === 'ko').length,
      en: match.filter((t) => t.lang === 'en').length,
      different: subset.filter((t) => t.status === 'different').length,
      rejected: subset.filter((t) => t.status === 'rejected').length,
    }
  }
  return stats
}

// Reconstruct the planner's view from timestamped replacement hypotheses.
// The synthetic trial switches to a neutral ledger before the microphone.
// Model calls are opaque until their measured terminal event. All speech
// replay timing is observational, with no synthetic judge input in the UI.
import { createSession, plan } from '../../public/index.js'
export function timeline(row) {
  const turn = createSession({ initial: plan('지출 기록 만들어 줘') }).begin()
  const frames = row.events.map(([time, text], i) => {
    const step = i === row.events.length - 1 ? turn.commit(text) : turn.preview(text)
    const visible = step.phase === 'preview' || step.phase === 'committed'
    return {
      time,
      text,
      specs: visible ? step.visible : [],
      ...(step.design ? { design: step.design } : {}),
    }
  })
  if (row.capture)
    frames.push({
      time: row.done,
      text: row.capture.text,
      specs: row.capture.source ? [{ type: 'program', source: row.capture.source }] : [],
    })
  return frames
}

// Keep the first run reproducible when future vocabulary and rankings change.
// Reference the previous frame for repeats. The production app never reads it.
export function snapshots(logs) {
  const states = [],
    index = new Map()
  const rows = logs.map((row) =>
    timeline(row).map(({ specs, design }) => {
      if (!specs.length) return -1
      const item = { specs, examples: design?.examples }
      const key = JSON.stringify(item)
      if (!index.has(key)) {
        index.set(key, states.length)
        states.push(item)
      }
      return index.get(key)
    })
  )
  return { states, rows }
}

export function replayFrames(row, index, { states, rows }) {
  return rows[index].map((key, i) => {
    const item = states[key]
    const [time, text] = row.events[i] ?? [row.done, row.capture.text]
    return {
      time,
      text,
      specs: item?.specs ?? [],
      ...(item?.examples
        ? { design: { source: item.specs[0].source, examples: item.examples } }
        : {}),
    }
  })
}

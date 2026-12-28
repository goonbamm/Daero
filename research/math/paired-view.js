// Build compact records for two observation-only timelines. Every program
// comes from recognized text after ear-audit has checked the original DOM.
import { readFileSync } from 'node:fs'
import { generate } from './infer.js'
import { unpack } from './codec.js'
import { transcript } from './speech.js'
import { compare } from './ear-audit.js'

export function compact({ fresh, replay }) {
  const weights = unpack(readFileSync(new URL('weights.bin', import.meta.url)))
  function trace({ frames, end, used, words, ready, reason, edits, first }) {
    const sequence = []
    for (const { at, text, controls, answer } of frames) {
      if (sequence.at(-1)?.[1] === text) continue
      const app = generate(weights, !/[0-9]/.test(text) ? transcript(text) : text)
      sequence.push([
        Math.round(10 * (at - end)) / 10,
        text,
        controls,
        answer,
        app?.options[0]?.program ?? null,
      ])
    }
    return {
      sequence,
      used,
      words,
      ready,
      reason,
      edits,
      first,
      end,
      until: Math.round(((frames.at(-1)?.at ?? end) - end) * 10) / 10,
    }
  }
  const groups = {}
  for (const [key, group] of Object.entries({ fresh, replay })) {
    groups[key] = group.map(({ row, speaker, ordinary, numeric }) => ({
      id: row.id,
      speaker,
      ordinary: trace(ordinary),
      numeric: trace(numeric),
    }))
  }
  return groups
}

export const observations = () => compact(compare())

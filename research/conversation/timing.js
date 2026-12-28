// Time only an app whose final controls worked in this browser. A
// transient hit that was replaced by an invalid draft does not count.
import { inspect } from './screen.js'

export const cuts = [0, 250, 2000, Infinity]
export function timeline(log, expected) {
  const origin = Math.min(log.duration, log.ended)
  const frames = log.frames.map(({ at, screen }) => ({
    at: Math.round(10 * (at - origin)) / 10,
    valid: !inspect(expected, screen).reason,
  }))
  let stable = null
  if (!log.error && !log.actions.reason && log.actions.passed > 0) {
    for (let i = frames.length - 1; i >= 0 && frames[i].valid; i--) stable = frames[i].at
  }
  const transient = cuts.map((cut) => !!frames.filter((f) => f.at <= cut).at(-1)?.valid)
  const usable = cuts.map((cut) => stable !== null && stable <= cut)
  return { stable, usable, transient, regressed: frames.some((f) => f.valid) && stable === null }
}

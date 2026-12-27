// The live meter uses the same 16 kHz signed PCM blocks as the speech
// adapter. It keeps only a timestamp, never a copy of a block. A loud
// background sound can move this reference point later than speech.
export function lastSignal(buffer, received) {
  const samples = new DataView(buffer)
  for (let i = buffer.byteLength - 2; i >= 0; i -= 2) {
    if (Math.abs(samples.getInt16(i, true)) > 327)
      return received - (buffer.byteLength - i - 2) / 32
  }
  return null
}

const painted = (fn) => requestAnimationFrame(() => requestAnimationFrame(fn))
const controls =
  '.program :is(.pg-input input,.pg-input select,.pg-actions button,.pg-grid button,.pg-list button):enabled'

// An exploratory device-side metric. This cannot certify intent or the
// user's actions. A change of executable source restarts the stable clock.
// Only the latest candidate is compared, ignoring a changing app title.
export function speechClock(root, onResult, now = () => performance.now(), schedule = painted) {
  let last,
    confirmed,
    first,
    stable,
    body,
    version = 0
  const finish = () => {
    if (last == null || confirmed == null || stable == null) return
    onResult(
      Object.freeze({
        first: Math.round(first - last),
        stable: Math.round(stable - last),
        confirmed: Math.round(confirmed - last),
      })
    )
  }
  return {
    block(buffer) {
      if (confirmed == null) last = lastSignal(buffer, now()) ?? last
    },
    confirm() {
      confirmed ??= now()
    },
    show(specs, committed = false) {
      const next =
        specs?.length === 1 && specs[0].type === 'program'
          ? specs[0].source.replace(/^[^\n]*\n/, '')
          : null
      if (next !== body) {
        stable = null
        version++
        body = next
      }
      if (!next) return
      const active = version
      schedule(() => {
        if (active !== version) return
        if (stable == null && root.querySelector(controls)) {
          stable = now()
          first ??= stable
        }
        if (committed) finish()
      })
    },
  }
}

// A single microphone turn, 16 kHz mono PCM16, no stored audio.
// Compare each 20 ms frame with the recent quiet level. A brief transient
// cannot arm the detector. Once armed, even one loud frame breaks a pause.
export class Endpoint {
  constructor(quietMs = 1600) {
    if (!Number.isInteger(quietMs) || quietMs < 160 || quietMs > 2000 || quietMs % 20)
      throw RangeError('Expected a multiple of 20 ms')
    this.pause = quietMs / 20
    this.levels = new Int8Array(120)
    this.histogram = new Uint8Array(97)
    this.index = 0
    this.window = 0
    this.armed = false
    this.quiet = 0
    this.ended = false
  }

  #frame(level) {
    const slot = this.index % this.levels.length
    if (this.index >= this.levels.length) this.histogram[this.levels[slot]]--
    this.index++
    this.levels[slot] = level
    this.histogram[level]++
    let rank = Math.ceil(Math.min(this.index, this.levels.length) / 10)
    let low = 0
    while (this.histogram[low] < rank) rank -= this.histogram[low++]
    // Arming needs stronger evidence than continuing a sentence. The
    // rolling tenth percentile can increase during sustained speech.
    const active =
      level >=
      (this.armed ? Math.max(36, Math.min(56, low + 5)) : Math.max(42, Math.min(72, low + 9)))
    this.window = ((this.window << 1) | Number(active)) & 0xffff
    if (!this.armed && active) {
      let n = 0
      for (let bits = this.window; bits; bits &= bits - 1) n++
      if (n >= 8) this.armed = true
    }
    if (this.armed) this.quiet = active ? 0 : this.quiet + 1
  }

  accept(packet) {
    if (this.ended) return true
    if (!(packet instanceof ArrayBuffer) || packet.byteLength !== 2560)
      throw RangeError('Expected an 80 ms PCM16 block')
    const pcm = new DataView(packet)
    for (let start = 0; start < 2560; start += 640) {
      let sum = 0,
        squares = 0
      for (let i = start; i < start + 640; i += 8) {
        const x =
          (pcm.getInt16(i, true) +
            pcm.getInt16(i + 2, true) +
            pcm.getInt16(i + 4, true) +
            pcm.getInt16(i + 6, true)) /
          4
        sum += x
        squares += x * x
      }
      // Quantized dBFS + 96, after removing each frame's DC component.
      const power = squares / 80 - (sum / 80) ** 2
      const db = power > 0 ? 10 * Math.log10(power / 32768 ** 2) : -96
      this.#frame(Math.max(0, Math.min(96, Math.round(96 + db))))
    }
    // A resumed voice later in this same packet cancels the pending stop.
    this.ended = this.quiet >= this.pause
    return this.ended
  }
}

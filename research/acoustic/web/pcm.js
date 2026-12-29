// One 80 ms block of 16 kHz, mono, signed little-endian PCM per message.
class Capture extends AudioWorkletProcessor {
  constructor() {
    super()
    this.block = new DataView(new ArrayBuffer(2560))
    this.offset = 0
    this.port.onmessage = ({ data }) => {
      if (data !== 'flush' || this.closed) return
      this.closed = true
      // The unused bytes of a new ArrayBuffer are already silent.
      if (this.offset) this.transfer()
      this.port.postMessage('flushed')
    }
  }

  transfer() {
    this.port.postMessage(this.block.buffer, [this.block.buffer])
    this.block = new DataView(new ArrayBuffer(2560))
    this.offset = 0
  }

  process(inputs) {
    if (this.closed) return false
    const channel = inputs[0]?.[0]
    if (!channel) return true
    for (const sample of channel) {
      const value = Math.max(-32768, Math.min(32767, Math.round(sample * 32768)))
      this.block.setInt16(this.offset, value, true)
      this.offset += 2
      if (this.offset === this.block.byteLength) this.transfer()
    }
    return true
  }
}
registerProcessor('daero-pcm', Capture)

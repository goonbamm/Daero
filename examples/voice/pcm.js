// 16 kHz mono signed little-endian PCM, one 80 ms block per message.
class Capture extends AudioWorkletProcessor {
  constructor() {
    super()
    this.block = new DataView(new ArrayBuffer(2560))
    this.offset = 0
  }

  process(inputs) {
    const channel = inputs[0]?.[0]
    if (!channel) return true
    for (const sample of channel) {
      this.block.setInt16(
        this.offset,
        Math.max(-32768, Math.min(32767, Math.round(sample * 32768))),
        true
      )
      this.offset += 2
      if (this.offset === this.block.byteLength) {
        this.port.postMessage(this.block.buffer, [this.block.buffer])
        this.block = new DataView(new ArrayBuffer(2560))
        this.offset = 0
      }
    }
    return true
  }
}
registerProcessor('genlet-pcm', Capture)

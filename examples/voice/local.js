// Only the optional Python loopback server loads this adapter. It implements
// the small subset of SpeechRecognition used by the playground.
window.GenletLocalSpeech = class {
  async start() {
    try {
      if (location.hostname !== '127.0.0.1') throw new Error('Local voice requires loopback')
      const context = (this.context = new AudioContext({ sampleRate: 16000 }))
      if (context.sampleRate !== 16000) throw new Error('A 16 kHz context is required')
      await context.resume()
      if (this.closed) return
      await context.audioWorklet.addModule('./pcm.js')
      if (this.closed) return
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } })
      if (this.closed) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      this.stream = stream
      const source = context.createMediaStreamSource(stream)
      const processor = (this.processor = new AudioWorkletNode(context, 'genlet-pcm'))
      const socket = (this.socket = new WebSocket('ws://' + location.host + '/speech'))
      this.timeout = setTimeout(() => this.fail(), 31_000)
      socket.onclose = () => this.fail()
      socket.onerror = () => this.fail()
      socket.onmessage = (event) => {
        if (this.closed) return
        try {
          const packet = JSON.parse(event.data)
          if (packet.ready && !this.ready) {
            this.ready = true
            processor.port.onmessage = ({ data }) => {
              if (this.closed || this.finishing) return
              if (socket.readyState !== WebSocket.OPEN || socket.bufferedAmount > 65536)
                return this.fail()
              socket.send(data)
            }
            source.connect(processor)
            processor.connect(context.destination) // The processor writes silence.
            this.onstart?.()
            return
          }
          const { text, final } = packet
          if (typeof text !== 'string' || text.length > 2000 || typeof final !== 'boolean')
            return this.fail()
          if (!text && final) return this.fail('no-speech')
          this.onresult?.({ results: [Object.assign([{ transcript: text }], { isFinal: final })] })
          if (final && !this.closed) {
            this.abort()
            this.onend?.()
          }
        } catch {
          this.fail()
        }
      }
    } catch (error) {
      this.fail(error.name === 'NotAllowedError' ? 'not-allowed' : 'audio-capture')
    }
  }
  fail(error = 'network') {
    if (this.closed) return
    this.abort()
    this.onerror?.({ error })
  }
  release() {
    this.stream?.getTracks().forEach((track) => track.stop())
    this.processor?.disconnect()
    this.processor?.port.close()
    if (this.context && this.context.state !== 'closed') void this.context.close().catch(() => {})
    this.stream = this.context = this.processor = null
  }
  stop() {
    if (this.closed || this.finishing) return
    if (!this.ready || this.socket.readyState !== WebSocket.OPEN) {
      this.abort()
      this.onend?.()
      return
    }
    this.finishing = true
    this.release()
    this.socket.send('finish')
  }
  abort() {
    if (this.closed) return
    this.closed = true
    clearTimeout(this.timeout)
    this.release()
    this.socket?.close()
  }
}

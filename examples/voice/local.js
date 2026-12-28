// Used by the Python loopback server or the optional same-origin bridge.
// Hosted recognition requires the user's explicit choice in the speech menu.
window.GenletLocalSpeech = class {
  async start() {
    try {
      if (
        this.hosted
          ? location.protocol !== 'https:' &&
            !['localhost', '127.0.0.1'].includes(location.hostname)
          : location.hostname !== '127.0.0.1'
      )
        throw new Error('Voice requires loopback or HTTPS')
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
      const socket = (this.socket = new WebSocket(
        (location.protocol === 'https:' ? 'wss://' : 'ws://') +
          location.host +
          (this.continuous ? '/speech?continuous=1' : '/speech')
      ))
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
              this.onblock?.(data)
              socket.send(data)
            }
            source.connect(processor)
            processor.connect(context.destination) // The processor writes silence.
            this.onstart?.()
            return
          }
          if (typeof packet.tail === 'string') {
            const draft = packet.tail
            if (!this.finishing && draft.length <= 160 && this.tail?.(draft, this.latest ?? '')) {
              this.early = { draft, until: performance.now() + 720, tail: true }
              this.onresult?.({
                results: [Object.assign([{ transcript: draft }], { isFinal: false })],
              })
            }
            return
          }
          if (typeof packet.suggestion === 'string') {
            const draft = packet.suggestion
            if (
              !this.finishing &&
              draft.length <= 2000 &&
              (!this.early || this.liveReview === true) &&
              this.suggest?.(draft, this.latest ?? '')
            ) {
              this.early = { draft, until: performance.now() + 530 }
              this.onresult?.({
                results: [Object.assign([{ transcript: draft }], { isFinal: false })],
              })
            }
            return
          }
          const primary = packet.candidate ?? packet.text
          const reviewed =
            typeof primary === 'string' &&
            typeof packet.alternative === 'string' &&
            packet.alternative.length > 0 &&
            packet.alternative.length <= 2000 &&
            this.review?.(primary, packet.alternative, packet.wordChoice === true)
          if (typeof packet.candidate === 'string') {
            this.finishing = true
            this.release()
            const accept = reviewed || !!this.accept?.(packet.candidate)
            if (!accept) this.onrefine?.()
            clearTimeout(this.timeout)
            this.timeout = setTimeout(() => this.fail(), 40_000)
            socket.send(reviewed ? 'alternative' : accept ? 'accept' : 'refine')
            return
          }
          const text = reviewed ? packet.alternative : packet.text
          const { final } = packet
          if (typeof text !== 'string' || text.length > 2000 || typeof final !== 'boolean')
            return this.fail()
          this.latest = text
          if (this.early) {
            // Shorter hypotheses often trail a second recognizer by a
            // word. Never regress to their strict prefix, or suppress
            // corrections, changed amounts or the actual final transcript.
            const key = (s) => s.toLowerCase().replace(/[\s.,!?。]/g, '')
            const { draft, until } = this.early
            if (
              !final &&
              performance.now() < until &&
              key(text) &&
              (key(draft).startsWith(key(text)) || (!this.early.tail && this.hold?.(draft, text)))
            )
              return
            this.early = null
          }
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

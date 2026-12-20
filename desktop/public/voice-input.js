// This worklet runs only during a user-initiated Windows dictation.
class DictationInput extends AudioWorkletProcessor {
  constructor() {
    super()
    this.samples = new Int16Array(1600)
    this.used = 0
    this.port.onmessage = () => {
      if (this.used) this.port.postMessage(this.samples.slice(0, this.used))
      this.used = 0
      this.port.postMessage(null)
    }
  }
  process(inputs) {
    const input = inputs[0]?.[0]
    if (input)
      for (const value of input) {
        this.samples[this.used++] = Math.max(-32768, Math.min(32767, Math.round(value * 32768)))
        if (this.used === this.samples.length) {
          this.port.postMessage(this.samples)
          this.used = 0
        }
      }
    return true
  }
}
registerProcessor('rd-dictate', DictationInput)

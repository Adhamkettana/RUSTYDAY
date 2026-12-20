import { speechHeader } from './voice'
import { invoke } from '@tauri-apps/api/core'

// One capture per click. No MediaRecorder file, transcript history or model in the webview.
export function recordOffline(
  language: string,
  profile: string,
  allowed: () => boolean,
  capturing: () => void,
  decoding: () => void,
  accept: (text: string) => void,
  fail: (code: string) => void,
) {
  let stream: MediaStream | undefined
  let audio: AudioContext | undefined
  let input: AudioWorkletNode | undefined
  let closed = false,
    busy = false,
    finishing = false,
    count = 0
  const packet = new Uint8Array(1 + 480000)
  packet[0] = speechHeader(language, profile)
  let timer = 0
  function release() {
    window.clearTimeout(timer)
    stream?.getTracks().forEach((t) => t.stop())
    input?.disconnect()
    if (audio && audio.state !== 'closed') void audio.close().catch(() => {})
    audio = undefined
  }
  function abort() {
    if (closed) return
    closed = true
    release()
    packet.fill(0)
    if (busy) void invoke('voice_cancel').catch(() => {})
  }
  function error(code: string) {
    if (closed) return
    abort()
    fail(code)
  }
  async function send() {
    if (closed || busy) return
    if (!allowed()) return error('inactive')
    if (count < 3200) return error('too_short')
    busy = true
    release()
    decoding()
    try {
      const text = await invoke<string>('voice_decode', packet.subarray(0, count + 1))
      if (!closed && allowed()) accept(text)
      else if (!closed) fail('inactive')
    } catch (e) {
      if (!closed) fail(typeof e === 'string' ? e : 'decoder')
    } finally {
      packet.fill(0)
      busy = false
      closed = true
    }
  }
  function finish() {
    if (closed || finishing || busy) return
    if (!input) return error('too_short')
    finishing = true
    stream?.getTracks().forEach((t) => t.stop())
    input.port.postMessage('finish')
    window.clearTimeout(timer)
    timer = window.setTimeout(send, 250)
  }
  async function start() {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true } })
    if (closed || !allowed()) {
      release()
      return error('inactive')
    }
    const ctx = new AudioContext({ sampleRate: 16000 })
    audio = ctx
    await ctx.audioWorklet.addModule('/voice-input.js')
    if (closed || !allowed()) return error('inactive')
    input = new AudioWorkletNode(ctx, 'rd-dictate')
    input.port.onmessage = ({ data }) => {
      if (closed || busy) return
      if (!data) {
        void send()
        return
      }
      const bytes = new Uint8Array(data.buffer, 0, Math.min(data.byteLength, 480000 - count))
      packet.set(bytes, 1 + count)
      count += bytes.length
      if (count === 480000) void send()
    }
    ctx.createMediaStreamSource(stream).connect(input)
    input.connect(ctx.destination)
    await ctx.resume()
    if (closed || !allowed()) return error('inactive')
    capturing()
    timer = window.setTimeout(finish, 15000)
  }
  void start().catch((e) => error(e?.name === 'NotAllowedError' ? 'permission' : 'audio'))
  return { abort, finish }
}

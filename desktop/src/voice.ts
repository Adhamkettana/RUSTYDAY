export type VoiceEngine = 'local' | 'cloud'
export type VoiceFailure = { code: string; message?: string }
export type VoiceStatus = {
  installed: boolean
  installing: boolean
  percent: number
  permission: string
  online: boolean
  localEnabled: boolean
  cloudEnabled: boolean
  capturing: boolean
  transcribing: boolean
}
export const emptyVoiceStatus: VoiceStatus = {
  installed: false,
  installing: false,
  percent: 0,
  permission: 'prompt',
  online: false,
  localEnabled: true,
  cloudEnabled: false,
  capturing: false,
  transcribing: false,
}
export function parseDetail(raw: unknown): any {
  if (typeof raw !== 'string') return raw && typeof raw === 'object' ? raw : {}
  try {
    const value = JSON.parse(raw)
    return value ?? {}
  } catch {
    return { message: raw, code: raw === 'permission' || raw === 'model' ? raw : undefined }
  }
}
const number = (value: unknown, fallback: number) => {
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}
export function parseStatus(raw: unknown): VoiceStatus {
  const j = parseDetail(raw)
  return {
    installed: !!j.installed,
    installing: !!j.installing,
    percent: Math.max(0, Math.min(100, Math.round(number(j.percent, 0)))),
    permission: typeof j.permission === 'string' ? j.permission : 'prompt',
    online: !!j.online,
    localEnabled: j.localEnabled !== false,
    cloudEnabled: !!j.cloudEnabled,
    capturing: !!j.capturing,
    transcribing: !!j.transcribing,
  }
}
export function parseFailure(raw: unknown): VoiceFailure {
  const j = parseDetail(raw)
  return {
    code: typeof j.code === 'string' && j.code ? j.code : 'speech',
    message: typeof j.message === 'string' ? j.message : undefined,
  }
}
export function availableEngines(localEnabled: boolean, cloudEnabled: boolean): VoiceEngine[] {
  const engines: VoiceEngine[] = []
  if (localEnabled) engines.push('local')
  if (cloudEnabled) engines.push('cloud')
  return engines
}
/** Default to the private model; remember a valid choice; honor each flag independently. */
export function pickEngine(
  stored: string | null | undefined,
  localEnabled: boolean,
  cloudEnabled: boolean,
): VoiceEngine | null {
  const engines = availableEngines(localEnabled, cloudEnabled)
  if (!engines.length) return null
  if ((stored === 'local' || stored === 'cloud') && engines.includes(stored)) return stored
  return engines[0]
}
export function voiceErrorMessage(code: string, ar: boolean): string {
  const en: Record<string, string> = {
    permission:
      'Microphone permission is needed for dictation. Allow it in the system prompt or Settings, then try again.',
    model:
      'The private speech model is not installed. Use “Install model” below; it downloads about 574 MB once.',
    install: 'The private model download did not finish. Check the connection and try again.',
    online: 'Android speech recognition is unavailable on this device. Use the private model instead.',
    disabled: 'That dictation choice is turned off in Features.',
    decoder: 'Could not transcribe. Check the local model and try a shorter recording.',
    timeout: 'Transcription took too long. Try a shorter recording.',
    audio: 'Could not start the microphone. Close other recording apps and try again.',
    empty: 'No speech was recognized. Try again and speak clearly.',
    too_short: 'That recording was too short. Speak for a moment before tapping Done.',
    inactive: 'Dictation stopped because the app is no longer ready for it.',
    speech: 'Android speech recognition stopped. Try again or use the private model.',
  }
  const eg: Record<string, string> = {
    permission: 'الإملاء محتاج إذن الميكروفون. اسمح بيه من الرسالة أو الإعدادات وجرّب تاني.',
    model: 'موديل الكلام الخاص مش متثبت. اضغط «ثبّت الموديل» تحت؛ بينزّل حوالي ٥٧٤ ميجا مرة واحدة.',
    install: 'تنزيل الموديل الخاص ما كمّلش. راجع الاتصال وجرّب تاني.',
    online: 'التعرّف على الكلام من أندرويد مش متاح على الجهاز ده. استخدم الموديل الخاص.',
    disabled: 'اختيار الإملاء ده مقفول في المميزات.',
    decoder: 'ماقدرتش أحوّل الصوت لنص. جرّب تسجيل أقصر أو نزّل الموديل تاني.',
    audio: 'ما قدرتش أشغّل الميكروفون. اقفل أي تطبيق تسجيل تاني وجرّب تاني.',
    empty: 'ما سمعتش كلام واضح. جرّب تاني واتكلم بوضوح.',
    too_short: 'التسجيل قصير جدًا. اتكلم شوية قبل ما تضغط تمام.',
    inactive: 'الإملاء وقف لأن التطبيق مش جاهز ليه دلوقتي.',
    speech: 'التعرّف على الكلام من أندرويد وقف. جرّب تاني أو استخدم الموديل الخاص.',
  }
  const table = ar ? eg : en
  return table[code] || (ar ? 'الإملاء وقف. جرّب تاني.' : 'Dictation stopped. Try again.')
}
export function voiceErrorForEngine(
  engine: VoiceEngine,
  status: VoiceStatus,
  localEnabled: boolean,
  cloudEnabled: boolean,
  ar: boolean,
): string {
  if (engine === 'local') {
    if (!engineAllowed(engine, localEnabled, cloudEnabled)) return voiceErrorMessage('disabled', ar)
    if (!status.installed) return voiceErrorMessage('model', ar)
  } else {
    if (!engineAllowed(engine, localEnabled, cloudEnabled)) return voiceErrorMessage('disabled', ar)
    if (!status.online) return voiceErrorMessage('online', ar)
  }
  return ''
}
export function onlineExplanation(ar: boolean): string {
  return ar
    ? 'هيتم استخدام خدمة الكلام على أندرويد. الصوت ممكن يتعالج على الإنترنت عند مزوّد الخدمة. تكمّل؟'
    : 'Android speech recognition will be used. Your speech service may process the audio online. Continue?'
}
export function onlineConsent(engine: VoiceEngine, ar: boolean): string {
  return engine === 'cloud' ? onlineExplanation(ar) : ''
}
export function engineAllowed(engine: VoiceEngine, localEnabled: boolean, cloudEnabled: boolean): boolean {
  return engine === 'local' ? localEnabled : cloudEnabled
}
export function canDictate(
  privateMode: boolean,
  quietMode: boolean,
  moduleOn: boolean,
  pushOn: boolean,
): boolean {
  return !privateMode && !quietMode && moduleOn && pushOn
}
export function onlineNote(ar: boolean): string {
  return ar
    ? 'خدمة الكلام على أندرويد. الصوت ممكن يتبعت للإنترنت للمعالجة. مش هيشتغل تلقائيًا.'
    : 'Android system speech. Audio may be processed online. Never selected automatically.'
}
export function privateNote(ar: boolean): string {
  return ar
    ? 'Whisper للمصري. صوتك بيفضل على جهازك.'
    : 'Whisper for Egyptian Arabic. Your audio stays on the phone.'
}
export function appendDraft(existing: string, incoming: string, limit = 3200): string {
  const text = incoming.trim()
  if (!text) return existing.slice(0, limit)
  return (existing + ' ' + text).trim().slice(0, limit)
}
export function subscribeVoice(
  target: EventTarget,
  handlers: {
    onText: (text: string) => void
    onError: (failure: VoiceFailure) => void
    onCancel: () => void
    onStatus: (status: VoiceStatus) => void
    onProgress: (percent: number) => void
  },
): () => void {
  const text = (event: Event) => {
    const value = String((event as CustomEvent).detail ?? '')
    if (value.trim()) handlers.onText(value)
  }
  const error = (event: Event) => handlers.onError(parseFailure((event as CustomEvent).detail))
  const cancel = () => handlers.onCancel()
  const status = (event: Event) => handlers.onStatus(parseStatus((event as CustomEvent).detail))
  const progress = (event: Event) => {
    const detail = parseDetail((event as CustomEvent).detail)
    const value = Math.round(number(typeof detail === 'object' ? detail.percent : detail, NaN))
    if (Number.isFinite(value)) handlers.onProgress(Math.max(0, Math.min(100, value)))
  }
  const events: [string, (event: Event) => void][] = [
    ['rdvoice', text],
    ['rdvoiceerror', error],
    ['rdvoicecancel', cancel],
    ['rdvoicestatus', status],
    ['rdvoiceprogress', progress],
  ]
  for (const [name, fn] of events) target.addEventListener(name, fn)
  return () => {
    for (const [name, fn] of events) target.removeEventListener(name, fn)
  }
}

export function dictationProfile(language: string, preference: string) {
  return language.startsWith('en') || preference === 'fast' ? 'fast' : 'wide'
}
export function speechHeader(language: string, preference: string) {
  return language.startsWith('en') ? 1 : dictationProfile(language, preference) === 'wide' ? 2 : 0
}

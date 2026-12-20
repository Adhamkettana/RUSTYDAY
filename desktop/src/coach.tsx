import { dictationProfile } from './voice'
import { recordOffline } from './windowsVoice'
import { listen as listenTo } from '@tauri-apps/api/event'
import { available, mayDispatch } from './protocol'
import { contextFor, eligibleRoute } from './domain'
import React, { useEffect, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { Send, Mic, Volume2, Trash2, Pin, Square } from 'lucide-react'
import {
  active,
  erase,
  getFlags,
  native,
  phone,
  pref,
  save,
  windows,
  write,
  current,
  claim,
  connected,
  canSync,
} from './store'
import { make, parseCapture, type Item, minute, fmtDay } from './engine'
import { on } from './flags'
import { Dialog, fresh } from './editor'
import {
  appendDraft,
  availableEngines,
  canDictate,
  emptyVoiceStatus,
  onlineConsent,
  onlineNote,
  parseStatus,
  pickEngine,
  privateNote,
  subscribeVoice,
  voiceErrorMessage,
  voiceErrorForEngine,
  type VoiceEngine,
  type VoiceStatus,
} from './voice'
export function speak(text: string) {
  if (phone) {
    native('say', text)
    return
  }
  window.speechSynthesis?.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.lang = /[ء-ي]/.test(text) ? 'ar-EG' : 'en-US'
  u.rate = Number(pref('speed', '1'))
  window.speechSynthesis?.speak(u)
}
export function Assistant({
  items,
  brief,
  edit,
  notice,
}: {
  items: Item[]
  brief: string
  edit: (i: Item) => void
  notice: (t: string) => void
}) {
  const ar = pref('ui') === 'ar'
  const tr = (en: string, eg: string) => (ar ? eg : en)
  const listener = React.useRef<any>(undefined)
  const [listening, listen] = useState(false)
  const [text, set] = useState(''),
    [busy, working] = useState(false),
    [provider, choose] = useState(pref('cli', 'codex')),
    [candidate, propose] = useState<Item>(),
    [selected, select] = useState<Item>(),
    [installed, detect] = useState<string[]>([]),
    [ctx, include] = useState(false)
  const [decodeMode, setDecodeMode] = useState(pref('arabicDecode', 'wide'))
  const [voiceOpen, setVoiceOpen] = useState(false)
  const [voiceChoice, setVoiceChoice] = useState<VoiceEngine>('local')
  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus>(emptyVoiceStatus)
  const [voiceProgress, setVoiceProgress] = useState<number | null>(null)
  const [voiceError, setVoiceError] = useState('')
  const [transcribing, setTranscribing] = useState(false)
  const flags = getFlags(),
    enabled = (key: string) => on(key, flags)
  const ai = enabled('feature.routing') && pref('private') !== '1'
  const [dispatchStatus, setDispatchStatus] = useState('')
  const [parallel, collab] = useState(false)
  const eligible = installed.filter((p) => enabled('provider.' + p))
  const missed = (p: string) => Number(pref('errors:' + p, '0'))
  const score = (p: string) => Number(pref('latency:' + p, '15')) + missed(p) * 40
  const [routeVersion, refresh] = useState(0)
  const category = /deadline|schedule|plan|خطة|جدول/i.test(text)
    ? 'plan'
    : /review|exam|مراجعة|امتحان/i.test(text)
      ? 'review'
      : 'general'
  const target = enabled('feature.routing.task_routing') ? pref('route:' + category) : ''
  const order = enabled('feature.routing.priority')
    ? pref('order', 'codex,opencode,antigravity').split(',')
    : []
  const selectedProvider = target || (!enabled('feature.routing.manual') ? 'auto' : provider)
  const route = eligibleRoute(
    eligible,
    selectedProvider,
    order,
    score,
    enabled('feature.routing.performance_learning') && !target,
  )
  const useAll =
    parallel && enabled('feature.routing.collaboration') && enabled('module.assistant.collaboration')
  const choices = enabled('feature.routing.fallback') || useAll ? route : route.slice(0, 1)
  const memories = items
    .filter((x) => x.kind === 'memo')
    .sort((x, y) => Number(!!y.pin) - Number(!!x.pin) || y.rev - x.rev)
  const messages = items
    .filter((x) => x.kind === 'message')
    .sort((a, b) => a.at - b.at)
    .slice(-16)
  const pending = items.filter((x) => x.kind === 'request' && !x.done)
  useEffect(() => {
    if (windows) invoke<string[]>('installed').then(detect)
  }, [])
  const [downloading, setDownloading] = useState(false)
  const localSession = React.useRef<ReturnType<typeof recordOffline> | undefined>(undefined)
  useEffect(() => {
    if (!windows) return
    let live = true
    const unlisten = listenTo<number>('rdpack', (event) => {
      if (live) setVoiceProgress(event.payload)
    })
    return () => {
      live = false
      void unlisten.then((stop) => stop())
    }
  }, [])
  function refreshVoiceStatus() {
    if (windows) {
      void invoke<boolean>('voice_ready')
        .then((installed) => setVoiceStatus((old) => ({ ...old, installed })))
        .catch(() => setVoiceError(voiceErrorMessage('model', ar)))
      return undefined
    }
    if (!phone) return undefined
    const status = parseStatus(native('voiceStatus'))
    setVoiceStatus(status)
    setTranscribing(status.transcribing)
    setVoiceProgress(status.installing ? status.percent : null)
    return status
  }
  useEffect(() => {
    function reset() {
      listen(false)
      setTranscribing(false)
    }
    function canAccept() {
      const flags = getFlags()
      return canDictate(
        pref('private') === '1',
        on('feature.voice.quiet_mode', flags),
        on('module.assistant.voice', flags),
        on('feature.voice.push_to_talk', flags),
      )
    }
    const stopEvents = subscribeVoice(window, {
      onText(text) {
        reset()
        setVoiceStatus((old) => ({ ...old, capturing: false, transcribing: false }))
        if (!canAccept() || !phone) return
        set((old) => appendDraft(old, text))
        setVoiceError('')
      },
      onError(failure) {
        reset()
        const message = voiceErrorMessage(failure.code, ar)
        setVoiceError(message)
        setVoiceStatus((old) => ({ ...old, capturing: false, transcribing: false }))
        if (['permission', 'model', 'online', 'install', 'disabled'].includes(failure.code))
          setVoiceOpen(true)
        refreshVoiceStatus()
        notice(message)
      },
      onCancel() {
        reset()
        setVoiceStatus((old) => ({ ...old, capturing: false, transcribing: false }))
      },
      onStatus(status) {
        setVoiceStatus(status)
        setTranscribing(status.transcribing)
        if (status.capturing) listen(true)
        else if (!status.transcribing) listen(false)
        setVoiceProgress(status.installing ? status.percent : null)
      },
      onProgress(percent) {
        setVoiceProgress(percent)
        setVoiceStatus((old) => ({ ...old, installing: true, percent }))
        if (percent >= 100) refreshVoiceStatus()
      },
    })
    const stopped = () => {
      if (document.hidden) {
        reset()
        setVoiceStatus((old) => ({ ...old, capturing: false, transcribing: false }))
        if (phone) native('cancelVoice')
        localSession.current?.abort()
        localSession.current = undefined
        listener.current?.abort()
      }
    }
    document.addEventListener('visibilitychange', stopped)
    return () => {
      stopEvents()
      document.removeEventListener('visibilitychange', stopped)
    }
  }, [ar])
  const capture = (value: string) => {
    if (!value.trim()) return
    const item = parseCapture(value.trim())
    if (item) edit(item)
    else edit({ ...fresh('task'), title: value.trim() })
    set('')
  }
  function reviewedContext() {
    const counts = [...new Set(items.map((i) => i.origin).filter(Boolean))]
      .filter((n) => enabled('integration.' + n + '.ai_context'))
      .map((n) => n + ': ' + items.filter((i) => i.origin === n).length + ' selected records')
      .join(', ')
    return ctx && windows ? '\n' + brief + '\n' + contextFor(memories, flags, Date.now()) + '\n' + counts : ''
  }
  const running = React.useRef<{ valid: () => boolean; stopped: boolean } | null>(null)
  const liveContext = React.useRef(reviewedContext)
  liveContext.current = reviewedContext
  function stopRequest() {
    if (running.current) running.current.stopped = true
    if (windows) void invoke('cancel')
  }
  useEffect(() => {
    if (running.current && !running.current.valid()) stopRequest()
  })
  useEffect(
    () => () => {
      if (running.current) stopRequest()
    },
    [],
  )
  function prepare(value: string, job?: Item) {
    if (!value.trim() || busy) return
    const context = reviewedContext()
    const request = job
      ? { ...job, notes: context }
      : make('request', value.trim(), {
          mod: 'assistant',
          notes: context,
          provider,
          expires: Date.now() + 12 * 60 * minute,
        })
    if (job?.provider) choose(job.provider)
    select(job)
    propose(request)
  }
  async function send() {
    if (!candidate || !ai || busy || running.current) return
    if (selected && current()[selected.id]?.rev !== selected.rev) {
      notice('The request changed. Review it again.')
      propose(undefined)
      return
    }
    const r = candidate
    propose(undefined)
    set('')
    if (!windows) {
      write({ ...r, notes: '' })
      notice('Queued for review on the PC. Enable AI queue sync on both devices.')
      return
    }
    if (r.expires && r.expires < Date.now()) {
      notice('This request expired. Create a fresh request.')
      return
    }
    if (selected && (!current()[selected.id] || current()[selected.id].done || current()[selected.id].del)) {
      notice('Request was withdrawn.')
      return
    }
    if ((r.notes || '') !== reviewedContext()) {
      notice('Your allowed context changed. Review the request again.')
      set(r.title)
      return
    }
    const providers = choices
    if (!providers.length) {
      notice('Enable an installed provider in Settings → Features.')
      return
    }
    working(true)
    setDispatchStatus('')
    const activeRun = { valid: () => true as boolean, stopped: false }
    running.current = activeRun
    if (selected && !(await claim(selected))) {
      running.current = null
      working(false)
      notice('Could not reserve this request. Check sync, expiry and whether another PC took it.')
      return
    }
    const stillEligible = () =>
      !selected ||
      (canSync(selected) && connected() && available(selected, current()[selected.id], Date.now()))
    let success = false,
      reason = ''
    for (const [index, name] of providers.entries()) {
      activeRun.valid = () =>
        !activeRun.stopped &&
        Date.now() < (r.expires || 0) &&
        (success || stillEligible()) &&
        (r.notes || '') === liveContext.current() &&
        mayDispatch(name, getFlags(), pref('private') === '1', providers, index, useAll)
      if (!activeRun.valid()) {
        reason = 'Request stopped. Review permissions, context and expiry.'
        break
      }
      const prior = reason
      const langAr = pref('lang', 'ar') === 'ar'
      const cause = prior
        ? langAr
          ? /expired/i.test(prior)
            ? 'تسجيل الدخول انتهى'
            : 'الخدمة مش متاحة'
          : prior
        : ''
      const failed = prior ? providers[index - 1] + ' · ' + cause + ' · ' : ''
      setDispatchStatus(failed + (langAr ? 'بستنى رد من ' : 'Waiting for ') + name)
      const start = Date.now()
      try {
        const answer = await invoke<string>('consult', {
          provider: name,
          language: pref('lang', 'ar'),
          prompt: r.title + (r.notes || ''),
        })
        if (!activeRun.valid()) {
          reason = 'Request no longer authorized.'
          break
        }
        const result = make('message', answer, {
          mod: 'assistant',
          provider: name,
          minutes: (Date.now() - start) / 1000,
        })
        save('runs:' + name, String(Number(pref('runs:' + name, '0')) + 1))
        save('latency:' + name, String((Date.now() - start) / 1000))
        save('errors:' + name, '0')
        write(
          ...(!success ? [make('message', r.title, { mod: 'assistant', at: start, provider: 'You' })] : []),
          result,
          ...(selected && !success ? [{ ...r, done: true, notes: '' }] : []),
        )
        setDispatchStatus(failed + (langAr ? 'الرد من ' : 'Answered by ') + name)
        reason = ''
        success = true
        if (!useAll) break
      } catch (e) {
        reason = String(e)
        setDispatchStatus(
          name +
            ' · ' +
            (langAr
              ? /expired/i.test(reason)
                ? 'تسجيل الدخول انتهى. سجّل دخول تاني.'
                : 'الطلب وقف أو الخدمة مش متاحة.'
              : reason),
        )
        if (/cancel/i.test(reason)) break
        save('errors:' + name, String(missed(name) + 1))
      }
    }
    running.current = null
    working(false)
    if (!success) {
      set(r.title)
      notice(reason || 'Request stopped.')
    }
  }
  const speechAllowed =
    !enabled('feature.voice.quiet_mode') &&
    pref('private') !== '1' &&
    enabled('module.assistant.voice') &&
    enabled('feature.voice.push_to_talk')
  const localVoice = enabled('feature.voice.local_speech')
  const cloudVoice = enabled('feature.voice.cloud_speech')
  const effectiveChoice: VoiceEngine = pickEngine(voiceChoice, localVoice, cloudVoice) || voiceChoice
  function cancelVoice() {
    localSession.current?.abort()
    localSession.current = undefined
    if (phone) native('cancelVoice')
    listener.current?.abort()
    listener.current = undefined
    listen(false)
    setTranscribing(false)
    setVoiceStatus((old) => ({ ...old, capturing: false, transcribing: false }))
  }
  function stopVoice() {
    if (phone) native('stopVoice')
    listener.current?.abort()
    listener.current = undefined
    listen(false)
  }
  function finishVoice() {
    if (localSession.current) {
      localSession.current.finish()
      return
    }
    if (!phone) {
      stopVoice()
      return
    }
    native('stopVoice')
    listen(false)
    setTranscribing(true)
    setVoiceStatus((old) => ({ ...old, capturing: false, transcribing: true }))
  }
  useEffect(() => {
    if (!speechAllowed) {
      setVoiceOpen(false)
      setVoiceError('')
    }
  }, [speechAllowed])
  useEffect(
    () => () => {
      localSession.current?.abort()
      localSession.current = undefined
      listener.current?.abort()
      window.speechSynthesis?.cancel()
      if (phone) {
        native('cancelVoice')
        native('silence')
      }
    },
    [speechAllowed, cloudVoice, localVoice],
  )
  function openPicker() {
    if (!speechAllowed) return
    if (!localVoice && !cloudVoice) {
      notice(
        tr(
          'Enable local speech or cloud speech under Features → App features.',
          'شغّل الإملاء المحلي أو خدمة أندرويد من المميزات → مميزات التطبيق.',
        ),
      )
      return
    }
    setVoiceError('')
    const status = refreshVoiceStatus()
    const initial = windows ? 'local' : pickEngine(pref('dictation', 'local'), localVoice, cloudVoice)
    if (initial) setVoiceChoice(initial)
    if (status?.installed || (windows && !downloading)) setVoiceProgress(null)
    setVoiceOpen(true)
  }
  function cancelPicker() {
    setVoiceOpen(false)
    setVoiceError('')
  }
  function confirmPicker() {
    if (!speechAllowed) return
    const choice = pickEngine(voiceChoice, localVoice, cloudVoice)
    if (!choice) {
      setVoiceError(voiceErrorMessage('disabled', ar))
      return
    }
    const status = refreshVoiceStatus() || voiceStatus
    const blocked = voiceErrorForEngine(choice, status, localVoice, cloudVoice, ar)
    if (blocked) {
      setVoiceError(blocked)
      return
    }
    const consent = onlineConsent(choice, ar)
    if (consent && !confirm(consent)) return
    if (windows) {
      if (choice !== 'local') return
      setVoiceOpen(false)
      setVoiceError('')
      listen(true)
      const done = () => {
        localSession.current = undefined
        listen(false)
        setTranscribing(false)
        setVoiceStatus((old) => ({ ...old, capturing: false, transcribing: false }))
      }
      const allowed = () => {
        const flags = getFlags()
        return (
          !document.hidden &&
          pref('private') !== '1' &&
          on('feature.voice.local_speech', flags) &&
          on('module.assistant.voice', flags) &&
          on('feature.voice.push_to_talk', flags) &&
          !on('feature.voice.quiet_mode', flags)
        )
      }
      localSession.current = recordOffline(
        pref('speech', 'ar-EG'),
        decodeMode,
        allowed,
        () => setVoiceStatus((old) => ({ ...old, capturing: true })),
        () => {
          setTranscribing(true)
          setVoiceStatus((old) => ({ ...old, capturing: false, transcribing: true }))
        },
        (t) => {
          done()
          set((old) => appendDraft(old, t))
        },
        (code) => {
          done()
          setVoiceError(voiceErrorMessage(code, ar))
        },
      )
      return
    }
    save('dictation', choice)
    setVoiceError('')
    setVoiceOpen(false)
    setTranscribing(false)
    listen(true)
    const lang = pref('speech', 'ar-EG') || 'ar-EG'
    native('dictate', JSON.stringify({ engine: choice, lang, profile: dictationProfile(lang, decodeMode) }))
  }
  function installModel() {
    if (windows && !downloading) {
      setDownloading(true)
      setVoiceProgress(0)
      setVoiceError('')
      void invoke('voice_install')
        .catch(() => setVoiceError(voiceErrorMessage('install', ar)))
        .finally(() => {
          setDownloading(false)
          setVoiceProgress(null)
          refreshVoiceStatus()
        })
      return
    }
    if (!phone || voiceStatus.installing) return
    setVoiceError('')
    setVoiceProgress(0)
    setVoiceStatus((old) => ({ ...old, installing: true, percent: 0 }))
    native('installVoice')
  }
  function removeModel() {
    if (
      !confirm(
        tr(
          'Remove the offline model? You will need to download 574 MB to use it again.',
          'تمسح الموديل؟ هتحتاج تنزّل ٥٧٤ ميجا عشان تستخدمه تاني.',
        ),
      )
    )
      return
    if (windows) {
      void invoke('voice_remove')
        .then(refreshVoiceStatus)
        .catch(() => setVoiceError(voiceErrorMessage('model', ar)))
      return
    }
    if (!phone || voiceStatus.installing) return
    setVoiceError('')
    native('removeVoice')
  }
  function voice(wake = false) {
    if (!speechAllowed) return
    if (!localVoice && !cloudVoice) {
      notice('Enable local speech or cloud speech under Features → App features.')
      return
    }
    if (phone || (windows && localVoice && !wake)) {
      openPicker()
      return
    }
    const R = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    if (!R) {
      notice('No speech engine available here. You can use Windows + H.')
      return
    }
    const r = new R()
    if (localVoice && 'processLocally' in r) r.processLocally = true
    else if (!cloudVoice) {
      notice('On-device speech is unavailable here.')
      return
    } else if (!confirm('Allow the system speech service to process this dictation online?')) return
    r.lang = pref('speech', 'ar-EG')
    r.continuous = wake
    let ready = !wake
    r.onresult = (e: any) => {
      let transcript = e.results[e.resultIndex][0].transcript.trim()
      const match = transcript.match(/(?:rusty\s*day|راستي\s*داي)[،,\s]*/i)
      if (!ready && !match) return
      if (match) {
        ready = true
        transcript = transcript.slice((match.index || 0) + match[0].length)
      }
      if (transcript) {
        set((old) => (old + ' ' + transcript).trim().slice(0, 3200))
        r.stop()
      }
    }
    r.onerror = () => notice('Dictation stopped or unavailable. Type your change instead.')
    r.onend = () => {
      listener.current = undefined
      listen(false)
    }
    try {
      listener.current = r
      r.start()
      listen(true)
    } catch {
      stopVoice()
      notice('Could not start dictation.')
    }
  }
  return (
    <div className="stack assistant-view">
      <div className="card assistant-brief">
        <div className="between">
          <h2>{tr('Daily briefing', 'ملخّص يومك')}</h2>
          {enabled('feature.voice.interruptible_speech') && (
            <button
              onClick={() => {
                window.speechSynthesis?.cancel()
                if (windows) cancelVoice()
                if (phone) {
                  native('cancelVoice')
                  native('silence')
                }
              }}
            >
              {tr('Stop audio', 'وقف الصوت')}
            </button>
          )}
          {enabled('module.assistant.voice') &&
            enabled('feature.voice.spoken_briefing') &&
            !enabled('feature.voice.quiet_mode') && (
              <button onClick={() => speak(brief)}>
                <Volume2 size={18} />
                {tr('Listen', 'اسمع الملخّص')}
              </button>
            )}
        </div>
        <div dir="auto" className="brief">
          {brief}
        </div>
      </div>
      {enabled('module.assistant.chat') && (
        <div className="card stack assistant-compose">
          <div className="between">
            <h2>{phone ? tr('What changed?', 'إيه الجديد؟') : 'Assistant'}</h2>
            <small>{windows ? 'PC providers' : phone ? '' : 'PC request queue'}</small>
          </div>
          {windows && ai && (
            <details>
              <summary>Routing and usage</summary>
              {enabled('feature.routing.priority') && (
                <label>
                  Fallback priority
                  <select
                    value={order.join(',')}
                    onChange={(e) => {
                      save('order', e.target.value)
                      refresh(routeVersion + 1)
                    }}
                  >
                    {[
                      'codex,opencode,antigravity',
                      'codex,antigravity,opencode',
                      'antigravity,codex,opencode',
                      'antigravity,opencode,codex',
                      'opencode,antigravity,codex',
                      'opencode,codex,antigravity',
                    ].map((v) => (
                      <option key={v} value={v}>
                        {v.split(',').join(' → ')}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {enabled('feature.routing.task_routing') &&
                ['plan', 'review', 'general'].map((k) => (
                  <label key={k}>
                    {k}
                    <select
                      value={pref('route:' + k)}
                      onChange={(e) => {
                        save('route:' + k, e.target.value)
                        refresh(routeVersion + 1)
                      }}
                    >
                      <option value="">Use picker</option>
                      {eligible.map((n) => (
                        <option key={n}>{n}</option>
                      ))}
                    </select>
                  </label>
                ))}
              {enabled('feature.routing.usage_metrics') &&
                installed.map((n) => (
                  <p key={n}>
                    {n} · {pref('runs:' + n, '0')} successes · {pref('latency:' + n, '—')} s last ·{' '}
                    {missed(n)} recent errors
                  </p>
                ))}
              <small>Current order · {choices.join(' → ') || 'No enabled PC provider'}</small>
            </details>
          )}
          {dispatchStatus && (
            <small role="status" dir="auto">
              {dispatchStatus}
            </small>
          )}
          {messages.map((m) => (
            <div className="entry" key={m.id}>
              <div className="grow">
                <small>
                  {m.provider}
                  {m.minutes ? ' · ' + Math.round(m.minutes) + 's' : ''}
                </small>
                <p className="message" dir="auto">
                  {m.title}
                </p>
              </div>
              <button aria-label="Delete" onClick={() => erase(m)}>
                <Trash2 size={15} />
              </button>
            </div>
          ))}
          {pending.map((r) => (
            <div className="entry" key={r.id}>
              <div className="grow">
                <small>{r.expires! < Date.now() ? 'Expired' : 'Waiting for PC approval'}</small>
                <p>{r.title}</p>
              </div>
              {windows && (
                <button disabled={busy || !available(r, r, Date.now())} onClick={() => prepare(r.title, r)}>
                  Review
                </button>
              )}
              <button onClick={() => erase(r)}>Cancel</button>
            </div>
          ))}
          {enabled('feature.voice.mixed_language') && (
            <div className="wrap">
              {['ar-EG', 'en-US'].map((v) => (
                <button
                  className="chip"
                  key={v}
                  onClick={() => {
                    save('speech', v)
                    refresh(routeVersion + 1)
                  }}
                >
                  {pref('speech', 'ar-EG') === v ? '✓ ' : ''}
                  {v === 'ar-EG' ? 'مصري' : 'English'}
                </button>
              ))}
            </div>
          )}
          <textarea
            dir="auto"
            placeholder="Gym tomorrow 18:00–19:00  ·  مذاكرة ٤٥ دقيقة"
            value={text}
            maxLength={3200}
            onChange={(e) => set(e.target.value)}
          />
          <div className="wrap voice-actions">
            <button className="primary" disabled={!text.trim()} onClick={() => capture(text)}>
              {tr('Plan locally', 'رتّب يومي على الجهاز')}
            </button>
            {speechAllowed &&
              ((phone || localSession.current) && (voiceStatus.capturing || transcribing || listening) ? (
                <>
                  <button
                    className="outline"
                    disabled={transcribing && !voiceStatus.capturing}
                    onClick={finishVoice}
                  >
                    {tr('Done', 'تمام')}
                  </button>
                  <button className="outline" onClick={cancelVoice}>
                    {tr('Cancel', 'إلغاء')}
                  </button>
                  <small role="status">
                    {transcribing
                      ? tr('Finishing dictation…', 'جاري إنهاء الإملاء…')
                      : voiceStatus.capturing
                        ? tr('Recording… tap Done when finished', 'جاري التسجيل… اضغط تمام لما تخلص')
                        : tr('Starting microphone…', 'جاري تشغيل الميكروفون…')}
                  </small>
                </>
              ) : listening ? (
                <button className="outline" onClick={stopVoice}>
                  {tr('Stop listening', 'وقف التسجيل')}
                </button>
              ) : (
                <>
                  <button className="outline" onClick={() => voice()}>
                    <Mic size={16} />
                    {tr('Dictate', 'اتكلم')}
                  </button>
                  {!phone && enabled('feature.voice.wake_word') && (
                    <button className="chip" onClick={() => voice(true)}>
                      Listen for “Rustyday”
                    </button>
                  )}
                </>
              ))}
            {voiceError && !voiceOpen && (
              <small role="alert" dir="auto">
                {voiceError}
              </small>
            )}
            {ai && (
              <>
                <select
                  className="compact"
                  disabled={!enabled('feature.routing.manual')}
                  value={provider}
                  onChange={(e) => {
                    choose(e.target.value)
                    save('cli', e.target.value)
                  }}
                >
                  {windows && <option value="auto">Auto · latency and errors</option>}
                  {['codex', 'opencode', 'antigravity'].map((p) => (
                    <option key={p} value={p}>
                      {p}
                      {windows
                        ? installed.includes(p)
                          ? enabled('provider.' + p)
                            ? ' · on'
                            : ' · off'
                          : ' · unavailable'
                        : ''}
                    </option>
                  ))}
                </select>
                {busy ? (
                  <button onClick={stopRequest}>
                    <Square size={16} />
                    {tr('Stop', 'وقف')}
                  </button>
                ) : (
                  <button className="outline" disabled={!text.trim()} onClick={() => prepare(text)}>
                    <Send size={16} />
                    {windows ? tr('Ask AI', 'اسأل المساعد') : tr('Queue for PC', 'ابعته للكمبيوتر')}
                  </button>
                )}
              </>
            )}
          </div>
          {ai && windows && (
            <label className="checkrow">
              <input type="checkbox" checked={ctx} onChange={(e) => include(e.target.checked)} />
              Include briefing and permitted pinned memories
            </label>
          )}
          {ai &&
            windows &&
            enabled('feature.routing.collaboration') &&
            enabled('module.assistant.collaboration') &&
            eligible.length > 1 && (
              <label className="checkrow">
                <input type="checkbox" checked={parallel} onChange={(e) => collab(e.target.checked)} />
                Compare replies from all enabled providers, one at a time
              </label>
            )}
          <small>
            {phone
              ? tr(
                  'Add a time or duration. You can review the plan before saving.',
                  'اكتب المعاد أو المدة وراجع الخطة قبل الحفظ.',
                )
              : 'Local planning recognizes explicit time ranges and durations. Review the form before saving. CLI replies are advice only. No file access is requested.'}
          </small>
        </div>
      )}
      {enabled('module.assistant.memory') && enabled('feature.memory') && (
        <div className="card stack">
          <div className="between">
            <h2>{tr('Saved memories', 'الذكريات المحفوظة')}</h2>
            <button className="outline" onClick={() => edit(fresh('memo'))}>
              {tr('Add memory', 'ضيف ذكرى')}
            </button>
          </div>
          <small>
            Only pinned titles can join an AI prompt when you opt in. Notes stay outside the prompt.
          </small>
          {enabled('feature.memory.summarization') && (
            <div className="inset">
              {Array.from(new Set(memories.map((m) => m.phase || 'preferences'))).map((k) => (
                <p key={k}>
                  {k} · {memories.filter((m) => (m.phase || 'preferences') === k).length}
                </p>
              ))}
              <small>Eligible for review · {contextFor(memories, flags, Date.now()) || 'None'}</small>
            </div>
          )}
          {memories.map((m) => (
            <div className="entry" key={m.id}>
              <button className="grow text-left justify-start" onClick={() => edit(m)}>
                {m.title}
              </button>
              <small>
                {m.phase || 'preferences'} · {m.reason || 'User entry'} · {m.percent ?? 100}%
                {m.restricted ? ' · private' : ''}
                {m.expires && m.expires < Date.now() ? ' · review due' : ''}
              </small>
              <button
                disabled={!enabled('feature.memory.pinning') || m.restricted}
                aria-label="Pin"
                className={m.pin ? 'accent' : ''}
                onClick={() => write({ ...m, pin: !m.pin })}
              >
                <Pin size={16} />
              </button>
              <button onClick={() => erase(m)}>{tr('Forget', 'انسى')}</button>
            </div>
          ))}
        </div>
      )}
      {voiceOpen && (phone || windows) && (
        <Dialog title={tr('Dictation', 'الإملاء')} close={cancelPicker}>
          <div className="stack">
            <small>
              {tr(
                'Speak for up to 15 seconds. Review the text before saving.',
                'اتكلم لحد ١٥ ثانية وراجع النص قبل ما تحفظ.',
              )}
            </small>
            <div className="voice-options">
              {availableEngines(localVoice, phone && cloudVoice).map((engine) => (
                <label key={engine} className="checkrow voice-option">
                  <input
                    type="radio"
                    name="dictation-engine"
                    checked={effectiveChoice === engine}
                    onChange={() => {
                      setVoiceChoice(engine)
                      setVoiceError('')
                    }}
                  />
                  <span>
                    <strong>
                      {engine === 'local'
                        ? tr('Egyptian Arabic · Offline', 'مصري · من غير إنترنت')
                        : tr('Android online speech', 'كلام أندرويد على الإنترنت')}
                    </strong>
                    <br />
                    <small>
                      {engine === 'local'
                        ? windows
                          ? tr(
                              'Whisper runs on this PC. Audio stays here.',
                              'Whisper بيشتغل على الكمبيوتر. الصوت بيفضل هنا.',
                            )
                          : privateNote(ar)
                        : onlineNote(ar)}
                    </small>
                  </span>
                </label>
              ))}
            </div>
            {effectiveChoice === 'local' && (
              <div className="inset stack pack-state">
                {voiceStatus.installed && !pref('speech', 'ar-EG').startsWith('en') && (
                  <>
                    <label>
                      {tr('Egyptian Arabic recognition', 'التعرّف على الكلام المصري')}
                      <select
                        value={decodeMode}
                        onChange={(e) => {
                          setDecodeMode(e.target.value)
                          save('arabicDecode', e.target.value)
                        }}
                      >
                        <option value="wide">{tr('Accuracy first', 'دقة أعلى')}</option>
                        <option value="fast">{tr('Faster draft', 'مسودة أسرع')}</option>
                      </select>
                    </label>
                    <small>
                      {decodeMode === 'fast'
                        ? tr(
                            'Shorter processing time. Check words and times.',
                            'معالجة أسرع. راجع الكلمات والمواعيد.',
                          )
                        : tr(
                            'Uses a longer audio window for Egyptian speech. Short recordings can take a little longer.',
                            'بنستخدم فترة صوت أطول عشان نفهم الكلام المصري. التسجيلات القصيرة ممكن تاخد وقت أكتر شوية.',
                          )}
                    </small>
                  </>
                )}
                {voiceStatus.installed && pref('speech', 'ar-EG').startsWith('en') && (
                  <small>
                    {tr(
                      'English is selected in Settings → Voice input.',
                      'لغة الإملاء إنجليزي. غيّرها من الإعدادات لو عايز تتكلم مصري.',
                    )}
                  </small>
                )}
                <small>
                  {voiceStatus.installing || downloading
                    ? tr('Installing private model…', 'جاري تثبيت الموديل الخاص…')
                    : voiceStatus.installed
                      ? tr('Whisper is ready.', 'Whisper جاهز.')
                      : tr(
                          'Private model not installed yet. It downloads about 574 MB once.',
                          'الموديل الخاص لسه مش متثبت. بينزّل حوالي ٥٧٤ ميجا مرة واحدة.',
                        )}
                </small>
                {(voiceStatus.installing || voiceProgress !== null) && (
                  <>
                    <progress max={100} value={voiceProgress ?? voiceStatus.percent} />
                    <small role="status">{voiceProgress ?? voiceStatus.percent}%</small>
                  </>
                )}
                {!voiceStatus.installing && !downloading && !voiceStatus.installed && (
                  <button className="outline" onClick={installModel}>
                    {tr('Install model', 'ثبّت الموديل')}
                  </button>
                )}
                {voiceStatus.installed && !voiceStatus.installing && !downloading && (
                  <button className="remove-pack" onClick={removeModel}>
                    {tr('Remove model', 'امسح الموديل')}
                  </button>
                )}
              </div>
            )}
            {voiceError && (
              <small role="alert" dir="auto">
                {voiceError}
              </small>
            )}
            <div className="wrap">
              <button
                className="primary"
                disabled={
                  downloading ||
                  voiceStatus.installing ||
                  (effectiveChoice === 'local' && !voiceStatus.installed)
                }
                onClick={confirmPicker}
              >
                <Mic size={17} />
                {tr('Start recording', 'ابدأ التسجيل')}
              </button>
              <button className="outline" onClick={cancelPicker}>
                {tr('Cancel', 'إلغاء')}
              </button>
            </div>
          </div>
        </Dialog>
      )}
      {candidate && (
        <Dialog
          title={
            windows
              ? tr('Approve provider request', 'راجع الطلب قبل الإرسال')
              : tr('Queue for your PC', 'ابعته للكمبيوتر')
          }
          close={() => propose(undefined)}
        >
          <p className="message">
            {candidate.title}
            {candidate.notes}
          </p>
          <small>
            {windows
              ? choices.length
                ? 'May send this text to ' +
                  choices.join(useAll ? ' and ' : ' or ') +
                  '. Local CLI providers may use remote services and retain prompts.'
                : 'No available providers. Enable one under Settings → Features → PC providers.'
              : 'The request expires in 12 hours. Approve it again on Windows. Cloud delivery requires AI queue sync.'}
          </small>
          <button className="primary" disabled={windows && !choices.length} onClick={send}>
            {tr('Confirm', 'تأكيد')}
          </button>
        </Dialog>
      )}
    </div>
  )
}

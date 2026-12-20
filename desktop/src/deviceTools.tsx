import React, { useEffect, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { native, phone, windows, pref, getFlags, save } from './store'
import { on } from './flags'
import { Play, Pause, SkipBack, SkipForward } from 'lucide-react'

const allowed = (name: string) => pref('private') !== '1' && on('integration.' + name, getFlags())

export function SpotifyControls() {
  const [pending, setPending] = useState(false)
  const [message, note] = useState('')
  const ar = pref('ui') === 'ar'
  if (!windows || !allowed('windows') || !allowed('spotify')) return null
  async function control(action: string) {
    if (pending || !allowed('windows') || !allowed('spotify')) return
    setPending(true)
    note('')
    try {
      await invoke('spotify_control', { action })
      note(ar ? 'تم تنفيذ الأمر' : 'Spotify accepted the action.')
    } catch (e) {
      note(ar ? 'شغّل أغنية في تطبيق سبوتيفاي على الكمبيوتر الأول.' : String(e))
    } finally {
      setPending(false)
    }
  }
  return (
    <div className="inset stack">
      <strong>{ar ? 'سبوتيفاي على الكمبيوتر' : 'Spotify on this PC'}</strong>
      <div className="wrap">
        {(['previous', 'play', 'pause', 'next'] as const).map((action, i) => {
          const Icon = [SkipBack, Play, Pause, SkipForward][i]
          const title = ar ? ['السابق', 'تشغيل', 'إيقاف مؤقت', 'التالي'][i] : action
          return (
            <button
              key={action}
              className="outline"
              disabled={pending}
              title={title}
              aria-label={title}
              onClick={() => control(action)}
            >
              <Icon size={18} />
            </button>
          )
        })}
      </div>
      <small role="status">
        {message ||
          (ar ? 'مش بنقرأ أسماء الأغاني.' : 'Controls the desktop app without reading track titles.')}
      </small>
    </div>
  )
}

type Total = { type: 'steps' | 'sleep'; total: number; at: number }
function healthEnabled() {
  return phone && allowed('android') && allowed('samsung_health') && on('module.fitness', getFlags())
}
function isTotal(v: any): v is Total {
  return (
    !!v &&
    (v.type === 'steps' || v.type === 'sleep') &&
    Number.isSafeInteger(v.total) &&
    v.total >= 0 &&
    v.total <= (v.type === 'steps' ? 1000000 : 86400000) &&
    Number.isSafeInteger(v.at) &&
    v.at > 0 &&
    v.at <= Date.now() + 60000
  )
}

export function HealthTools() {
  const ar = pref('ui') === 'ar',
    tr = (en: string, eg: string) => (ar ? eg : en)
  const [result, set] = useState<Total>()
  const [status, note] = useState('')
  const [history, show] = useState<Total[]>([])
  const enabled = healthEnabled()
  const messages: Record<string, string> = {
    granted: tr(
      'Permission granted. Tap the metric again to preview it.',
      'الإذن اتفعّل. اضغط تاني عشان تشوف الإجمالي.',
    ),
    denied: tr('Permission denied. No data was read.', 'الإذن مرفوض. ما قريناش أي بيانات.'),
    unsupported: tr(
      'Health Connect on Android 14 or later is required.',
      'محتاج Health Connect على أندرويد ١٤ أو أحدث.',
    ),
    empty: tr(
      'No total available. Check Samsung Health sharing in Health Connect.',
      'مفيش بيانات متاحة. راجع مشاركة سامسونج هيلث.',
    ),
    disabled: tr(
      'Enable Android, Fitness and Samsung Health first.',
      'شغّل أندرويد واللياقة وسامسونج هيلث الأول.',
    ),
    waiting: tr('Waiting for Health Connect…', 'بنتأكد من Health Connect…'),
    saved: tr('Saved on this phone.', 'اتحفظ على التليفون.'),
  }
  useEffect(() => {
    if (!enabled) return
    const receive = (e: Event) => {
      if (!healthEnabled()) return
      const v = (e as CustomEvent).detail
      if (v?.status === 'preview' && isTotal(v)) {
        set({ type: v.type, total: v.total, at: v.at })
        note('')
      } else {
        set(undefined)
        note(v?.status || 'empty')
      }
    }
    const reset = () => {
      set(undefined)
      show([])
      note('')
      native('healthCancel')
    }
    const hide = () => {
      if (document.hidden) reset()
    }
    window.addEventListener('rdhealth', receive)
    document.addEventListener('visibilitychange', hide)
    return () => {
      window.removeEventListener('rdhealth', receive)
      document.removeEventListener('visibilitychange', hide)
      reset()
    }
  }, [enabled])
  if (!phone) return null
  if (!enabled) return <small>{messages.disabled}</small>
  function load() {
    const rows = JSON.parse(native('healthSaved') || '[]')
    return Array.isArray(rows) ? rows.filter(isTotal) : []
  }
  function preview(metric: string) {
    if (!healthEnabled()) return
    set(undefined)
    note('waiting')
    native('healthPreview', metric)
  }
  function saveTotal() {
    if (!result || !healthEnabled() || Math.abs(Date.now() - result.at) > 300000) {
      note('empty')
      set(undefined)
      return
    }
    if (native('healthSave', JSON.stringify(result)) !== 'ok') {
      note('error')
      return
    }
    set(undefined)
    show(load())
    note('saved')
  }
  function label(row: Total) {
    const amount = row.type === 'steps' ? row.total.toLocaleString() : Math.round(row.total / 60000)
    return row.type === 'steps'
      ? amount + tr(' steps today', ' خطوة النهارده')
      : amount + tr(' min of sleep in 24 h', ' دقيقة نوم في آخر ٢٤ ساعة')
  }
  return (
    <div className="inset stack">
      <strong>Samsung Health · Health Connect</strong>
      <small>
        {tr(
          'Preview only the total you choose. Saved totals stay on this phone, outside sync and AI.',
          'اعرض الإجمالي اللي تختاره بس. البيانات المحفوظة بتفضل على التليفون من غير مزامنة أو ذكاء اصطناعي.',
        )}
      </small>
      <div className="wrap">
        <button className="outline" onClick={() => preview('steps')}>
          {tr('Steps today', 'خطوات النهارده')}
        </button>
        <button className="outline" onClick={() => preview('sleep')}>
          {tr('Sleep · last 24 h', 'النوم آخر ٢٤ ساعة')}
        </button>
      </div>
      {status && (
        <small role="status">
          {messages[status] || tr('Unavailable. Check permissions and try again.', 'مش متاح. راجع الأذونات.')}
        </small>
      )}
      {result && (
        <>
          <strong>{label(result)}</strong>
          <div className="wrap">
            <button className="primary" onClick={saveTotal}>
              {tr('Save on phone', 'احفظ على التليفون')}
            </button>
            <button onClick={() => set(undefined)}>{tr('Discard', 'إلغاء')}</button>
          </div>
        </>
      )}
      <button
        className="outline"
        onClick={() => {
          if (healthEnabled()) show(load())
        }}
      >
        {tr('Show latest saved totals', 'اعرض آخر إجماليات محفوظة')}
      </button>
      {history.map((v) => (
        <small key={v.type}>
          {new Date(v.at).toLocaleString()} · {label(v)}
        </small>
      ))}
      {!!history.length && (
        <button
          onClick={() => {
            if (
              confirm(tr('Delete these local totals?', 'تمسح الإجماليات دي؟')) &&
              native('healthClear') === 'ok'
            )
              show([])
          }}
        >
          {tr('Delete saved totals', 'امسح الإجماليات')}
        </button>
      )}
    </div>
  )
}

export function DiscordQuiet() {
  const [enabled, toggle] = useState(pref('discordQuiet') === '1')
  if (!windows || !allowed('discord')) return null
  return (
    <label className="checkrow">
      <input
        type="checkbox"
        checked={enabled}
        onChange={(e) => {
          save('discordQuiet', e.target.checked ? '1' : '0')
          toggle(e.target.checked)
        }}
      />
      Pause focus reminders when Discord is in front. Requires Windows activity awareness and Discord time
      estimates. No messages are read.
    </label>
  )
}

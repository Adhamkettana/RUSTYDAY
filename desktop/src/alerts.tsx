import React, { useEffect } from 'react'
import { make, type Item, formatTime, localDate, minute, uid, hour } from './engine'
import { on } from './flags'
import {
  getFlags,
  pref,
  save,
  active,
  write,
  erase,
  notify,
  connected,
  claim,
  current,
  phone,
  native,
} from './store'
import { permitted } from './domain'
const e = (s: string) => on('feature.notifications.' + s, getFlags())
const device = () => {
  let id = pref('device')
  if (!id) {
    id = uid()
    save('device', id)
  }
  return id
}
function quiet(now: number) {
  if (!e('quiet_contexts')) return false
  const t = localDate(now, true).slice(-5),
    a = pref('quiet0', '23:00'),
    b = pref('quiet1', '07:00')
  return a < b ? t >= a && t < b : t >= a || t < b
}
export function Alerts({
  items,
  now,
  open,
  compact = false,
}: {
  items: Item[]
  now: number
  open: (i: Item) => void
  compact?: boolean
}) {
  const pending = items
    .filter(
      (i) => i.kind === 'notice' && !i.done && i.at <= now && items.some((t) => t.id === i.parent && !t.done),
    )
    .sort((a, b) => (b.priority || 0) - (a.priority || 0))
  const arabic = pref('languageAlerts') === 'ar'
  if (!pending.length || pref('private') === '1') return null
  return (
    <section className="card stack">
      <div className="between">
        <h3>
          {arabic ? 'التنبيهات' : 'Reminders'} · {pending.length}
        </h3>
        {e('bundles') && e('dismissal') && (
          <button
            className="accent"
            onClick={() => write(...pending.map((i) => ({ ...i, done: true, doneAt: Date.now() })))}
          >
            Dismiss all
          </button>
        )}
      </div>
      {pending.slice(0, compact ? 4 : 50).map((i) => (
        <div key={i.id} className="entry">
          <button className="itemName" onClick={() => open(items.find((t) => t.id === i.parent)!)}>
            {i.title}
            <small>
              {formatTime(i.at)}
              {i.step ? ' · Follow-up' : ''}
            </small>
          </button>
          {e('quick_actions') && (
            <button
              className="chip"
              onClick={() =>
                write({ ...i, at: Date.now() + 10 * minute, phase: 'snoozed', amount: (i.amount || 0) + 1 })
              }
            >
              +10m
            </button>
          )}
          {e('dismissal') && (
            <button
              aria-label={'Dismiss ' + i.title}
              onClick={() => write({ ...i, done: true, doneAt: Date.now() })}
            >
              ✓
            </button>
          )}
        </div>
      ))}
    </section>
  )
}
export function useAlerts(
  items: Item[],
  now: number,
  paused: boolean,
  next: Item | undefined,
  start: number | undefined,
) {
  const flags = getFlags()
  const enabled = on('feature.notifications', flags) && !paused
  const localAlarms =
    phone &&
    enabled &&
    pref('deadlineAlarms') === '1' &&
    on('feature.android', flags) &&
    pref('sync:Alerts') !== '1'
  useEffect(() => {
    if (!phone) return
    const dates = localAlarms
      ? items
          .filter((t) => !t.done && !t.del)
          .map((t) =>
            t.kind === 'event' && t.start && on('module.schedule', flags)
              ? t.start - (on('module.schedule.travel_buffers', flags) ? t.travel || 0 : 0) * minute
              : t.kind === 'task'
                ? t.due || 0
                : 0,
          )
          .filter((at) => at > now && at - now <= 7 * 24 * hour)
          .sort((a, b) => a - b)
          .slice(0, 64)
      : []
    native('deadlines', dates.join(','))
  }, [items, localAlarms, Math.floor(now / minute)])
  useEffect(() => {
    if (!enabled || !e('active_device') || !connected() || pref('sync:Presence') !== '1') return
    function signal() {
      if (document.visibilityState !== 'visible' || !document.hasFocus()) return
      write(
        make('signal', phone ? 'Phone' : 'Desktop', {
          id: 'signal:' + device(),
          mod: 'schedule',
          expires: Date.now() + 100000,
        }),
      )
    }
    signal()
    const t = window.setInterval(signal, 60000)
    window.addEventListener('focus', signal)
    return () => {
      clearInterval(t)
      window.removeEventListener('focus', signal)
    }
  }, [enabled, e('active_device'), connected(), pref('sync:Presence')])
  useEffect(() => {
    if (!enabled || quiet(now)) return
    const id = device()
    const latest = items.filter((i) => i.kind === 'signal' && i.expires! > now).sort((a, b) => b.at - a.at)[0]
    if (
      e('active_device') &&
      connected() &&
      pref('sync:Presence') === '1' &&
      latest &&
      latest.id !== 'signal:' + id
    )
      return
    const reminders = items.filter((i) => i.kind === 'notice')
    const updated: Item[] = []
    const ar = pref('languageAlerts') === 'ar'
    const add = (t: Item, time: number, lead: number, reason: string) => {
      const key = 'notice:' + t.id + ':' + reason + ':' + time + (e('deduplication') ? '' : ':' + id)
      if (activeMap.has(key) || time <= now || time - now > lead * minute) return
      updated.push(
        make('notice', t.title, {
          id: key,
          at: now,
          mod: t.mod,
          parent: t.id,
          origin: t.origin,
          feature: t.feature,
          priority: e('priorities') ? t.priority || 2 : 2,
          due: time,
          phase: 'sent',
        }),
      )
    }
    const activeMap = new Set(reminders.map((n) => n.id))
    const snoozes = reminders.slice(-20).filter((n) => n.amount).length
    const lead = !localAlarms && e('learning') && snoozes >= 3 ? 20 : 10
    for (const t of items) {
      if (t.done) continue
      if (t.kind === 'event' && t.start && on('module.schedule', flags))
        add(
          t,
          t.start - (on('module.schedule.travel_buffers', flags) ? t.travel || 0 : 0) * minute,
          lead,
          'event',
        )
      if (t.kind === 'task' && t.due) add(t, t.due, lead, 'task')
    }
    if (next && start && on('feature.planning.daily_briefing', flags) && start > now + minute)
      add(next, start, 5, 'focus')
    for (const n of reminders) {
      if (n.done || n.at > now || !items.some((i) => i.id === n.parent && !i.done)) continue
      if (n.phase === 'snoozed') updated.push({ ...n, phase: 'sent' })
      else if (e('escalation') && n.priority === 3 && !n.step && now - n.at >= 5 * minute && n.due! > now)
        updated.push({ ...n, step: 1 })
    }
    if (!updated.length) return
    write(...updated)
    const send = (msg: string) => {
      notify(ar ? 'قرب المعاد' : 'Coming up', msg)
      if (
        e('spoken_alerts') &&
        on('module.assistant.voice', flags) &&
        on('feature.voice', flags) &&
        !on('feature.voice.quiet_mode', flags)
      ) {
        if (phone) native('say', msg)
        else if (window.speechSynthesis) window.speechSynthesis.speak(new SpeechSynthesisUtterance(msg))
      }
    }
    const deliver = async () => {
      const lines: string[] = []
      const delivered = localAlarms ? String(native('recentAlerts') || '').split(',') : []

      for (const t of updated) {
        if (!t.amount && !t.step && delivered.includes(String(t.due))) continue
        if (e('deduplication') && !(await claim(t))) continue
        const live = current()[t.id],
          parent = current()[t.parent!]
        if (
          !parent ||
          !permitted(parent, getFlags()) ||
          !live ||
          live.done ||
          live.del ||
          live.phase !== 'sent' ||
          !parent ||
          parent.del ||
          parent.done ||
          t.due! <= Date.now()
        )
          continue
        lines.push(t.title + ' · ' + formatTime(t.due!))
      }
      if (
        !lines.length ||
        pref('private') === '1' ||
        quiet(Date.now()) ||
        !on('feature.notifications', getFlags())
      )
        return
      if (e('bundles')) send(lines.join(' / ').slice(0, 300))
      else lines.slice(0, 5).forEach(send)
    }
    void deliver()
  }, [items, enabled, Math.floor(now / minute)])
}

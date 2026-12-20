import { readyForToday, enabledGroup, connected } from './store'
import { approvedSource, Distraction, desktopSources } from './usage'
import { stopClock, conflictingDay, recoveryBudget } from './daybook'
import { Records, FocusChoice } from './windowed'
import { assessWake } from './boundary'
import { persist } from './store'
import { completeItems, unlocked } from './engine'
import { initialize, restoreSession } from './store'
import { Alerts, useAlerts } from './alerts'
import React, { useEffect, useMemo, useState, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import {
  CalendarDays,
  ChartNoAxesCombined,
  Check,
  ChevronRight,
  Clock3,
  Command,
  CornerUpLeft,
  Focus,
  LayoutGrid,
  ListChecks,
  LockKeyhole,
  Menu,
  Moon,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Settings2,
  ShieldOff,
  Sun,
  Target,
  X,
  BookOpenCheck,
  MessageCircle,
  CheckCircle2,
  ArrowUpRight,
  Timer,
  ChevronDown,
  ChevronUp,
  Trash2,
  NotebookPen,
} from 'lucide-react'
import {
  active,
  current,
  erase,
  flip,
  getFlags,
  native,
  notify,
  phone,
  pref,
  save,
  useConnection,
  useData,
  windows,
  write,
} from './store'
import {
  type Item,
  type Block,
  cap,
  earned,
  estimate,
  fmtDay,
  forecast,
  formatTime,
  hour,
  localDate,
  make,
  midnight,
  minute,
  parseCapture,
  plan,
  plusDay,
  pretty,
  uid,
} from './engine'
import { metrics, modules, nameOf, on } from './flags'
import { Dialog, Editor, fresh } from './editor'
import { Widgets, Native, Capture } from './surfaces'
import { permitted, breakLength } from './domain'
const Settings = React.lazy(() => import('./settings').then((m) => ({ default: m.Settings })))
const Assistant = React.lazy(() => import('./coach').then((m) => ({ default: m.Assistant })))
const Workbench = React.lazy(() => import('./areas').then((m) => ({ default: m.Workbench })))
const Recall = React.lazy(() => import('./areas').then((m) => ({ default: m.Recall })))
const Roadmap = React.lazy(() => import('./areas').then((m) => ({ default: m.Roadmap })))
const Plans = React.lazy(() => import('./areas').then((m) => ({ default: m.Plans })))
import './style.css'
import { routine, rhythm, weekly } from './adapt'
const DayReport = React.lazy(() => import('./dayreport'))
const nav = [
  ['Today', LayoutGrid, ''],
  ['Checklist', ListChecks, 'module.tasks'],
  ['Schedule', CalendarDays, 'module.schedule'],
  ['Goals', Target, 'module.goals'],
  ['Revision', BookOpenCheck, 'feature.revision'],
  ['Areas', NotebookPen, ''],
  ['Insights', ChartNoAxesCombined, ''],
  ['Assistant', MessageCircle, 'module.assistant'],
  ['Settings', Settings2, ''],
] as const
function remaining(t: Item, at = Date.now()) {
  return Math.max(0, t.end ? Math.ceil((t.end - at) / 1000) : t.remaining || 0)
}
function ClockFace({ timer, focus }: { timer?: Item; focus: number }) {
  const [at, update] = useState(Date.now)
  useEffect(() => {
    if (!timer?.end) return
    let id = 0
    const reset = () => {
      clearInterval(id)
      update(Date.now())
      if (!document.hidden && timer.end! > Date.now())
        id = window.setInterval(() => {
          update(Date.now())
          if (Date.now() >= timer.end!) clearInterval(id)
        }, 1000)
    }
    reset()
    document.addEventListener('visibilitychange', reset)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', reset)
    }
  }, [timer?.end])
  const n = timer ? remaining(timer, at) : focus * 60
  return (
    <div className="counter">
      {String(Math.floor(n / 60)).padStart(2, '0')}:{String(n % 60).padStart(2, '0')}
    </div>
  )
}
function App() {
  const data = useData(),
    connection = useConnection()
  const [signalStatus, signal] = useState('')
  const [version, redraw] = useState(0),
    bump = () => redraw((x) => x + 1)
  const [locked, setLocked] = useState(windows && pref('hello') === '1'),
    [verifying, verify] = useState(false)
  const [now, tick] = useState(Date.now),
    [page, show] = useState('Today'),
    [editing, edit] = useState<Item>(),
    [dialog, popup] = useState(''),
    [area, pick] = useState(''),
    [search, setSearch] = useState(''),
    [menu, expand] = useState(false),
    [toast, msg] = useState(''),
    [undo, setUndo] = useState<{ before: Item[]; after: Item[] }>(),
    [chosen, choose] = useState(''),
    [quiet, full] = useState(false),
    [intro, welcome] = useState(!pref('started'))
  const flags = useMemo(getFlags, [data]),
    enabled = (k: string) => on(k, flags)
  const activeModules = useMemo(() => modules.filter((m) => enabled(m.key)), [flags])
  const items = useMemo(
    () =>
      active().filter(
        (i) =>
          !['flag', 'pref'].includes(i.kind) &&
          permitted(i, flags) &&
          (i.kind !== 'memo' || !i.phase || enabled('feature.memory.' + i.phase)) &&
          (i.kind !== 'task' || enabled('module.tasks')) &&
          (i.kind !== 'goal' || enabled('module.goals')) &&
          (i.kind !== 'memo' || (enabled('module.assistant.memory') && enabled('feature.memory'))) &&
          (i.kind !== 'review' || enabled('feature.revision')) &&
          (i.kind !== 'timer' || enabled('feature.focus.pomodoro')),
      ),
    [data],
  )
  const episode = useRef<{ id: string; tracker: Distraction } | null>(null)
  const mem = useRef({ toast: 0, lastReminder: '', lastWake: 0 })
  function notice(s: string) {
    msg(s)
    clearTimeout(mem.current.toast)
    mem.current.toast = window.setTimeout(() => msg(''), 5000)
  }
  const ar = pref('ui') === 'ar'
  const labels: Record<string, string> = {
    Today: 'النهارده',
    Checklist: 'قائمة المهام',
    Schedule: 'الجدول',
    Goals: 'الأهداف',
    Revision: 'المراجعة',
    Areas: 'المجالات',
    Insights: 'التقارير',
    Assistant: 'المساعد',
    Settings: 'الإعدادات',
    Focus: 'التركيز',
    Add: 'إضافة',
    'Make your first plan': 'خطّط ليومك',
    'Good morning': 'صباح الخير',
    'Your afternoon': 'مساء الخير',
    'Your evening': 'مساء الخير',
    'Start focus': 'ابدأ التركيز',
    Pause: 'إيقاف مؤقت',
    Resume: 'متابعة',
    Review: 'مراجعة',
    Finish: 'إنهاء',
    Task: 'مهمة',
    Event: 'موعد',
    Goal: 'هدف',
    'I’m awake': 'صحيت',
    'Review day': 'راجع يومك',
  }
  const ui = (s: string) => (ar ? labels[s] || s : s)
  const theme = pref('theme', 'dark')
  const returnRequested = useRef(false)
  function go(v: string) {
    show(v)
    expand(false)
    popup('')
    full(false)
    window.scrollTo(0, 0)
  }
  function toggle() {
    save('theme', theme === 'dark' ? 'light' : 'dark')
    bump()
  }
  const opt = (s: string, n: number) => Number(data['pref:' + s]?.value ?? n)
  const baseline = cap(opt('focus', 50), 1, 180),
    rest = cap(opt('rest', 10), 1, 60),
    budget = cap(opt('budget', 360), 15, 1200)
  const r = useMemo(() => routine(items, opt('prep', 60)), [items]),
    trial = useMemo(() => rhythm(items, baseline), [items, baseline])
  const [breakMins, setBreak] = useState(rest)
  const focus = enabled('feature.focus.experiments') ? trial.minutes : baseline
  const [cause, explain] = useState('Not specified')
  useEffect(() => {
    if (!locked) void restoreSession()
  }, [locked])
  const privateMode = pref('private') === '1'
  const timer = items.find((i) => i.kind === 'timer' && i.id === 'timer')
  const elapsed = timer ? remaining(timer, now) : focus * 60
  const day = items.filter((i) => i.kind === 'day').sort((a, b) => b.start! - a.start!)[0]
  const dayStart = day && !day.end ? day.start! : midnight(now)
  const ready =
    day && !day.end && enabled('module.sleep.morning_routine') ? dayStart + (day.minutes ?? 60) * minute : 0
  const schedule = useMemo(
    () => plan(items, flags, Math.floor(now / minute) * minute, budget, focus, rest, dayStart, ready),
    [items, Math.floor(now / minute), budget, focus, rest, dayStart, ready],
  )
  const tasks = useMemo(
    () =>
      items.filter(
        (t) => t.kind === 'task' && (!t.start || t.start <= now) && (!t.done || t.doneAt! >= dayStart),
      ),
    [items, dayStart, Math.floor(now / minute)],
  )
  const tabs = nav.filter((n) => !n[2] || enabled(n[2]))
  const screen = tabs.some((n) => n[0] === page) ? page : 'Today'
  const goals = useMemo(() => items.filter((t) => t.kind === 'goal').sort((a, b) => a.due! - b.due!), [items])
  const later = useMemo(() => {
    if (screen !== 'Checklist') return []
    const live = new Set(tasks)
    return items.filter((t) => t.kind === 'task' && !live.has(t))
  }, [items, tasks, screen])
  const logs = useMemo(() => items.filter((i) => i.kind === 'log').sort((a, b) => b.at - a.at), [items])
  const sessions = useMemo(() => items.filter((i) => i.kind === 'session'), [items])
  const complete = tasks.filter((t) => t.done).length
  const next = schedule.blocks.find((b) => b.type === 'work' && b.item?.kind !== 'timer')?.item
  const target = (timer ? data[timer.parent || ''] : items.find((i) => i.id === chosen)) || next
  const summaries = useMemo(
    () => new Map<string, ReturnType<typeof forecast>>(),
    [items, Math.floor(now / minute), dayStart],
  )
  const goalSummary = (g: Item) => {
    if (!summaries.has(g.id))
      summaries.set(
        g.id,
        forecast(
          g.mod === 'courses' && !enabled('module.courses.minimums')
            ? { ...g, min: 0, minimumMode: 'units' }
            : g,
          items,
          now,
          enabled('feature.planning.estimates'),
          dayStart,
        ),
      )
    return summaries.get(g.id)!
  }
  const outstanding = tasks.length - complete
  const counts =
    outstanding === 0
      ? 'مفيش مهام مفتوحة'
      : outstanding === 1
        ? 'فاضلك مهمة واحدة'
        : outstanding === 2
          ? 'فاضلك مهمتين'
          : 'فاضلك ' + outstanding + ' مهام'
  const makeBrief = (title?: string) =>
    pref('lang', 'ar') === 'ar'
      ? counts +
        (schedule.used ? '، وخلصت ' + schedule.used + ' دقيقة تركيز النهارده. ' : '. ') +
        (next ? 'الخطوة الجاية هي ' + (title || '…') + '. ' : '') +
        (schedule.demand > schedule.spent
          ? 'محتاجين نراجع الوقت المتاح قبل ما نزود مهام.'
          : 'عندك أي مشاوير جديدة نضيفها؟')
      : 'You have ' +
        outstanding +
        ' open tasks and ' +
        pretty(schedule.used) +
        ' of focus recorded. ' +
        (next ? 'Next up is ' + (title || '…') + '. ' : '') +
        'Any new commitments?'
  const brief = makeBrief(next?.title)
  const aiBrief = makeBrief(
    next?.restricted || (next?.origin && !enabled('integration.' + next.origin + '.ai_context'))
      ? undefined
      : next?.title,
  )
  function commit(list: Item[]) {
    const before = list.map((t) => current()[t.id] || { ...t, del: true })
    write(...list)
    setUndo({ before, after: list.map((t) => current()[t.id]) })
    if (list[0]?.kind === 'event' && enabled('feature.planning.reflow')) {
      const after = plan(
        [...items.filter((x) => !list.some((v) => v.id === x.id)), ...list],
        flags,
        Math.floor(now / minute) * minute,
        budget,
        focus,
        rest,
        dayStart,
        ready,
      )
      const moved = schedule.blocks.filter(
        (b) =>
          b.type === 'work' && !after.blocks.some((v) => v.item?.id === b.item?.id && v.start === b.start),
      )
      notice(
        moved.length
          ? moved.length + ' blocks moved · ' + moved[0].label + ' was at ' + formatTime(moved[0].start)
          : 'Schedule updated. Fixed events kept in place.',
      )
    }
  }
  function revert() {
    if (!undo) return
    if (undo.after.some((t) => current()[t.id]?.rev !== t.rev || current()[t.id]?.changeId !== t.changeId)) {
      notice('An item changed on another device. Review before editing.')
      return
    }
    write(...undo.before)
    setUndo(undefined)
    notice('Change undone.')
  }
  function add(k: Item['kind'], mod?: string) {
    if (
      (k === 'task' && !enabled('module.tasks')) ||
      (k === 'goal' && !enabled('module.goals')) ||
      (k === 'review' && !enabled('feature.revision'))
    ) {
      notice('Enable this feature in Settings → Features.')
      return
    }
    const i = fresh(k, mod)
    if (k === 'day') i.minutes = enabled('module.sleep.morning_routine') ? r.prep : opt('prep', 60)
    if (!enabled('module.' + i.mod)) {
      if (k === 'task' && activeModules.length) i.mod = activeModules[0].key.slice(7)
      else {
        notice('Enable ' + nameOf('module.' + i.mod) + ' in Settings → Features.')
        return
      }
    }
    edit(i)
    popup('')
  }
  function completeTask(t: Item) {
    if (
      !t.done &&
      enabled('module.goals.dependencies') &&
      goals.some((g) => (g.id === t.goal || t.also?.includes(g.id)) && !unlocked(g, items))
    ) {
      notice('Complete the prerequisites or edit the roadmap to allow an override.')
      return
    }
    const dismissals =
      !t.done && enabled('feature.notifications.dismissal')
        ? items
            .filter((i) => i.kind === 'notice' && i.parent === t.id && !i.done)
            .map((i) => ({ ...i, done: true, doneAt: Date.now() }))
        : []
    commit([...completeItems(t, items, Date.now(), enabled('module.tasks.recurrence')), ...dismissals])
  }
  function progress(g: Item, qty = 1) {
    if (enabled('module.goals.dependencies') && !unlocked(g, items)) {
      notice('Complete the prerequisites or edit the roadmap to allow an override.')
      return
    }
    commit([
      make('log', g.title, {
        mod: g.mod,
        feature: g.feature,
        origin: g.origin,
        goal: g.id,
        unit: g.unit,
        amount: Math.min(qty, goalSummary(g).left),
      }),
    ])
  }
  function start(t?: Item, mins = focus, phase = 'work') {
    if (timer) {
      notice('Finish or reset the current timer first.')
      return
    }
    const linked = t?.kind === 'goal' ? t : goals.find((g) => g.id === t?.goal)
    if (linked && enabled('module.goals.dependencies') && !unlocked(linked, items)) {
      notice('Complete the prerequisites or edit the roadmap to allow an override.')
      return
    }
    const start = Date.now()
    const collision = schedule.blocks.find(
      (b) => b.type === 'event' && b.start < start + mins * minute && b.end > start,
    )
    if (collision && !confirm('This overlaps ' + collision.label + '. Keep the event and start anyway?'))
      return
    write(
      make('timer', phase === 'work' ? t?.title || 'Open focus' : 'Break', {
        id: 'timer',
        runId: uid(),
        runningSince: start,
        spans: [],
        parent: t?.id,
        feature: t?.feature,
        origin: t?.origin,
        mod:
          t?.mod ||
          activeModules.find((m) => m.key === 'module.tasks')?.key.slice(7) ||
          activeModules[0]?.key.slice(7) ||
          'tasks',
        start,
        end: start + mins * minute,
        minutes: mins,
        phase,
      }),
    )
    tick(Date.now())
  }
  function reset() {
    if (timer) erase(timer)
    choose('')
    popup('')
    full(false)
  }
  function finish(mark: boolean) {
    if (!timer) return
    const dur = Math.round(((timer.minutes || focus) * 60 - remaining(timer)) / 60)
    const t = data[timer.parent || '']
    const list: Item[] = [{ ...timer, del: true }]
    const runId = timer.runId || String(timer.start || timer.at)
    const spans = timer.runId ? stopClock(timer, Date.now()) : undefined
    if (timer.phase === 'work' && dur > 0)
      list.push(
        make('session', timer.title, {
          id: 'session:' + runId,
          spans,
          start: timer.start,
          parent: t?.id,
          mod: timer.mod,
          feature: timer.feature,
          origin: timer.origin,
          goal: t?.kind === 'goal' ? t.id : t?.goal,
          amount: mark ? 1 : 0,
          minutes: dur,
          day: day?.id,
        }),
      )
    if (
      mark &&
      t &&
      !t.del &&
      (!enabled('module.goals.dependencies') ||
        !goals.some(
          (g) => (g.id === t.id || g.id === t.goal || t.also?.includes(g.id)) && !unlocked(g, items),
        ))
    ) {
      if (t.kind === 'task' && !t.done)
        list.push(...completeItems(t, items, Date.now(), enabled('module.tasks.recurrence')))
      if (t.kind === 'goal' && goalSummary(t).left > 0)
        list.push(
          make('log', t.title, {
            id: 'session-credit:' + runId,
            goal: t.id,
            mod: t.mod,
            feature: t.feature,
            origin: t.origin,
            unit: t.unit,
            amount: Math.min(1, goalSummary(t).left),
          }),
        )
    }
    write(...list)
    popup('')
    choose('')
    full(false)
    if (timer.phase === 'work') {
      setBreak(enabled('feature.focus.break_adjustment') ? breakLength(rest, dur, focus) : rest)
      popup('break')
    }
  }
  function toggleTimer() {
    if (!timer) {
      start(target)
      return
    }
    // Native controls may be open for minutes before dispatching the action.
    const at = Date.now()
    const left = timer.end ? Math.max(0, Math.ceil((timer.end - at) / 1000)) : timer.remaining || 0
    if (!left) {
      tick(at)
      popup('finish')
      return
    }
    tick(at)
    write({
      ...timer,
      remaining: left,
      spans: timer.runId ? stopClock(timer, at) : undefined,
      runningSince: timer.end ? undefined : at,
      end: timer.end ? undefined : at + left * 1000,
    })
  }
  function stop() {
    save('private', '1')
    bump()
    if (windows) void invoke('cancel')
    if (phone) native('pause')
    window.speechSynthesis?.cancel()
    notice('Private mode. Monitoring and AI paused.')
  }
  useEffect(() => {
    let id = 0
    const poll = () => {
      clearInterval(id)
      tick(Date.now())
      if (!document.hidden || timer?.end) id = window.setInterval(() => tick(Date.now()), 30000)
    }
    const finishAt =
      timer?.end && timer.end > Date.now()
        ? window.setTimeout(() => tick(Date.now()), Math.min(2147483000, timer.end - Date.now() + 50))
        : 0
    poll()
    document.addEventListener('visibilitychange', poll)
    return () => {
      clearTimeout(finishAt)
      clearInterval(id)
      document.removeEventListener('visibilitychange', poll)
    }
  }, [timer?.end])
  useEffect(() => {
    if (!timer?.end || elapsed) return
    if (mem.current.lastReminder === String(timer.rev)) return
    mem.current.lastReminder = String(timer.rev)
    if (!phone && Date.now() - timer.end < 10000)
      notify('RUSTYDAY', timer.phase === 'work' ? 'Focus complete. Ready for a break?' : 'Break complete.')
    popup('finish')
  }, [timer?.rev, elapsed])
  useEffect(() => {
    if (windows) void invoke('tray_enabled', { value: enabled('feature.desktop.tray') })
    if (phone) {
      native(
        'timer',
        JSON.stringify({
          end:
            pref('private') !== '1' &&
            enabled('feature.android.active_timer') &&
            enabled('feature.notifications')
              ? timer?.end || 0
              : 0,
          title: timer?.title || '',
        }),
      )
      native(
        'widget',
        pref('private') !== '1' && enabled('feature.android.home_widgets')
          ? timer?.title || next?.title || 'Open your day'
          : '',
      )
      if (
        enabled('module.sleep.wake_detection') &&
        enabled('integration.android') &&
        pref('private') !== '1'
      ) {
        const sample = JSON.parse(native('wake') || '{}')
        const time = Number(sample.time)
        signal(
          sample.restricted
            ? 'Usage Access is off. Start manually or grant access in Settings.'
            : !time || time < Date.now() - 16 * hour
              ? 'No recent ten-minute unlock with an activity signal. You can start manually.'
              : 'Phone estimate at ' +
                formatTime(time) +
                ' · ' +
                (sample.idle
                  ? Math.round(sample.idle / minute) + ' min inactive before unlock'
                  : 'no earlier lock detected') +
                '. Unlocked time may include idle time.',
        )
        if (
          time > 0 &&
          time > Date.now() - 16 * hour &&
          time > Number(pref('lastWake', '0')) &&
          time > (day?.end || day?.start || 0)
        ) {
          const boundary = assessWake(
            items,
            day,
            time,
            Number(sample.idle) || 0,
            r.typical || 16,
            enabled('module.sleep.corrections'),
          )
          const decision = boundary.decision
          if (decision === 'skip') return
          save('lastWake', String(time))
          if (decision === 'correct' && day) {
            if (
              confirm(
                'You may have gone back to sleep. Move your wake time to ' +
                  formatTime(time) +
                  ' and keep the same day?',
              )
            ) {
              commit([{ ...day, start: time, reason: 'Corrected early wake' }])
              notice('Wake time corrected. Your fixed events stay in place.')
              return
            }
          }
          if (decision === 'nap' && !enabled('module.sleep.nap_detection')) return
          if (
            decision === 'nap' ||
            decision === 'correct' ||
            (decision === 'ask' &&
              !confirm(
                (boundary.similar >= 2
                  ? 'Earlier starts around this hour were corrected. '
                  : 'The phone signal is uncertain or overlaps recorded work. ') +
                  'Start a new study day at ' +
                  formatTime(time) +
                  '? Cancel to treat the gap as rest.',
              ))
          ) {
            if (enabled('module.sleep.nap_detection') && sample.idle) {
              commit([
                make('log', 'Possible nap', {
                  mod: 'sleep',
                  feature: 'module.sleep.nap_detection',
                  unit: 'Nap minutes',
                  amount: Math.round(sample.idle / minute),
                  at: time - 10 * minute,
                  reason: sample.charging ? 'Charging during check' : 'Screen inactivity',
                }),
              ])
              notice('Possible nap · correct it in Sleep or undo.')
            }
            return
          }
          const nextDay = make('day', 'Study day', {
            id: 'day:' + time,
            wakeSample: time,
            planned: Math.min(budget, schedule.demand),
            start: time,
            minutes: enabled('module.sleep.morning_routine') ? r.prep : opt('prep', 60),
            reason: sample.movement
              ? 'Phone movement and activity'
              : sample.charging
                ? 'Phone activity while charging'
                : 'Phone activity',
            mod: 'sleep',
          })
          commit([
            ...(day && !day.end
              ? [
                  {
                    ...day,
                    end: boundary.end,
                    carried: outstanding,
                    reason: 'Inferred boundary',
                  },
                ]
              : []),
            nextDay,
          ])
          notice('Wake time estimated from phone use. Edit or undo if this was a nap.')
        }
      }
    }
  }, [flags, timer?.end, next?.id, version, Math.floor(now / (2 * minute))])
  useEffect(() => {
    if (windows && locked)
      void invoke('companion', {
        mode: {
          end: timer?.end || 0,
          notify: false,
          floating: false,
          overlay: false,
          hide: true,
          key: 0,
          corner: false,
          label: '',
        },
      })
  }, [timer?.end, connection, locked])
  useEffect(() => {
    if (
      !windows ||
      !timer?.end ||
      timer.phase !== 'work' ||
      pref('private') === '1' ||
      !enabled('feature.observation.app_usage') ||
      locked ||
      !enabled('integration.windows')
    ) {
      episode.current = null
      return
    }
    let stopped = false,
      sampling = false
    const session = timer.runId || String(timer.start || timer.at)
    if (episode.current?.id !== session) episode.current = { id: session, tracker: new Distraction() }
    const distraction = episode.current.tracker
    const activeSample = () => {
      const live = current().timer
      const f = getFlags()
      return (
        !stopped &&
        live?.rev === timer.rev &&
        !live.del &&
        live.phase === 'work' &&
        !!live.end &&
        live.end > Date.now() &&
        pref('private') !== '1' &&
        permitted(live, f) &&
        on('feature.observation.app_usage', f) &&
        on('integration.windows', f) &&
        on('feature.focus.pomodoro', f)
      )
    }
    const id = setInterval(async () => {
      if (sampling || !activeSample()) return
      if (
        !enabled('module.wellbeing.distraction_alerts') &&
        !enabled('feature.observation.study_detection') &&
        !enabled('feature.observation.practice_detection') &&
        !Object.values(desktopSources).some((k) => pref('usage:' + k) === '1' && enabled('integration.' + k))
      )
        return
      sampling = true
      const foreground = await invoke<string>('foreground').catch(() => '')
      sampling = false
      if (!activeSample()) return
      const matches = (k: string) =>
        pref(k)
          .toLowerCase()
          .split(',')
          .map((x) => x.trim())
          .includes(foreground)
      if (!foreground || matches('excluded') || pref('private') === '1' || Date.now() > (timer.end || 0)) {
        distraction.update(false, Date.now())
        return
      }
      const source = approvedSource(
        foreground,
        (key) => on(key, getFlags()),
        (k) => pref('usage:' + k) === '1',
      )
      if (source) {
        const bucket = 'usage:windows:' + source + ':' + localDate(Date.now())
        const seconds = (current()[bucket]?.amount || 0) + 15
        write(
          make('activity', nameOf('integration.' + source), {
            id: bucket,
            mod: timer.mod,
            origin: source,
            unit: 'Foreground seconds',
            amount: seconds,
            feature: 'feature.observation.app_usage',
          }),
        )
      }
      if(source==='discord'&&pref('discordQuiet')==='1'){
        distraction.update(false,Date.now())
        return
      }
      const label =
        enabled('feature.observation.practice_detection') && matches('practiceApps')
          ? 'Practice'
          : enabled('feature.observation.study_detection') && matches('studyApps')
            ? 'Study'
            : ''
      if (label) {
        const key = 'activity:' + timer.rev + ':' + label
        const prior = current()[key]
        write(
          make('activity', label, {
            id: key,
            mod: timer.mod,
            parent: timer.parent,
            feature:
              label === 'Study'
                ? 'feature.observation.study_detection'
                : 'feature.observation.practice_detection',
            amount: (prior?.amount || 0) + 15,
          }),
        )
      }
      if (!enabled('module.wellbeing.distraction_alerts')) return
      const apps = pref('distractions')
        .toLowerCase()
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
      const level = distraction.update(apps.includes(foreground), Date.now())
      if (level) {
        notify(
          'Focus check',
          level === 5
            ? 'Ready to come back?'
            : level === 15
              ? '15 minutes of this session passed in another app.'
              : 'Consider a break or adjust the plan.',
          () => activeSample() && on('module.wellbeing.distraction_alerts', getFlags()),
        )
      }
    }, 15000)
    return () => {
      stopped = true
      clearInterval(id)
    }
  }, [timer?.end, timer?.rev, locked, version, JSON.stringify(flags)])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        edit(undefined)
        popup('')
        full(false)
        expand(false)
      }
      if (e.ctrlKey && e.key.toLowerCase() === 'k' && on('feature.dashboard.search', getFlags())) {
        e.preventDefault()
        popup('search')
      }
    }
    const bridge = (e: Event) => {
      const detail = (e as CustomEvent).detail
      if (
        (detail.action === 'capture' && on('module.tasks.quick_capture', getFlags())) ||
        (detail.action === 'add' && on('feature.android.share_target', getFlags()))
      ) {
        const i = parseCapture(detail.text) || { ...fresh('task'), title: detail.text }
        edit(i)
      }
      if (detail.action === 'back') {
        edit(undefined)
        popup('')
        full(false)
        expand(false)
      }
      if (detail.action === 'now' && on('module.tasks.quick_capture', getFlags())) popup('search')
      if (
        detail.action === 'route' &&
        ['Goals', 'Checklist', 'Schedule', 'Today', 'Assistant'].includes(detail.text)
      )
        go(detail.text)
      if (detail.action === 'finish' && current().timer && !current().timer.del) popup('finish')
      if (detail.action === 'scenarios') popup('scenarios')
      if (detail.action === 'page') {
        returnRequested.current = detail.text === 'Today'
        go(detail.text)
      }
      if (detail.action === 'refresh') {
        tick(Date.now())
        bump()
      }
    }
    window.addEventListener('keydown', key)
    window.addEventListener('rd', bridge)
    const un = windows
      ? [
          listen('quick', () => {
            if (
              on('feature.desktop.quick_capture', getFlags()) &&
              on('module.tasks.quick_capture', getFlags())
            )
              popup('search')
          }),
          listen('pause-all', stop),
          listen('shortcut-error', () => notice('That shortcut is in use. Choose another one in Settings.')),
          listen('lock', () => {
            if (pref('hello') === '1') setLocked(true)
          }),
        ]
      : []
    if (
      windows &&
      (window as any).rustyQuick &&
      on('feature.desktop.quick_capture', getFlags()) &&
      on('module.tasks.quick_capture', getFlags())
    )
      popup('search')
    if (phone) native('ready')
    if (windows) {
      void invoke('mounted')
      const request = (window as any).rustyRoute
      if (request) {
        delete (window as any).rustyRoute
        if (request === 'day' && enabled('feature.planning.evening_review')) popup('review')
        else if (request === 'finish') popup('finish')
        else if (request === 'scenarios') popup('scenarios')
        else if (nav.some(([name]) => name === request)) go(request)
      }
    }
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('rd', bridge)
      un.forEach(async (u) => (await u)())
    }
  }, [])
  const open = (i: Item) => {
    popup('')
    if (['session', 'timer', 'message', 'request'].includes(i.kind)) {
      go(i.kind === 'message' ? 'Assistant' : 'Today')
      return
    }
    edit(i)
  }
  const first = schedule.blocks.find((b) => b.type === 'work' && b.item?.kind !== 'timer')
  useAlerts(items, now, privateMode || locked, first?.item, first?.start)
  const entry = (t: Item) => (
    <div className="entry" key={t.id}>
      {t.kind === 'task' && (
        <button
          className={'circle ' + (t.done ? 'checked' : '')}
          aria-label={t.done ? 'Reopen' : 'Complete'}
          onClick={() => completeTask(t)}
        >
          {t.done && <Check size={15} />}
        </button>
      )}
      <button className="itemName" onClick={() => open(t)}>
        <strong className={t.done ? 'strike' : ''}>{t.title}</strong>
        <small>
          {nameOf('module.' + t.mod)}
          {t.kind === 'event'
            ? ' · ' + fmtDay(t.start!) + ' ' + formatTime(t.start!) + ' – ' + formatTime(t.end!)
            : t.kind === 'log'
              ? ' · ' + t.amount + ' ' + t.unit + ' · ' + fmtDay(t.at)
              : t.minutes
                ? ' · ' + pretty(t.minutes)
                : ''}
          {t.due ? ' · ' + fmtDay(t.due) : ''}
        </small>
      </button>
      {['task', 'review'].includes(t.kind) && !t.done && enabled('feature.focus.pomodoro') && (
        <button
          title="Start this task"
          aria-label={'Focus on ' + t.title}
          onClick={() => {
            start(t, Math.min(focus, t.minutes || focus))
            go('Today')
          }}
        >
          <Play size={16} />
        </button>
      )}
    </div>
  )
  const hero = (
    <div className="hero">
      <div className="tag">
        {new Date(now).toLocaleDateString(ar ? 'ar-EG' : 'en-US', {
          weekday: 'long',
          month: 'short',
          day: 'numeric',
        })}
      </div>
      <h1>
        {new Date(now).getHours() < 12
          ? ui('Good morning')
          : new Date(now).getHours() < 18
            ? ui('Your afternoon')
            : ui('Your evening')}
      </h1>
      <p>
        {schedule.demand
          ? ar
            ? 'الخطة ' + schedule.spent + ' دقيقة · التركيز ' + schedule.used + ' دقيقة'
            : pretty(schedule.spent) + ' planned · ' + pretty(schedule.used) + ' focused'
          : ar
            ? 'ضيف هدف أو مهمة عشان نرتّب يومك.'
            : eventsText()}{' '}
      </p>
    </div>
  )
  function eventsText() {
    return items.some((i) => i.kind === 'event')
      ? 'Your commitments are on the timeline.'
      : 'Add tasks or a goal to plan your day.'
  }
  const control = (screen === 'Today' || quiet || screen === 'Focus') && (
    <div className="card focusCard">
      <div className="between">
        <h2 dir="auto">{ui('Focus')}</h2>
        <span className="tag">
          {focus} / {rest}
        </span>
        {enabled('feature.dashboard.focus_view') && (
          <button aria-label="Focus view" onClick={() => full(!quiet)}>
            {quiet ? <X /> : <Focus size={19} />}
          </button>
        )}
      </div>
      {timer ? (
        <h3>{timer.title}</h3>
      ) : (
        <FocusChoice items={items} value={target?.id || ''} choose={choose} ar={ar} />
      )}
      <small>{timer?.phase === 'break' ? 'Rest session' : target?.notes || 'One session at a time'}</small>
      <ClockFace timer={timer} focus={focus} />
      <div className="flex gap-2">
        <button className="primary flex-1" onClick={toggleTimer}>
          {timer?.end && elapsed ? <Pause size={17} /> : <Play size={17} />}
          {ui(!timer ? 'Start focus' : !elapsed ? 'Review' : timer.end ? 'Pause' : 'Resume')}
        </button>
        {timer && (
          <>
            <button className="outline" onClick={() => popup('finish')}>
              Finish
            </button>
            <button
              aria-label="Reset timer"
              className="outline"
              onClick={() => {
                if (confirm('Discard this session?')) reset()
              }}
            >
              <RotateCcw size={17} />
            </button>
          </>
        )}
      </div>
      {timer &&
        timer.phase === 'work' &&
        elapsed > 0 &&
        (timer.extensions || 0) < 3 &&
        enabled('feature.focus.extensions') && (
          <button
            onClick={() => {
              const end = (timer.end || Date.now() + elapsed * 1000) + 5 * minute
              if (schedule.blocks.some((b) => b.type === 'event' && b.start < end && b.end > now)) {
                notice('A fixed commitment blocks this extension.')
                return
              }
              write({
                ...timer,
                extensions: (timer.extensions || 0) + 1,
                minutes: timer.minutes! + 5,
                end: timer.end ? end : undefined,
                remaining: remaining(timer) + 300,
              })
              tick(Date.now())
            }}
          >
            + 5 minutes
          </button>
        )}
    </div>
  )
  const line = (b: Block, i: number) => (
    <button
      className={'line ' + b.type + (b.late ? ' late' : '')}
      key={i}
      onClick={() => b.item && open(b.item)}
    >
      <span>
        {b.label}
        {b.type === 'event' && <LockKeyhole size={13} />}
      </span>
      <span className="time">
        {localDate(b.start) !== localDate(now) ? fmtDay(b.start) + ' ' : ''}
        {formatTime(b.start)} – {formatTime(b.end)}
      </span>
    </button>
  )
  const timeline = (screen === 'Today' || screen === 'Schedule') && (
    <section className="card">
      <div className="between">
        <h2 dir="auto">{ui('Schedule')}</h2>
        <button className="accent" onClick={() => add('event')}>
          <Plus size={16} />
          Event
        </button>
      </div>
      {schedule.blocks.length ? (
        <div className="track">{schedule.blocks.slice(0, page === 'Today' ? 5 : 200).map(line)}</div>
      ) : (
        <p className="empty">Your next 24 hours are open. Add a fixed commitment or choose a study target.</p>
      )}
      {page === 'Today' && schedule.blocks.length > 5 && (
        <button className="accent" onClick={() => go('Schedule')}>
          View all {schedule.blocks.length} blocks →
        </button>
      )}
    </section>
  )
  const list = (screen === 'Checklist' || screen === 'Today') && (
    <section className="card">
      <div className="between">
        <h2 dir="auto">{ui('Checklist')}</h2>
        <button className="accent" onClick={() => add('task')}>
          <Plus size={16} />
          Task
        </button>
      </div>
      {enabled('feature.dashboard.daily_progress') && (
        <>
          <small>
            {ar
              ? 'خلصت ' + complete + ' من ' + tasks.length
              : complete + ' of ' + tasks.length + ' completed'}
          </small>
          <progress value={complete} max={tasks.length || 1} />
        </>
      )}
      <Records
        key={screen}
        compact={screen === 'Today'}
        search={() => go('Checklist')}
        items={tasks}
        render={entry}
        ar={ar}
      />
      {!tasks.length && <p className="empty">Add a lecture, errand or project to get started.</p>}
    </section>
  )
  const cards =
    page === 'Goals' &&
    goals.map((g) => {
      const f = goalSummary(g)
      return (
        <article className="card stack" key={g.id}>
          <div className="between">
            <button className="itemName" onClick={() => edit(g)}>
              <h2>{g.title}</h2>
              <small>
                {nameOf('module.' + g.mod)} · due {fmtDay(g.due!)}
              </small>
            </button>
            <b className="accent">{Math.floor(f.fraction * 100)}%</b>
          </div>
          <progress value={f.fraction} max={1} />
          <p>
            {f.count} / {g.total} {g.unit}
          </p>
          {f.left > 0 && enabled('module.goals.forecasts') && (
            <>
              <small>
                {f.units} left today · {pretty(f.cost)} per unit ·{' '}
                {g.due! < now ? 'Overdue' : f.days + ' study days left'}
              </small>
              <p>
                {f.minutes > budget
                  ? 'Needs more capacity'
                  : !f.units
                    ? 'Daily target met'
                    : (f.measured ? 'At your current pace · ' : 'Target pace · ') + fmtDay(f.end)}
              </p>
              {f.measured > 0 && f.end > g.due! && (
                <small className="accent">Forecast exceeds deadline. Review your daily minimum.</small>
              )}
            </>
          )}
          {!!g.outline?.length && f.left > 0 && <p>Next · {g.outline[Math.floor(f.count)]}</p>}
          {g.criteria?.map((c) => (
            <label className="checkrow" key={c}>
              <input
                type="checkbox"
                checked={g.checked?.includes(c) || false}
                onChange={(e) =>
                  commit([
                    {
                      ...g,
                      checked: e.target.checked
                        ? [...(g.checked || []), c]
                        : g.checked?.filter((v) => v !== c),
                    },
                  ])
                }
              />
              {c}
            </label>
          ))}
          {!f.left && (
            <b className="accent">
              {f.missed.length ? 'Content complete · criteria remaining' : 'Goal complete'}
            </b>
          )}
          {g.notes && <small>{g.notes}</small>}
          <div className="wrap">
            {!!f.left && (
              <button className="primary" onClick={() => progress(g)}>
                + 1 {g.unit}
              </button>
            )}
            <button
              className="outline"
              onClick={() => edit({ ...fresh('log', g.mod), goal: g.id, title: g.title, unit: g.unit })}
            >
              Log progress
            </button>
            <button onClick={() => edit(g)}>Edit</button>
          </div>
        </article>
      )
    })
  const areas =
    page === 'Areas' &&
    activeModules.map((m) => (
      <button
        key={m.key}
        className="area"
        onClick={() => {
          pick(m.key.slice(7))
          go('Areas')
        }}
      >
        <span>
          <strong>{m.name}</strong>
          <small>{items.filter((i) => 'module.' + i.mod === m.key).length} records</small>
        </span>
        <ChevronRight size={17} />
      </button>
    ))
  function areaPage() {
    if (!area || !enabled('module.' + area))
      return (
        <>
          <div className="grid2">{areas}</div>
          <button className="outline" onClick={() => go('Settings')}>
            Manage areas in Settings → Features
          </button>
        </>
      )
    const entries = items.filter(
      (i) => i.mod === area && ['task', 'goal', 'event', 'log', 'review', 'memo'].includes(i.kind),
    )
    const week = weekly(items, area, now),
      totals = week.group
    return (
      <section className="card stack">
        <button className="accent self-start" onClick={() => pick('')}>
          ← All areas
        </button>
        <h2>{nameOf('module.' + area)}</h2>
        <React.Suspense fallback={<small>Loading tools…</small>}>
          <Workbench area={area} key={area} items={items} edit={edit} commit={commit} />
        </React.Suspense>
        <div className="wrap">
          {Object.entries(totals).map(([k, v]) => (
            <span key={k} className="chip">
              {k} · {+v.toFixed(2)}
            </span>
          ))}
        </div>
        <small>
          Last seven days · {week.week} records · {week.focus} focused · {week.streak} day recording streak
        </small>
        {area === 'finance' && <strong>Weekly net · {week.budget.toFixed(2)}</strong>}
        <div className="wrap">
          {(['task', 'goal', 'event', 'log', 'review'] as const).map((k) => (
            <button key={k} className="outline" onClick={() => add(k, area)}>
              + {k}
            </button>
          ))}
        </div>
        <div className="wrap">
          {metrics[area].map((metric) => (
            <button
              className="chip"
              key={metric}
              onClick={() => edit({ ...fresh('log', area), title: metric, unit: metric })}
            >
              + {metric}
            </button>
          ))}
        </div>
        <small>Track {metrics[area]?.join(', ').toLowerCase()} or choose a custom measure.</small>
        <Records items={entries.sort((a, b) => b.at - a.at)} render={entry} ar={ar} />
      </section>
    )
  }
  const warning = schedule.alerts.length > 0 && (
    <div className="alert">
      {schedule.alerts.map((x) => (
        <p key={x}>{x}</p>
      ))}
      {enabled('module.goals.scenarios') && schedule.demand > schedule.spent && (
        <button onClick={() => popup('scenarios')}>Compare options →</button>
      )}
    </div>
  )
  useEffect(() => {
    if (phone) {
      native('nav', tabs.map((n) => n[0]).join('|'))
      native('active', screen)
    }
  }, [screen, JSON.stringify(flags)])
  useEffect(() => {
    if (phone) native('modal', editing || dialog || quiet || menu ? '1' : '0')
  }, [editing, dialog, quiet, menu])
  const timerEnabled = enabled('feature.focus.pomodoro') && (!!timer || enabled('feature.dashboard.timer'))
  useEffect(() => {
    if (!phone) return
    native(
      'summary',
      JSON.stringify({
        nativeToday:
          pref('nativeToday', '1') === '1' &&
          enabled('feature.android') &&
          enabled('feature.dashboard') &&
          !privateMode,
        brief:
          enabled('feature.planning.daily_briefing') &&
          enabled('feature.dashboard.ai_briefing') &&
          enabled('module.assistant.proactive_planning')
            ? brief
            : '',
        warning: schedule.alerts[0] || '',
        wake: enabled('module.sleep'),
        awake: !!day && !day.end,
        schedule: enabled('module.schedule'),
        stats: ar
          ? schedule.used + ' دقيقة تركيز · ' + complete + ' من ' + tasks.length
          : pretty(schedule.used) + ' focused · ' + complete + ' / ' + tasks.length,
        showTasks: enabled('module.tasks.checklist') && enabled('feature.dashboard.checklist'),
        ratio: complete / (tasks.length || 1),
        notices:
          enabled('feature.notifications') && !privateMode
            ? items
                .filter(
                  (i) =>
                    i.kind === 'notice' &&
                    !i.done &&
                    i.at <= now &&
                    items.some((t) => t.id === i.parent && !t.done),
                )
                .slice(0, 4)
                .map((i) => ({
                  id: i.id,
                  title: i.title + ' · ' + formatTime(i.due || i.at),
                  dismiss: enabled('feature.notifications.dismissal'),
                }))
            : [],
        name: timer?.title || target?.title || (ar ? 'تركيز مفتوح' : 'Open focus'),
        end: timer?.end || 0,
        running: !!timer,
        left: timer?.remaining ?? focus * 60,
        focus: timerEnabled,
        arabic: ar,
        capture: enabled('module.tasks.quick_capture'),
        plan: enabled('module.schedule.timeline')
          ? schedule.blocks
              .filter((b) => b.item?.kind !== 'timer')
              .slice(0, 5)
              .map((b) => ({ title: b.label, time: formatTime(b.start) }))
          : [],
        goals: enabled('module.goals')
          ? goals
              .filter((g) => !g.done && goalSummary(g).left > 0)
              .slice(0, 4)
              .map((g) => ({
                id: g.id,
                name: g.title,
                unit: g.unit || 'unit',
                blocked: enabled('module.goals.dependencies') && !unlocked(g, items),
                fraction: goalSummary(g).fraction,
              }))
          : [],
        tasks: enabled('module.tasks.checklist')
          ? tasks.slice(0, 10).map((t) => ({ id: t.id, title: t.title, done: !!t.done }))
          : [],
      }),
    )
    const fn = (e: Event) => {
      const d = (e as CustomEvent).detail
      if (d.action === 'day' && enabled('module.sleep')) toggleDay()
      if (d.action === 'focusItem' && timerEnabled && !timer) {
        const task = tasks.find((t) => t.id === d.text && !t.done)
        if (task) start(task, Math.min(task.minutes || focus, focus))
      }
      if (d.action === 'dismiss' && enabled('feature.notifications.dismissal') && !privateMode) {
        const alert = items.find((t) => t.kind === 'notice' && t.id === d.text && !t.done)
        if (alert) write({ ...alert, done: true, doneAt: Date.now() })
      }
      if (d.action === 'timer' && timerEnabled) {
        toggleTimer()
        go('Today')
        if (timer && !remaining(timer)) popup('finish')
      }
      if (d.action === 'record') {
        const g = goals.find((i) => i.id === d.text && !i.done)
        if (g && goalSummary(g).left > 0) {
          progress(g)
          go('Goals')
          notice('Progress recorded.')
        }
      }
      if (d.action === 'check') {
        const task = tasks.find((t) => t.id === d.text)
        if (task) completeTask(task)
      }
    }
    window.addEventListener('rd', fn)
    return () => window.removeEventListener('rd', fn)
  }, [data, chosen, elapsed === 0, version, Math.floor(now / minute)])
  const toggleDay = () => {
    if (day && !day.end) {
      if (enabled('feature.planning.evening_review')) popup('review')
      else commit([{ ...day, end: Date.now() }])
    } else add('day')
  }
  const daily = (
    <>
      <div className="between wrap">
        <h2>{ar ? 'يوم الدراسة' : 'Sleep-based day'}</h2>
        <button className="outline" onClick={toggleDay}>
          {ui(day && !day.end ? 'Review day' : 'I’m awake')}
        </button>
      </div>
      <small>
        {phone && enabled('module.sleep.wake_detection') && !privateMode && (
          <span className="block">
            {!enabled('integration.android')
              ? 'Android signals are disabled. You can start manually.'
              : signalStatus}
          </span>
        )}
        {r.prep} min preparation · {r.count} observed mornings
        {r.typical ? ' · ' + r.typical + 'h typical waking day' : ''}
      </small>
      {day && !day.end && (
        <button
          className="outline"
          onClick={() => edit({ ...fresh('log', 'sleep'), unit: 'Nap minutes', title: 'Nap', amount: 30 })}
        >
          Record a nap without resetting the day
        </button>
      )}
      {day && (
        <button className="accent" onClick={() => edit(day)}>
          Wake time · {fmtDay(day.start!)} {formatTime(day.start!)}{' '}
          {ready > now ? ' · Ready ' + formatTime(ready) : ''} · Edit
        </button>
      )}
    </>
  )
  const pureHome =
    (phone || windows) &&
    pref(phone ? 'nativeToday' : 'nativeHome', '1') === '1' &&
    !locked &&
    !privateMode &&
    ((!pref('owner') && !connected() && pref('remember') !== '1') ||
      (!!pref('owner') && pref('remember') === '1')) &&
    pref('hello') !== '1' &&
    enabled('feature.dashboard') &&
    enabled('feature.planning')
  const homePolicy = pureHome
    ? JSON.stringify({
        platform: phone ? 'android' : 'windows',
        owner: pref('owner'),
        kinds: ['task', 'goal', 'day', 'event', 'review', 'session', 'timer', 'log', 'notice'].filter(
          (k) => enabledGroup(k) && (k !== 'notice' || enabled('feature.notifications')),
        ),
        ar,
        allowWake: phone && enabled('module.sleep.wake_detection') && enabled('integration.android'),
        lastWake: Number(pref('lastWake', '0')),
        reportAr: pref('languageReports') === 'ar',
        briefAr: pref('lang', 'ar') === 'ar',
        alarms: pref('deadlineAlarms') === '1' && pref('sync:Alerts') !== '1',
        mini: pref('mini') === '1',
      })
    : ''
  useEffect(() => {
    if (!(windows || phone) || (window as any).rustyProbe) return
    if (!homePolicy && pref('hasHome') !== '1') return
    save('hasHome', homePolicy ? '1' : '0')
    void persist('home', homePolicy).catch(() => notice('Could not update native dashboard preferences'))
  }, [homePolicy])
  useEffect(() => {
    if (
      screen !== 'Today' ||
      !returnRequested.current ||
      !homePolicy ||
      pref('returnToday', '1') !== '1' ||
      (window as any).rustyProbe ||
      locked ||
      editing ||
      dialog ||
      quiet ||
      menu ||
      undo ||
      privateMode ||
      (windows && enabled('feature.observation.app_usage') && enabled('integration.windows')) ||
      (timer?.end &&
        (enabled('feature.notifications.quiet_contexts') || enabled('feature.desktop.focus_overlay')))
    )
      return
    let disposed = false,
      tries = 0
    let id = 0
    async function release() {
      if (disposed || !returnRequested.current || document.hidden) return
      try {
        if (await readyForToday(homePolicy)) {
          if (disposed || !returnRequested.current || document.hidden) return
          returnRequested.current = false
          if (phone) native('returnToday', homePolicy)
          else await invoke('return_today', { policy: homePolicy })
        } else if (!disposed && ++tries < 8) id = window.setTimeout(release, 650)
      } catch {
        /* A failed check keeps the existing editor and any unsaved state available. */
      }
    }
    id = window.setTimeout(release, 1200)
    return () => {
      disposed = true
      clearTimeout(id)
    }
  }, [homePolicy, screen, locked, editing, dialog, quiet, menu, undo, privateMode, data, version])
  useEffect(() => {
    if (!windows && !phone) return
    if (
      locked ||
      privateMode ||
      (phone && !enabled('feature.android')) ||
      pref('hello') === '1' ||
      pref('mini') !== '1' ||
      !enabled('feature.dashboard')
    ) {
      if (pref('hasQuick') === '1') {
        void persist('quick', '')
          .then(() => save('hasQuick', '0'))
          .catch(() => notice('Could not clear mini view'))
      }
      return
    }
    const snapshot = {
      enabled: true,
      prefer: pref('miniDefault') === '1',
      at: Date.now(),
      stamp: formatTime(Date.now()),
      end: timer?.end || 0,
      header: complete + ' / ' + tasks.length + ' complete  ·  ' + pretty(schedule.used) + ' focused',
      lines: enabled('module.schedule.timeline')
        ? schedule.blocks
            .filter((b) => b.end > now)
            .slice(0, 4)
            .map((b) => formatTime(b.start) + '    ' + b.label)
        : [],
      tasks: enabled('module.tasks.checklist')
        ? tasks
            .filter((t) => !t.done)
            .slice(0, 3)
            .map((t) => '○   ' + t.title)
        : [],
      goals: enabled('module.goals')
        ? goals
            .filter((g) => !g.done)
            .slice(0, 3)
            .map((g) => Math.round(goalSummary(g).fraction * 100) + '%    ' + g.title)
        : [],
      capture: enabled('module.tasks.quick_capture'),
    }
    save('hasQuick', '1')
    void persist('quick', JSON.stringify(snapshot)).catch(() => notice('Could not save mini view'))
  }, [data, version, locked, privateMode, Math.floor(now / minute)])
  if (locked)
    return (
      <div className={'app ' + theme}>
        <div className="zen">
          <div className="stack items-center">
            <img width="205" src={'./' + theme + '.svg'} />
            <button
              className="primary"
              disabled={verifying}
              onClick={async () => {
                verify(true)
                try {
                  if (await invoke<boolean>('hello')) setLocked(false)
                  else notice('Unlock cancelled')
                } catch {
                  notice('Windows Hello unavailable. Check your Windows sign-in settings.')
                } finally {
                  verify(false)
                }
              }}
            >
              Unlock with Windows Hello
            </button>
          </div>
        </div>
        {toast && <div className="toast">{toast}</div>}
      </div>
    )
  return (
    <div
      className={
        'app ' +
        theme +
        ' ' +
        pref('accent') +
        (pref('compact') === '1' ? ' compactUI' : '') +
        (phone ? ' android' : '')
      }
    >
      <Native
        timer={timer}
        next={next}
        flags={flags}
        locked={locked}
        version={version}
        privateMode={privateMode}
        connection={connection}
      />
      {quiet && timerEnabled ? (
        <main className="zen">{control}</main>
      ) : (
        <>
          <aside dir={ar ? 'rtl' : 'ltr'} className={menu ? 'opened' : ''}>
            <img className="brand" alt="RUSTYDAY" src={'./' + theme + '.svg'} />
            <nav>
              {tabs.map(([n, Icon]) => (
                <button
                  key={n}
                  className={screen === n ? 'selected' : ''}
                  onClick={() => {
                    returnRequested.current = n === 'Today'
                    if (n === 'Areas') pick('')
                    go(n)
                  }}
                >
                  <Icon size={19} />
                  {ui(n)}
                </button>
              ))}
            </nav>
            <div className="bottom">
              <button onClick={stop} title="Pause AI and monitoring">
                <ShieldOff size={16} />
                {pref('private') === '1' ? 'Private mode' : 'Pause AI & tracking'}
              </button>
              <small>{connection}</small>
            </div>
          </aside>
          {menu && <div className="shade" onClick={() => expand(false)} />}
          <main>
            <div className="bar">
              <button className="hamb" aria-label="Menu" onClick={() => expand(!menu)}>
                <Menu />
              </button>
              <h2 dir="auto">{ui(screen)}</h2>
              <div className="spacer" />
              {undo && enabled('feature.planning.undo') && (
                <button title="Undo last change" aria-label="Undo" onClick={revert}>
                  <CornerUpLeft size={18} />
                  <span className="wide">Undo</span>
                </button>
              )}
              {enabled('feature.dashboard.search') && (
                <button aria-label="Search" onClick={() => popup('search')}>
                  <Search size={18} />
                </button>
              )}
              <button aria-label="Switch theme" onClick={toggle}>
                {theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
              </button>
              <button className="primary" onClick={() => popup('add')}>
                <Plus size={18} />
                {ui('Add')}
              </button>
            </div>
            <div className="stack">
              {screen === 'Today' && (
                <>
                  {hero}
                  {intro && (
                    <div className="card stack">
                      <div className="between">
                        <h2 dir="auto">{ui('Make your first plan')}</h2>
                        <button
                          aria-label="Dismiss"
                          onClick={() => {
                            save('started', '1')
                            welcome(false)
                          }}
                        >
                          <X size={18} />
                        </button>
                      </div>
                      <p>
                        Set the units you have left and the actual deadline for each course. Confirm your own
                        dates before saving.
                      </p>
                      <div className="wrap">
                        {['JavaScript', 'CPTS', 'University finals'].map(
                          (n, i) =>
                            enabled('module.goals') &&
                            enabled(
                              i === 2 ? 'module.university.exam_planning' : 'module.courses.manual_entry',
                            ) && (
                              <button
                                className="outline"
                                key={n}
                                onClick={() =>
                                  edit({
                                    ...fresh('goal', i === 2 ? 'university' : 'courses'),
                                    title: n,
                                    feature:
                                      i === 2
                                        ? 'module.university.exam_planning'
                                        : 'module.courses.manual_entry',
                                    total: 0,
                                    unit: ['lessons', 'sections', 'lectures'][i],
                                    due: undefined,
                                  })
                                }
                              >
                                + {n}
                              </button>
                            ),
                        )}
                        <button className="outline" onClick={toggleDay}>
                          {ui(day && !day.end ? 'Review day' : 'I’m awake')}
                        </button>
                      </div>
                    </div>
                  )}
                  {warning}
                  {enabled('feature.planning.daily_briefing') &&
                    enabled('feature.dashboard.ai_briefing') &&
                    enabled('module.assistant.proactive_planning') && (
                      <button className="brief bubble" dir="auto" onClick={() => go('Assistant')}>
                        {brief}
                      </button>
                    )}
                  {enabled('feature.dashboard.assistant_bar') &&
                    enabled('module.tasks.quick_capture') &&
                    enabled('module.assistant') && <Capture edit={edit} />}
                  {windows &&
                    enabled('feature.desktop.context_assistant') &&
                    enabled('module.assistant.chat') && (
                      <button className="outline" onClick={() => go('Assistant')}>
                        Discuss {timer?.title || next?.title || 'my day'}
                      </button>
                    )}
                  {enabled('feature.notifications') && <Alerts items={items} now={now} open={open} compact />}
                  <Widgets>
                    {timerEnabled && control}
                    {enabled('module.schedule.timeline') && enabled('feature.dashboard.timeline') && timeline}
                    {enabled('module.tasks') &&
                      enabled('feature.dashboard.checklist') &&
                      enabled('module.tasks.checklist') &&
                      list}
                    {enabled('module.goals') && enabled('feature.dashboard.goal_progress') && (
                      <section className="card">
                        <div className="between">
                          <h2 dir="auto">{ui('Goals')}</h2>
                          {goals.length > 8 && (
                            <button className="chip" onClick={() => go('Goals')}>
                              {ar ? 'كل الأهداف' : 'View all'} · {goals.length}
                            </button>
                          )}
                          <button className="accent" onClick={() => add('goal')}>
                            <Plus size={16} />
                            Goal
                          </button>
                        </div>
                        {goals.length ? (
                          goals.slice(0, 8).map((g) => (
                            <button className="goal" key={g.id} onClick={() => go('Goals')}>
                              <span className="between w-full">
                                {g.title}
                                <small>{Math.round(goalSummary(g).fraction * 100)}%</small>
                              </span>
                              <progress value={goalSummary(g).fraction} max={1} />
                            </button>
                          ))
                        ) : (
                          <p className="empty">
                            Separate daily progress from long-term targets. Set a minimum for exam weeks.
                          </p>
                        )}
                      </section>
                    )}
                  </Widgets>
                </>
              )}
              {screen === 'Checklist' && (
                <>
                  {enabled('module.tasks.checklist') && list}
                  {(!phone || later.length > 0) && (
                    <div className="card">
                      <h2>{ar ? 'المهام الجاية واللي خلصت' : 'Later & completed'}</h2>
                      <Records items={later} render={entry} ar={ar} />
                    </div>
                  )}
                </>
              )}
              {screen === 'Schedule' && (
                <>
                  {enabled('feature.notifications') && <Alerts items={items} now={now} open={open} />}
                  {enabled('module.sleep') && <div className="card stack">{daily}</div>}
                  {warning}
                  {enabled('module.schedule.timeline') && timeline}
                  {(!phone || items.some((i) => i.kind === 'event')) && (
                    <div className="card">
                      <h2>{ar ? 'المواعيد الثابتة' : 'Commitments'}</h2>
                      {items
                        .filter((i) => i.kind === 'event')
                        .sort((a, b) => a.start! - b.start!)
                        .map(entry)}
                    </div>
                  )}
                </>
              )}
              {screen === 'Goals' && (
                <>
                  {warning}
                  {phone && goals.length === 0 && (
                    <div className="card stack goal-intro">
                      <h2>{ar ? 'بتذاكر لإيه؟' : 'What are you studying for?'}</h2>
                      <p>
                        {ar
                          ? 'ضيف كورس أو امتحان وعدد المحاضرات. هنقسّمهم على الأيام اللي فاضلة.'
                          : 'Add a course or exam, its deadline and the lectures left. We’ll work out your daily pace.'}
                      </p>
                    </div>
                  )}
                  <button className="primary self-start" onClick={() => add('goal')}>
                    {ar ? 'هدف جديد' : 'New goal'}
                  </button>
                  {enabled('module.goals.roadmap') && (
                    <React.Suspense fallback={null}>
                      <Roadmap items={items} edit={edit} commit={commit} budget={budget} />
                    </React.Suspense>
                  )}
                  <div className="grid2">{cards}</div>
                  {(!phone || logs.some((i) => i.goal)) && (
                    <section className="card">
                      <h2>{ar ? 'سجل التقدم' : 'Progress history'}</h2>
                      <Records items={logs.filter((i) => i.goal)} render={entry} ar={ar} />
                    </section>
                  )}
                </>
              )}
              {screen === 'Revision' && (
                <>
                  <section className="card stack">
                    <h2>{ar ? 'مراجعاتك' : 'Review queue'}</h2>
                    {enabled('feature.revision.weak_topics') && (
                      <div className="wrap">
                        {items
                          .filter((t) => t.kind === 'review' && (t.score ?? 3) < 2)
                          .map((t) => (
                            <button key={t.id} className="chip" onClick={() => edit(t)}>
                              Needs practice · {t.title}
                            </button>
                          ))}
                      </div>
                    )}
                    <p>
                      Rate your recall after reviewing a topic. Your next interval adjusts to your answer.
                      Materials stay private.
                    </p>
                    <button className="primary self-start" onClick={() => add('review')}>
                      Add topic
                    </button>
                  </section>
                  {items
                    .filter((t) => t.kind === 'review')
                    .sort((a, b) => a.due! - b.due!)
                    .map((t) => (
                      <div key={t.id} className="card">
                        {entry(t)}
                        <React.Suspense fallback={null}>
                          <Recall t={[t]} commit={commit} />
                        </React.Suspense>
                      </div>
                    ))}
                </>
              )}
              {screen === 'Areas' && areaPage()}
              {screen === 'Insights' && (
                <>
                  <div className="card stack">
                    <h2>Focus over seven days</h2>
                    {Array.from({ length: 7 }, (_, i) => {
                      const t = plusDay(now, i - 6),
                        v = sessions
                          .filter((s) => localDate(s.at) === localDate(t))
                          .reduce((a, b) => a + b.minutes!, 0)
                      return (
                        <div key={i} className="stat">
                          <small>{fmtDay(t)}</small>
                          <progress max={Math.max(v, budget)} value={v} />
                          <span>{pretty(v)}</span>
                        </div>
                      )
                    })}
                    <p>
                      {complete} tasks completed · {pretty(schedule.used)} focus since your day began
                    </p>
                  </div>
                  <div className="card stack">
                    <h2>Learning pace</h2>
                    {goals.map((g) => (
                      <div key={g.id} className="between">
                        <span>{g.title}</span>
                        <small>{estimate(g, items)} min / unit</small>
                      </div>
                    ))}
                    <p>Completing a timed unit contributes to the next estimate. Pauses are excluded.</p>
                  </div>
                  <div className="card">
                    <h2>Recent sessions</h2>
                    {sessions
                      .sort((a, b) => b.at - a.at)
                      .slice(0, 40)
                      .map((s) => (
                        <div className="entry" key={s.id}>
                          <span className="grow">{s.title}</span>
                          <small>
                            {fmtDay(s.at)} · {pretty(s.minutes!)}
                          </small>
                          <button onClick={() => commit([{ ...s, del: true }])}>
                            <Trash2 size={16} />
                          </button>
                        </div>
                      ))}
                  </div>
                </>
              )}
              {screen === 'Insights' && (
                <div className="card stack">
                  <React.Suspense fallback={null}>
                    <DayReport items={items} now={now} edit={edit} />
                  </React.Suspense>
                  {enabled('feature.planning.evening_review') &&
                    enabled('module.sleep') &&
                    !data['pref:budget']?.reason &&
                    recoveryBudget(items, budget) < budget && (
                      <div className="inset stack">
                        <p>
                          Two or more reviews reported overload or low energy. Try a smaller daily work
                          budget. Your deadlines will stay fixed.
                        </p>
                        <button
                          className="outline"
                          onClick={() =>
                            commit([
                              make('pref', 'budget', {
                                id: 'pref:budget',
                                value: String(recoveryBudget(items, budget)),
                                reason: 'Recovery accepted',
                              }),
                            ])
                          }
                        >
                          Set daily capacity to {pretty(recoveryBudget(items, budget))}
                        </button>
                      </div>
                    )}
                  {enabled('feature.observation.app_usage') &&
                    items
                      .filter(
                        (i) =>
                          i.origin &&
                          i.at >= midnight(now) &&
                          (i.unit === 'Foreground seconds' || i.unit === 'App minutes'),
                      )
                      .map((i) => (
                        <small key={i.id}>
                          {i.title} · {Math.round((i.amount || 0) / (i.unit === 'App minutes' ? 1 : 60))} min
                          · {i.unit === 'App minutes' ? 'Android' : 'Windows focus'}
                        </small>
                      ))}
                  {['Study', 'Practice'].map((label) => (
                    <small key={label}>
                      {label} signals ·{' '}
                      {Math.round(
                        items
                          .filter((i) => i.kind === 'activity' && i.title === label && i.at >= dayStart)
                          .reduce((s, i) => s + (i.amount || 0), 0) / 60,
                      )}{' '}
                      min today · estimates only
                    </small>
                  ))}
                  <p>
                    {trial.observations} timed completions · {trial.minutes} min suggested session length
                  </p>
                  <small>
                    Suggestions use your recent completed sessions. Experimental changes stay within five
                    minutes of your chosen baseline.
                  </small>
                </div>
              )}
              {screen === 'Assistant' && !enabled('module.assistant.chat') && (
                <p>Assistant chat is disabled in Features.</p>
              )}
              {screen === 'Assistant' && enabled('module.assistant.chat') && (
                <React.Suspense fallback={null}>
                  <Assistant items={items} brief={aiBrief} edit={edit} notice={notice} />
                </React.Suspense>
              )}
              {screen === 'Settings' && (
                <React.Suspense fallback={null}>
                  <Settings notice={notice} redraw={bump} />
                </React.Suspense>
              )}
            </div>
          </main>
        </>
      )}
      {editing && (
        <Editor
          initial={editing}
          close={() => edit(undefined)}
          commit={(xs) => {
            if (xs.some((x) => x.kind === 'goal' || x.kind === 'task')) {
              save('started', '1')
              welcome(false)
            }
            const change = xs.find((i) => i.kind === 'day' && !i.del)
            if (change && data[change.id] && conflictingDay(change, items)) {
              notice('Wake time overlaps another recorded study day. Check both times.')
              return
            }
            const next = xs.find((i) => i.kind === 'day' && !i.end && !i.del)
            if (next && next.planned == null) next.planned = Math.min(budget, schedule.demand)
            if (next && day && day.id !== next.id && !day.end) {
              if (next.start! <= day.start!) {
                notice('Correct the current wake time before starting another day.')
                return
              }
              commit([{ ...day, end: next.start!, reason: 'Next manual wake', carried: outstanding }, ...xs])
            } else commit(xs)
          }}
        />
      )}
      {dialog === 'add' && (
        <Dialog title="Add to your day" close={() => popup('')}>
          <div className="grid2">
            {(
              [
                ['task', 'Task'],
                ['event', 'Fixed event'],
                ['goal', 'Study goal'],
                ['review', 'Topic review'],
                ['log', 'Area record'],
                ['day', 'Wake time'],
              ] as const
            ).map(([k, n]) => (
              <button key={k} className="outline" onClick={() => add(k)}>
                <Plus size={16} />
                {n}
              </button>
            ))}
          </div>
          <button className="primary" onClick={() => popup('search')}>
            Quick capture
          </button>
        </Dialog>
      )}
      {dialog === 'search' && (
        <Dialog title="Search or capture" close={() => popup('')}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (search.trim() && enabled('module.tasks.quick_capture')) {
                open(parseCapture(search) || { ...fresh('task'), title: search })
                setSearch('')
              }
            }}
          >
            <input
              autoFocus
              placeholder="Gym 18:00–19:00 or Review 30 min"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <button className="primary" disabled={!search.trim() || !enabled('module.tasks.quick_capture')}>
              Create from text
            </button>
          </form>
          {items
            .filter(
              (i) =>
                i.title.toLowerCase().includes(search.toLowerCase()) &&
                ['task', 'goal', 'event', 'log', 'review'].includes(i.kind),
            )
            .slice(0, 10)
            .map((i) => (
              <button key={i.id} className="outline" onClick={() => open(i)}>
                {i.title}
              </button>
            ))}
        </Dialog>
      )}
      {dialog === 'review' && day && (
        <Dialog title={ar ? 'مراجعة اليوم' : 'Evening review'} close={() => popup('')}>
          {day.planned != null && (
            <p>
              Initial work estimate · {pretty(day.planned)} ·{' '}
              {pretty(Math.max(0, day.planned - schedule.used))} remaining
            </p>
          )}
          <p>
            You finished {complete} tasks and {pretty(schedule.used)} of focus. {tasks.length - complete} open
            tasks will carry forward. Deadlines stay fixed.
          </p>
          {tasks.length > complete && (
            <label>
              What got in the way?
              <select value={cause} onChange={(e) => explain(e.target.value)}>
                {[
                  'Not specified',
                  'Too much work',
                  'Unexpected commitment',
                  'Low energy',
                  'Distractions',
                  'Harder than expected',
                ].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          )}
          <button
            className="primary"
            onClick={() => {
              commit([{ ...day, end: Date.now(), reason: cause, carried: outstanding }])
              popup('')
            }}
          >
            {ar ? 'إنهاء يوم الدراسة' : 'End study day'}
          </button>
        </Dialog>
      )}
      {dialog === 'finish' && timer && (
        <Dialog title={timer.title} close={() => popup('')}>
          <p>Active time · {pretty(Math.round((timer.minutes! * 60 - remaining(timer)) / 60))}</p>
          <button className="primary" onClick={() => finish(false)}>
            Save time & finish
          </button>
          {target && ['task', 'goal'].includes(target.kind) && timer.parent && (
            <button className="outline" onClick={() => finish(true)}>
              Finish and count one {target.kind === 'goal' ? 'unit' : 'task'}
            </button>
          )}
          <button onClick={reset}>Discard session</button>
        </Dialog>
      )}
      {dialog === 'break' && (
        <Dialog title="Take a break?" close={() => popup('')}>
          <button
            className="primary"
            onClick={() => {
              start(undefined, breakMins, 'break')
              popup('')
            }}
          >
            Start {breakMins} min break
          </button>
          <button onClick={() => popup('')}>Skip for now</button>
        </Dialog>
      )}
      {dialog === 'scenarios' && (
        <Dialog title="Compare plans" close={() => popup('')}>
          <React.Suspense fallback={null}>
            <Plans items={items} budget={budget} />
          </React.Suspense>
          <p>Intensive · find {pretty(schedule.demand - schedule.spent)} more free time today.</p>
          <p>
            Balanced · redistribute about {pretty(Math.ceil((schedule.demand - schedule.spent) / 3))} a day
            for three days, if deadlines allow.
          </p>
          <p>
            Exam first · reserve{' '}
            {pretty(schedule.jobs.filter((j) => j.item.mod === 'university').reduce((s, j) => s + j.cost, 0))}{' '}
            for university work and review daily minimums.
          </p>
          <small>These estimates have not changed your plan.</small>
          <button className="primary" onClick={() => go('Goals')}>
            Review goals
          </button>
        </Dialog>
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  )
}
const root = createRoot(document.getElementById('root')!)
initialize()
  .then(() => root.render(<App />))
  .catch(() => {
    if (phone) native('ready')
    root.render(
      <div className="app">
        <div className="card stack">
          <h2>Local records unavailable</h2>
          <p>
            RUSTYDAY could not open the protected profile. The original data has been kept. Unlock your device
            and retry.
          </p>
          <button className="primary" onClick={() => location.reload()}>
            Retry
          </button>
        </div>
      </div>,
    )
  })

import {overview} from './overview'
import { cloud } from './cloud'
// Native hosts supply UUIDs, time and decrypted records. No service, file or network bindings.
import {
  plan,
  make,
  completeItems,
  formatTime,
  minute,
  midnight,
  unlocked,
  parseCapture,
  forecast,
  pretty,
  cap,
  type Item,
  type DB,
} from './engine'
import { on } from './flags'
import { permitted, breakLength } from './domain'
import { routine, rhythm } from './adapt'
import { stopClock } from './daybook'
import { assessWake } from './boundary'
import { dailyReview } from './daily'
import { project } from './projection'

interface Input {
  now: number
  seed: string
  action: string
  value?: string
  page?: number
  sample?: { restricted?: boolean; time?: number; idle?: number; movement?: boolean; charging?: boolean }
  prefs: {
    owner?: string
    kinds?: string[]
    lastWake?: number
    reportAr?: boolean
    ar?: boolean
    briefAr?: boolean
    alarms?: boolean
    platform: string
  }
}
export function step(db: DB, req: Input) {
  const { now, action, value = '', prefs } = req
  const flags: Record<string, boolean> = Object.create(null)
  for (const key in db) {
    const row = db[key]
    if (row.kind === 'flag' && !row.del) flags[row.title] = !!row.done
  }
  const types = new Set(['day', 'session', 'timer', 'task', 'log', 'event', 'goal', 'review', 'notice'])
  const enabled = (name: string) => on(name, flags)
  const ar = !!prefs.ar
  const ui = (en: string, arabic: string) => (ar ? arabic : en)
  const blockedRuntime =
    !enabled('feature.dashboard') ||
    !enabled('feature.planning') ||
    (prefs.platform === 'android'
      ? !enabled('feature.android')
      : !enabled('feature.desktop') ||
        !enabled('feature.desktop.tray') ||
        (enabled('feature.observation.app_usage') && enabled('integration.windows')))
  if (blockedRuntime) return { handoff: true }
  const visible = () =>
    Object.values(db).filter(
      (i) =>
        types.has(i.kind) &&
        permitted(i, flags) &&
        (i.kind !== 'task' || enabled('module.tasks')) &&
        (i.kind !== 'goal' || enabled('module.goals')) &&
        (i.kind !== 'timer' || enabled('feature.focus.pomodoro')) &&
        (i.kind !== 'review' || enabled('feature.revision')),
    )
  const opt = (k: string, n: number) => Number(db['pref:' + k]?.value ?? n)
  const base = cap(opt('focus', 50), 1, 180),
    rest = cap(opt('rest', 10), 1, 60),
    budget = cap(opt('budget', 360), 15, 1200)
  const state = (items = visible()) => {
    const day = items.filter((i) => i.kind === 'day').sort((a, b) => b.start! - a.start!)[0]
    const anchor = day && !day.end ? day.start! : midnight(now)
    const ready =
      day && !day.end && enabled('module.sleep.morning_routine') ? anchor + (day.minutes ?? 60) * minute : 0
    const focus = enabled('feature.focus.experiments') ? rhythm(items, base).minutes : base
    const schedule = plan(items, flags, Math.floor(now / minute) * minute, budget, focus, rest, anchor, ready)
    const tasks = items.filter(
      (i) => i.kind === 'task' && (!i.start || i.start <= now) && (!i.done || i.doneAt! >= anchor),
    )
    const goals = items
      .filter((i) => i.kind === 'goal' && !i.done)
      .sort((a, b) => (a.due || Infinity) - (b.due || Infinity))
    const timer = items.find((i) => i.kind === 'timer' && i.id === 'timer')
    const next = schedule.blocks.find((b) => b.type === 'work' && b.item?.kind !== 'timer')?.item
    const left = timer
      ? Math.max(0, timer.end ? Math.ceil((timer.end - now) / 1000) : timer.remaining || 0)
      : focus * 60
    return { items, day, anchor, focus, schedule, tasks, goals, timer, next, left }
  }
  let s = state(),
    message = '',
    preview = ''
  const showTasks = enabled('module.tasks.checklist') && enabled('feature.dashboard.checklist')
  const showGoals = enabled('module.goals') && enabled('feature.dashboard.goal_progress')
  const showClock = enabled('feature.focus.pomodoro') && (!!s.timer || enabled('feature.dashboard.timer'))
  const changes: Item[] = []
  const add = (...items: Item[]) => changes.push(...items)
  const locked = (i: Item) =>
    enabled('module.goals.dependencies') &&
    s.goals.some((g) => (g.id === i.id || g.id === i.goal || i.also?.includes(g.id)) && !unlocked(g, s.items))
  if(action==='editRoute' && ['Goals','Schedule','Checklist'].includes(value))return {handoff:true,route:value}
  if(['Goals','Schedule','Checklist','goalInfo','taskInfo'].includes(action)){
    const panel=overview(action,value,s,now,ar,enabled,locked)
    if(panel)return {panel}
    return {handoff:true,route:action==='goalInfo'?'Goals':action==='taskInfo'?'Checklist':action}
  }
  const check = (task: Item) => {
    if (!task.done && locked(task)) {
      message = ui('Complete the prerequisites first.', 'خلّص المتطلبات الأول.')
      return
    }
    add(...completeItems(task, s.items, now, enabled('module.tasks.recurrence')))
    if (!task.done && enabled('feature.notifications.dismissal'))
      for (const n of s.items)
        if (n.kind === 'notice' && n.parent === task.id && !n.done) add({ ...n, done: true, doneAt: now })
  }
  const { timer, day, left } = s
  let signal = ''
  const estimate =
    prefs.platform === 'android' && enabled('module.sleep.wake_detection') && enabled('integration.android')
  if (estimate && req.sample) {
    const sample = req.sample,
      time = sample.time || 0
    const recent = time > now - 16 * 60 * minute && time <= now
    if (sample.restricted)
      signal = ui(
        'Usage Access is off. Use the wake button or open Settings.',
        'صلاحية الاستخدام مقفولة. سجّل صحيانك يدوي أو افتح الإعدادات.',
      )
    else if (!recent)
      signal = ui(
        'No recent ten-minute unlock with activity. You can start manually.',
        'مفيش استخدام متواصل لعشر دقايق. تقدر تبدأ يدوي.',
      )
    else {
      signal =
        ui('Phone estimate · ', 'تقدير الموبايل · ') +
        formatTime(time) +
        ui(' · Unlocked time can include idle time.', ' · ممكن الوقت يشمل فترات خمول.')
      if (
        action === 'refresh' &&
        time > Math.max(prefs.lastWake || 0, day?.start || 0, day?.end || 0) &&
        !db['day:' + time]
      ) {
        const habit = routine(s.items, opt('prep', 60))
        const bound = assessWake(
          s.items,
          day,
          time,
          sample.idle || 0,
          habit.typical || 16,
          enabled('module.sleep.corrections'),
        )
        // Keep the existing confirmation flow for uncertain signals, possible naps and corrections.
        if (
          bound.decision === 'ask' ||
          bound.decision === 'correct' ||
          (bound.decision === 'nap' && enabled('module.sleep.nap_detection'))
        )
          return { handoff: true }
        if (bound.decision === 'day') {
          if (timer || s.items.some((i) => i.kind === 'day' && !i.end && i !== day)) return { handoff: true }
          if (day && !day.end)
            add({
              ...day,
              end: bound.end,
              carried: s.tasks.filter((i) => !i.done).length,
              reason: 'Inferred boundary',
            })
          add(
            make('day', 'Study day', {
              id: 'day:' + time,
              mod: 'sleep',
              wakeSample: time,
              start: time,
              at: now,
              planned: Math.min(budget, s.schedule.demand),
              minutes: enabled('module.sleep.morning_routine') ? habit.prep : opt('prep', 60),
              reason: sample.movement
                ? 'Phone movement and activity'
                : sample.charging
                  ? 'Phone activity while charging'
                  : 'Phone activity',
            }),
          )
        }
      }
    }
  }
  if (action === 'check' && showTasks) {
    const t = s.tasks.find((t) => t.id === value)
    if (t) check(t)
  }
  if (action === 'record' && showGoals) {
    const g = s.goals.find((t) => t.id === value)
    if (g && !locked(g)) {
      const remaining = forecast(g, s.items, now).left
      if (remaining > 0)
        add(
          make('log', g.title, {
            mod: g.mod,
            at: now,
            unit: g.unit,
            goal: g.id,
            origin: g.origin,
            feature: g.feature,
            amount: Math.min(1, remaining),
          }),
        )
    }
  }
  if (action === 'dismiss' && enabled('feature.notifications.dismissal')) {
    const n = s.items.find((i) => i.id === value && i.kind === 'notice')
    if (n) add({ ...n, done: true, doneAt: now })
  }
  if (
    enabled('module.sleep') &&
    day &&
    !day.end &&
    !enabled('feature.planning.evening_review') &&
    action === 'day'
  ) {
    return {
      panel: {
        title: ui('End study day?', 'ننهي اليوم؟'),
        body: ui('Deadlines stay fixed.', 'المواعيد ثابتة.'),
        options: [
          {
            label: ui('End day', 'إنهاء اليوم'),
            action: 'closeDay',
            value: JSON.stringify([day.id, day.rev, day.changeId]) + '|0',
          },
        ],
      },
    }
  }
  if (action === 'details' && enabled('module.sleep')) return { handoff: true, route: 'day' }
  if (
    enabled('module.sleep') &&
    ((action === 'day' && day && !day.end) ||
      [
        'week',
        'dates',
        'wakeOptions',
        'correctDay',
        'napOptions',
        'logNap',
        'endOptions',
        'closeDay',
      ].includes(action))
  ) {
    const review = dailyReview(
      s.items,
      day,
      now,
      action,
      value,
      ar,
      !!prefs.reportAr,
      enabled('module.sleep.corrections'),
    )
    if (review.panel) return { panel: review.panel }
    if (review.change) add(review.change)
    message = review.message || ''
  }
  if (action === 'day' && enabled('module.sleep') && (!day || day.end)) {
    add(
      make('day', 'Study day', {
        start: now,
        mod: 'sleep',
        planned: Math.min(budget, s.schedule.demand),
        minutes: enabled('module.sleep.morning_routine')
          ? routine(s.items, opt('prep', 60)).prep
          : opt('prep', 60),
      }),
    )
  }
  const approved = action === 'approve' ? (JSON.parse(value) as { at: number; text: string }) : undefined
  const reviewedAt = approved?.at ?? now
  if (approved && (!Number.isFinite(reviewedAt) || now - reviewedAt > 15 * minute || reviewedAt > now))
    message = ui('Preview expired. Review the entry again.', 'راجع الإضافة تاني.')
  else if (
    (action === 'capture' || action === 'save' || action === 'approve') &&
    enabled('module.tasks.quick_capture') &&
    value.trim()
  ) {
    const input = (approved?.text ?? value).trim().slice(0, 180)
    const item = parseCapture(input, reviewedAt) || make('task', input, { minutes: 25 })
    if (item.travel && !enabled('module.schedule.travel_buffers'))
      message = ui('Enable travel buffers first.', 'فعّل وقت المواصلات الأول.')
    else if (!enabled('module.' + item.mod)) message = ui('Enable this area first.', 'فعّل القسم الأول.')
    else {
      const label =
        item.kind === 'event'
          ? new Date(item.start!).toDateString() +
            ' · ' +
            formatTime(item.start!) +
            ' – ' +
            formatTime(item.end!)
          : pretty(item.minutes || 25)
      if (action === 'capture') preview = item.title + '\n' + label
      else add({ ...item, at: now, priority: 2 })
      if (action === 'capture' && item.kind === 'event') {
        if (item.travel)
          preview += '\n' + item.travel + ui(' min travel each way', ' دقيقة مواصلات لكل اتجاه')
        if (enabled('feature.planning.reflow')) {
          const updated = state([...s.items, item])
          const moved = s.schedule.blocks.filter(
            (b) =>
              b.type === 'work' &&
              b.item?.kind !== 'timer' &&
              !updated.schedule.blocks.some((c) => c.item?.id === b.item?.id && c.start === b.start),
          )
          const first = moved[0]
          if (first) {
            const newSlot = updated.schedule.blocks.find((b) => b.item?.id === first.item?.id)
            preview +=
              '\n' +
              moved.length +
              ui(' blocks affected', ' فترات هتتأثر') +
              '\n' +
              first.label.slice(0, 40) +
              ' · ' +
              formatTime(first.start) +
              ' → ' +
              (newSlot ? formatTime(newSlot.start) : ui('deferred', 'اتأجلت'))
          }
          if (updated.schedule.alerts.length) preview += '\n' + updated.schedule.alerts[0]
          preview += '\n' + ui('Deadlines and minimums stay fixed.', 'المواعيد والحد الأدنى ثابتين.')
        }
      }
    }
  }
  const canUndo = enabled('feature.planning.undo') && enabled('module.tasks.quick_capture')
  const captured = (item: Item) =>
    ['task', 'event'].includes(item.kind) &&
    !!item.captureId &&
    item.captureId === item.changeId &&
    !item.done &&
    now >= item.at &&
    now - item.at < 15 * minute
  if (action === 'undo' && canUndo) {
    const last = s.items.find((i) => captured(i) && i.captureId === value)
    if (last && !s.items.some((i) => i.parent === last.id)) add({ ...last, del: true })
    else message = ui('This entry changed or is already in use.', 'العنصر اتغيّر أو مرتبط بحاجة تانية.')
  }
  if (
    action === 'extend' &&
    timer &&
    timer.phase === 'work' &&
    left > 0 &&
    enabled('feature.focus.extensions') &&
    (timer.extensions || 0) < 3
  ) {
    const end = (timer.end || now + left * 1000) + 5 * minute
    if (s.schedule.blocks.some((b) => b.type === 'event' && b.start < end && b.end > now))
      message = ui('An appointment or travel blocks this extension.', 'في معاد أو مواصلات بتمنع التمديد.')
    else
      add({
        ...timer,
        minutes: (timer.minutes || s.focus) + 5,
        extensions: (timer.extensions || 0) + 1,
        end: timer.end ? end : undefined,
        remaining: left + 300,
      })
  }
  let breakOffer = 0
  if (
    (action === 'timer' || action === 'focusItem' || action === 'break') &&
    showClock &&
    !(timer && action === 'break')
  ) {
    if (!timer) {
      const target =
        action === 'break'
          ? undefined
          : action === 'focusItem'
            ? s.tasks.find((i) => i.id === value && !i.done)
            : s.next
      const length =
        action === 'break'
          ? cap(Number(value) || rest, 1, 60)
          : action === 'focusItem'
            ? Math.min(target?.minutes || s.focus, s.focus)
            : s.focus
      const end = now + length * minute
      const reserved = s.schedule.blocks.find((b) => b.type === 'event' && b.start < end && b.end > now)
      if (reserved) message = ui('Time reserved for ', 'الوقت محجوز لـ ') + reserved.label
      else if (target && locked(target)) message = ui('Prerequisites pending', 'لسه فيه متطلبات')
      else if (target || action !== 'focusItem') {
        const t = make(
          'timer',
          action === 'break' ? ui('Break', 'راحة') : target?.title || ui('Open focus', 'تركيز مفتوح'),
        )
        const mod = target?.mod || ['tasks', 'schedule', 'sleep'].find((k) => enabled('module.' + k))
        if (!mod) return { handoff: true }
        add({
          ...t,
          id: 'timer',
          runId: t.id,
          at: now,
          start: now,
          runningSince: now,
          spans: [],
          end,
          minutes: length,
          phase: action === 'break' ? 'break' : 'work',
          parent: target?.id,
          mod,
          feature: target?.feature,
          origin: target?.origin,
        })
      }
    } else if (!left) {
      /* Review below, never toggle an elapsed clock. */
    } else if (
      !timer.end &&
      s.schedule.blocks.some((b) => b.type === 'event' && b.start < now + left * 1000 && b.end > now)
    )
      message = ui('A fixed event overlaps this session.', 'فيه معاد ثابت في نفس الوقت.')
    else
      add({
        ...timer,
        spans: timer.runId ? stopClock(timer, now) : undefined,
        runningSince: timer.end ? undefined : now,
        remaining: left,
        end: timer.end ? undefined : now + left * 1000,
      })
  }
  if (
    timer &&
    (action === 'finish' || (action === 'timer' && !left) || action === 'saveTime' || action === 'creditTime')
  ) {
    const token = timer.runId || String(timer.start || timer.at)
    const target = s.items.find((t) => t.id === timer.parent)
    const work = timer.phase === 'work'
    const dur = Math.max(0, Math.round(((timer.minutes || s.focus) * 60 - left) / 60))
    const canMark = !!(
      work &&
      target &&
      !target.done &&
      !locked(target) &&
      (target.kind === 'task' || (target.kind === 'goal' && forecast(target, s.items, now).left > 0))
    )
    if (action === 'finish' || action === 'timer') {
      const title = timer.title + ' · ' + pretty(dur)
      const save = work ? ui('Save time', 'احفظ الوقت') : ui('End break', 'إنهاء الراحة')
      const credit = !canMark
        ? ''
        : target?.kind === 'task'
          ? ui('Save and complete task', 'احفظ وخلّص المهمة')
          : ui('Save and count one unit', 'احفظ واحسب وحدة')
      return { review: { token, title, save, credit } }
    }
    if (token !== value || (action === 'creditTime' && !canMark))
      message = ui('Session changed. Review again.', 'الجلسة اتغيّرت. راجعها تاني.')
    else {
      const mark = action === 'creditTime'
      add({ ...timer, del: true })
      if (work && dur > 0)
        add(
          make('session', timer.title, {
            at: now,
            id: 'session:' + token,
            spans: timer.runId ? stopClock(timer, now) : undefined,
            start: timer.start,
            parent: target?.id,
            mod: timer.mod,
            feature: timer.feature,
            origin: timer.origin,
            goal: target?.kind === 'goal' ? target.id : target?.goal,
            amount: mark ? 1 : 0,
            minutes: dur,
            day: day?.id,
          }),
        )
      if (mark && target?.kind === 'task') check(target)
      if (mark && target?.kind === 'goal')
        add(
          make('log', target.title, {
            at: now,
            id: 'session-credit:' + token,
            goal: target.id,
            mod: target.mod,
            feature: target.feature,
            origin: target.origin,
            unit: target.unit,
            amount: Math.min(1, forecast(target, s.items, now).left),
          }),
        )
      if (work)
        breakOffer = enabled('feature.focus.break_adjustment') ? breakLength(rest, dur, s.focus) : rest
    }
  }
  if (action === 'scenarios' && enabled('module.goals.scenarios')) {
    const plans = project(
      [...s.items, ...Object.values(db).filter((i) => !i.del && i.kind === 'pref')],
      budget,
      now,
      flags,
    )
    const comparison = plans.map((p, index) => {
      const late = p.rows.filter((r) => !r.finish || r.finish > r.due || r.missed > 0 || r.f.missed.length)
      const first = late[0]
      const name = ar ? ['متوازن', 'الامتحان الأول', 'مكثّف'][index] : p.label
      const cause = !first
        ? ui('All targets fit', 'كل الأهداف مناسبة')
        : first.blocked
          ? ui('Prerequisite pending', 'فيه متطلب ناقص')
          : first.missed || first.f.missed.length
            ? ui('Daily minimum missed', 'الحد الأدنى اليومي مش متحقق')
            : !first.finish
              ? ui('Not enough time within 120 days', 'الوقت مش كفاية خلال ١٢٠ يوم')
              : ui('Finishes after cutoff', 'هيخلص بعد الموعد')
      const reason = first ? first.g.title.slice(0, 44) + ' · ' + cause : cause
      const line =
        name +
        '  ·  ' +
        p.capacity +
        ui(' min/day', ' دقيقة يوميًا') +
        '  ·  ' +
        p.risk +
        ui(' at risk', ' في خطر') +
        '\n' +
        reason
      return { label: p.label, capacity: p.capacity, risk: p.risk, reason, line }
    })
    const explanation =
      (comparison.every((p) => p.risk > 0)
        ? ui('No option meets every target. ', 'ولا اختيار يحقق كل الأهداف. ')
        : '') + ui('Deadlines are unchanged.', 'المواعيد متغيرتش.')
    return { comparison, report: comparison.map((p) => p.line).join('\n\n') + '\n\n' + explanation }
  }
  for (const i of changes) {
    const rev = Math.max(now, (db[i.id]?.rev || 0) + 1, i.rev)
    const changeId = crypto.randomUUID()
    db[i.id] = i.del
      ? { id: i.id, title: '', kind: i.kind, mod: i.mod, at: i.at, del: true, rev, changeId }
      : {
          ...i,
          rev,
          changeId,
          ...((action === 'save' || action === 'approve') && canUndo ? { captureId: changeId } : {}),
        }
  }
  if (changes.length) s = state()
  const complete = s.tasks.filter((t) => t.done).length
  const goalRows = showGoals
    ? s.goals
        .map((g) => ({ g, f: forecast(g, s.items, now, enabled('feature.planning.estimates'), s.anchor) }))
        .filter((r) => r.f.left > 0)
    : []
  const slot = Math.min(Math.max(0, req.page || 0), Math.max(0, Math.ceil(s.tasks.length / 8) - 1))
  const next = s.next?.title || ''
  const alerts = enabled('feature.notifications')
  const showBrief =
    enabled('feature.dashboard.ai_briefing') &&
    enabled('module.assistant.proactive_planning') &&
    enabled('feature.planning.daily_briefing')
  const deadlines =
    alerts && prefs.alarms
      ? s.items
          .filter((i) => !i.done)
          .map((i) =>
            i.kind === 'event' && i.start && enabled('module.schedule')
              ? i.start - (enabled('module.schedule.travel_buffers') ? i.travel || 0 : 0) * minute
              : i.kind === 'task'
                ? i.due || 0
                : 0,
          )
          .filter((t) => t > now && t - now <= 7 * 24 * 60 * minute)
          .sort((a, b) => a - b)
          .slice(0, 64)
      : []
  const recent = canUndo ? s.items.filter(captured).sort((a, b) => b.at - a.at)[0] : undefined
  const view = {
    signal,
    sections: [
      'Today',
      ...(enabled('module.tasks') ? ['Checklist'] : []),
      ...(enabled('module.schedule') ? ['Schedule'] : []),
      ...(enabled('module.goals') ? ['Goals'] : []),
      ...(enabled('feature.revision') ? ['Revision'] : []),
      'Areas',
      'Insights',
      ...(enabled('module.assistant') ? ['Assistant'] : []),
      'Settings',
    ],
    undo: recent?.captureId || '',
    undoTitle: recent?.title || '',
    extend: !!(
      s.timer &&
      s.timer.phase === 'work' &&
      s.left > 0 &&
      (s.timer.extensions || 0) < 3 &&
      enabled('feature.focus.extensions')
    ),
    week: enabled('module.sleep'),
    compare: enabled('module.goals.scenarios'),
    ar,
    arabic: ar,
    nativeToday: true,
    summaryAt: now,
    focus: showClock,
    showTasks,
    wake: enabled('module.sleep'),
    awake: !!s.day && !s.day.end,
    stats:
      (ar ? s.schedule.used + ' دقيقة تركيز' : pretty(s.schedule.used) + ' focused') +
      '   ·   ' +
      complete +
      ' / ' +
      s.tasks.length +
      ' ' +
      ui('tasks', 'مهام'),
    brief: !showBrief
      ? ''
      : prefs.briefAr
        ? next
          ? 'خطوتك الجاية · ' + next
          : 'جاهز تخطط لباقي اليوم؟'
        : next
          ? 'Next up · ' + next
          : 'Ready to plan your day?',
    warning: s.schedule.alerts[0] || '',
    capture: enabled('module.tasks.quick_capture'),
    schedule: enabled('module.schedule'),
    ratio: complete / (s.tasks.length || 1),
    plan: enabled('module.schedule.timeline')
      ? s.schedule.blocks
          .filter((b) => b.end > now && b.item?.kind !== 'timer')
          .slice(0, 9)
          .map((b) => ({ time: formatTime(b.start), title: b.label, end: formatTime(b.end), kind: b.type }))
      : [],
    name: s.timer?.title || next || ui('Open focus', 'تركيز مفتوح'),
    end: s.timer?.end || 0,
    left: s.left,
    running: !!s.timer,
    tasks: showTasks
      ? s.tasks.slice(slot * 8, slot * 8 + 8).map((i) => ({ title: i.title, done: !!i.done, id: i.id }))
      : [],
    page: slot,
    pages: Math.ceil(s.tasks.length / 8),
    goals: goalRows.slice(0, 5).map(({ g, f }) => ({
      id: g.id,
      name: g.title,
      unit: g.unit || 'unit',
      fraction: f.fraction,
      blocked: locked(g),
      units: f.units,
    })),
    notices: alerts
      ? s.items
          .filter(
            (i) =>
              i.kind === 'notice' &&
              !i.done &&
              i.at <= now &&
              s.items.some((t) => t.id === i.parent && !t.done),
          )
          .slice(0, 4)
          .map((i) => ({ title: i.title, id: i.id, dismiss: enabled('feature.notifications.dismissal') }))
      : [],
    breakOffer,
    notify: alerts && !enabled('feature.notifications.quiet_contexts'),
    alarm: enabled('feature.android.active_timer') && alerts,
    deadlines: deadlines.join(','),
    quick: enabled('module.tasks.quick_capture'),
    widget: enabled('feature.android.home_widgets') ? s.timer?.title || next : '',
    message,
    preview,
    approval: preview ? JSON.stringify({ at: now, text: value }) : undefined,
  }
  return { view, update: changes.length ? JSON.stringify(db) : undefined }
}

export function dispatch(raw: string, parameters: string) {
  const req = JSON.parse(parameters) as Input
  if (req.action === 'cloudIndex' || req.action === 'cloudMerge')
    return JSON.stringify(
      cloud(JSON.parse(raw || '{}'), req.prefs, req.action === 'cloudMerge' ? req.value : undefined),
    )
  let n = 0
  // Private runtime only. Host seed is a fresh random UUID for every operation.
  if (typeof crypto === 'undefined')
    Object.defineProperty(globalThis, 'crypto', { value: {}, configurable: true })
  const mock = (globalThis as any).crypto
  if (!mock.randomUUID || mock.rustyLocal) {
    mock.rustyLocal = true
    mock.randomUUID = () => req.seed + '-' + ++n
  }
  return JSON.stringify(step(JSON.parse(raw || '{}'), req))
}
;(globalThis as any).rustyDayStep = dispatch

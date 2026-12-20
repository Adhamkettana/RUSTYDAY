import {
  type Item,
  type Flags,
  minute,
  hour,
  midnight,
  plusDay,
  forecast,
  unlocked,
  earned,
  cap,
} from './engine'
import { on } from './flags'

/** Build free intervals in local wall-clock days. Overlapping reservations count only once. */
export function intervals(start: number, end: number, events: Item[]) {
  let cursor = start
  const slots: { start: number; end: number }[] = []
  const reservations = events
    .filter((e) => e.start && e.end && !e.done && !e.del)
    .map((e) => {
      const pad = (e.travel || 0) * minute
      return { start: e.start! - pad, end: e.end! + pad }
    })
    .filter((e) => e.start < end && e.end > start)
    .sort((a, b) => a.start - b.start)
  for (const e of reservations) {
    if (cursor < e.start) slots.push({ start: cursor, end: e.start })
    cursor = Math.max(cursor, e.end)
  }
  if (cursor < end) slots.push({ start: cursor, end })
  return slots
}
export function project(items: Item[], budget: number, now: number, flags: Flags = {}, horizon = 120) {
  const live = items.filter((t) => !t.del)
  const baseline = (k: string, n: number) => Number(live.find((i) => i.id === 'pref:' + k)?.value ?? n)
  const focus = cap(baseline('focus', 50), 1, 180),
    rest = cap(baseline('rest', 10), 1, 60)
  const today = midnight(now)
  const days = live.filter((t) => t.kind === 'day' && t.start).sort((a, b) => b.start! - a.start!)
  const day = days.find((d) => !d.end)
  const anchor = day?.start || today
  const first = day ? Math.max(now, anchor + (day.minutes || 0) * minute) : now
  const nextStart = day && plusDay(anchor) > first ? plusDay(anchor) : plusDay(today)
  const events = live.filter((t) => t.kind === 'event' || (t.kind === 'timer' && t.end && t.end > now))
  const reservations = on('module.schedule.travel_buffers', flags)
    ? events
    : events.map((e) => ({ ...e, travel: 0 }))
  const used = live
    .filter((t) => t.kind === 'session' && t.at >= anchor)
    .reduce((n, t) => n + (t.minutes || 0), 0)
  const timer = events.find((t) => t.kind === 'timer' && t.phase === 'work')
  const goals = live.filter((i) => i.kind === 'goal')
  const stats = goals
    .filter((g) => !g.done)
    .map((g) => {
      const cfg =
        g.mod === 'courses' && !on('module.courses.minimums', flags)
          ? { ...g, min: 0, minimumMode: 'units' }
          : g
      const f = forecast(cfg, live, now, on('feature.planning.estimates', flags), anchor)
      return { g, f, due: plusDay(g.due || plusDay(now, horizon), -(g.buffer || 0)) }
    })
    .filter((r) => r.f.left > 0 || r.f.missed.length)
  const other = live.filter(
    (i) => !i.done && (i.kind === 'task' || i.kind === 'review') && i.id !== timer?.parent,
  )
  const span = Math.min(180, Math.max(1, horizon))
  const slots = Array.from({ length: span }, (_, d) => {
    const start = d ? plusDay(nextStart, d - 1) + (day?.minutes || 0) * minute : first
    const end = plusDay(nextStart, d)
    return intervals(start, end, reservations)
  })
  return ['Balanced', 'Exam first', 'Intensive'].map((label, index) => {
    const capacity = index === 2 ? Math.min(1200, Math.ceil(budget * 1.25)) : budget
    const rows = stats.map((r) => ({
      ...r,
      remaining: r.f.left * r.f.cost,
      finish: 0,
      today: 0,
      missed: 0,
      blocked: false,
    }))
    const tasks = other
      .map((t) => ({ t, left: t.minutes || 25 }))
      .sort((a, b) => (a.t.due || Infinity) - (b.t.due || Infinity))
    const counts = new Map(goals.map((g) => [g.id, earned(g, live)]))
    const loads: number[] = []
    for (let d = 0; d < span; d++) {
      const free = slots[d]
      let time = free[0]?.start || 0,
        slot = 0,
        streak = 0
      const allowance = d
        ? capacity
        : Math.max(0, capacity - used - (timer ? Math.ceil((timer.end! - now) / minute) : 0))
      let available = allowance
      function consume(request: number, after = 0) {
        let rem = Math.ceil(request),
          done = 0,
          end = 0
        if (time < after) return { done, end }
        while (rem > 0 && available > 0 && slot < free.length) {
          const window = free[slot]
          if (window.end - time < minute) {
            slot++
            time = free[slot]?.start || 0
            streak = 0
            continue
          }
          if (streak >= focus) {
            time += rest * minute
            streak = 0
            continue
          }
          const take = Math.min(Math.floor((window.end - time) / minute), focus - streak, rem, available)
          if (take <= 0) break
          time += take * minute
          end = time
          rem -= take
          available -= take
          done += take
          streak += take
        }
        return { done, end }
      }
      const next = plusDay(nextStart, d)
      const ranked = rows
        .filter((r) => r.remaining > 0)
        .sort((a, b) => {
          const weight = (r: typeof a) =>
            (index === 1 && r.g.mod === 'university' ? 1e6 : 0) +
            (r.g.priority || 2) * 3 +
            r.remaining / Math.max(1, (r.due - (free[0]?.start || next)) / hour)
          return weight(b) - weight(a) || a.due - b.due
        })
      const assign = (row: (typeof rows)[number], qty: number) => {
        if (!row.remaining) return 0
        row.blocked = on('module.goals.dependencies', flags) && !unlocked(row.g, goals, counts)
        if (row.blocked) return 0
        const result = consume(Math.min(row.remaining, qty))
        row.remaining = Math.max(0, row.remaining - result.done)
        if (!d) row.today += result.done
        counts.set(row.g.id, (row.g.total || 1) - Math.ceil(row.remaining / row.f.cost))
        if (!row.remaining) row.finish = result.end
        return result.done
      }
      for (const r of ranked) {
        const min = Math.min(r.remaining, Math.max(0, r.f.minimum - (d ? 0 : r.f.today)) * r.f.cost)
        if (min && assign(r, min) < min && !r.blocked) r.missed++
      }
      for (const job of tasks) {
        if (!job.left || (job.t.kind === 'review' && job.t.due! >= next) || job.t.start! >= next) continue
        job.left -= consume(job.left).done
      }
      // Share remaining minutes by deadline pressure. A newly completed prerequisite may unlock another goal.
      for (let pass = 0; pass <= ranked.length && available > 0; pass++) {
        let before = available
        for (const r of ranked) {
          const daysLeft = Math.max(1, Math.ceil((r.due - (time || next)) / (24 * hour)))
          const requested = index === 0 && pass === 0 ? Math.ceil(r.remaining / daysLeft) : r.remaining
          assign(r, requested)
        }
        if (before === available) break
      }
      loads.push(allowance - available)
      if (rows.every((r) => !r.remaining)) break
    }
    const risk = rows.filter((r) => !r.finish || r.finish > r.due || r.f.missed.length || r.missed > 0)
    return { label, capacity, rows, loads, risk: risk.length }
  })
}

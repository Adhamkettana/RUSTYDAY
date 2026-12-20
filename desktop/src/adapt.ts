import { type Item, cap, minute, hour, plusDay, midnight, localDate, pretty } from './engine'
function median(list: number[]) {
  const sorted = list.slice().sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)]
}
export function routine(items: Item[], baseline: number) {
  const days = items
    .filter((t) => t.kind === 'day' && t.start && t.end)
    .sort((a, b) => b.start! - a.start!)
    .slice(0, 12)
  const sessions = items.filter((t) => t.kind === 'session')
  const delays = days
    .map((d) => sessions.filter((s) => s.at >= d.start! && s.at < d.end!).sort((a, b) => a.at - b.at)[0])
    .map((s, i) =>
      s ? Math.round(((s.start || s.at - (s.minutes || 0) * minute) - days[i].start!) / minute) : -1,
    )
    .filter((n) => n >= 0 && n <= 180)
  const wakeHours = days.map((d) => Math.round((d.end! - d.start!) / hour)).filter((n) => n >= 5 && n <= 24)
  const prep =
    delays.length >= 3
      ? cap(Math.round(median(delays) / 5) * 5, Math.max(0, baseline - 15), baseline + 15)
      : baseline
  const typical = wakeHours.length >= 3 ? median(wakeHours) : 0
  return { prep, typical, count: delays.length }
}
export function rhythm(items: Item[], normal: number) {
  const history = items
    .filter((t) => t.kind === 'session' && t.minutes && t.minutes >= 5)
    .sort((a, b) => b.at - a.at)
    .slice(0, 15)
  const done = history.filter((s) => s.amount)
  const estimate =
    done.length >= 4
      ? cap(Math.round(median(done.map((s) => s.minutes!)) / 5) * 5, Math.max(5, normal - 5), normal + 5)
      : normal
  return { minutes: estimate, observations: done.length }
}
export function weekly(items: Item[], mod: string, now: number) {
  const logs = items.filter((t) => t.kind === 'log' && t.mod === mod)
  const dates = new Set(logs.map((i) => localDate(i.at)))
  let streak = 0,
    day = dates.has(localDate(now)) ? now : plusDay(now, -1)
  while (dates.has(localDate(day))) {
    streak++
    day = plusDay(day, -1)
  }
  const week = logs.filter((t) => t.at >= plusDay(midnight(now), -6))
  const group: Record<string, number> = {}
  for (const t of week) {
    const k = t.unit || 'Records'
    group[k] = (group[k] || 0) + (t.amount || 0)
  }
  const budget = (group['Income'] || 0) - (group['Expenses'] || 0)
  const sessions = items.filter(
    (t) => t.kind === 'session' && t.mod === mod && t.at >= plusDay(midnight(now), -6),
  )
  return {
    streak,
    week: week.length,
    group,
    budget,
    focus: pretty(sessions.reduce((n, s) => n + (s.minutes || 0), 0)),
  }
}

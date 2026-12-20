import { hour, minute, type Item } from './engine'
import { totals } from './daybook'
import { recovery } from './domain'
export function assessWake(
  items: Item[],
  day: Item | undefined,
  at: number,
  gap: number,
  typical: number,
  correct: boolean,
) {
  const off = at - 10 * minute - gap
  const open = day?.start && !day.end ? day.start : 0
  // The phone already verified an uninterrupted ten-minute window. Sleep duration
  // distinguishes subsequent wakes from naps, not the user's first day.
  let decision: string = !day && at > 0 ? 'day' : recovery(day, at, gap, typical)
  let last = open
  if (open)
    for (const t of items) {
      if (t.del) continue
      const when =
        t.kind === 'session'
          ? t.at
          : t.kind === 'task'
            ? t.doneAt
            : t.kind === 'timer' && t.phase === 'work'
              ? Math.min(at, t.end || 0)
              : 0
      if (when && when <= at) last = Math.max(last, when)
    }
  const history = correct
    ? items
        .filter(
          (d) =>
            d.kind === 'day' &&
            d.wakeSample &&
            d.start! >= d.wakeSample + 30 * minute &&
            d.start! <= d.wakeSample + 6 * hour,
        )
        .slice(-12)
    : []
  const h = new Date(at).getHours()
  const similar = history.filter((d) => Math.abs(new Date(d.wakeSample!).getHours() - h) <= 1).length
  if (decision === 'day' && ((open && last > off) || similar >= 2 || (!gap && !!day))) decision = 'ask'
  const replace =
    correct &&
    !!day?.wakeSample &&
    !!open &&
    open === day.wakeSample &&
    last === open &&
    off >= open &&
    off - open < 90 * minute &&
    gap >= 45 * minute &&
    at - open <= 6 * hour
  return {
    decision: replace ? 'correct' : decision,
    similar,
    off,
    end: Math.min(at, Math.max(open + minute, off, last + 1)),
  }
}
export function daySummary(day: Item, items: Item[]) {
  const { focused, done } = totals(items, day.start!, day.end!)
  return { focused, done }
}

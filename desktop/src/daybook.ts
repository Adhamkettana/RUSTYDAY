import type { Item } from './engine'
const minute = 60000
export type Span = [number, number]
export function stopClock(timer: Item, now: number): Span[] {
  const spans = timer.spans || []
  const start = timer.runningSince ?? timer.start
  const stop = Math.min(timer.end || 0, now)
  return start && stop > start ? [...spans, [start, stop]] : spans
}
export function workInRange(item: Item, from: number, until: number) {
  if (item.kind !== 'session' || item.del) return 0
  if (!item.spans?.length) return item.at >= from && item.at < until ? item.minutes || 0 : 0
  let ms = 0
  for (const [a, b] of item.spans) ms += Math.max(0, Math.min(b, until) - Math.max(a, from))
  return ms / minute
}
export function totals(items: Item[], from: number, until: number) {
  let done = 0,
    focus = 0,
    units = 0
  for (const i of items) {
    if (i.del) continue
    if (i.kind === 'task' && i.done && i.doneAt && i.doneAt >= from && i.doneAt < until) done++
    if (i.kind === 'log' && i.goal && i.at >= from && i.at < until) units += i.amount || 0
    focus += workInRange(i, from, until)
  }
  return { done, focused: Math.round(focus), units }
}
export function conflictingDay(day: Item, items: Item[]) {
  return (
    !!day.start &&
    !day.del &&
    items.some(
      (i) =>
        i.kind === 'day' &&
        i.id !== day.id &&
        !i.del &&
        !!i.start &&
        i.start < (day.end || Infinity) &&
        (i.end || Infinity) > day.start!,
    )
  )
}
export function recoveryBudget(days: Item[], capacity: number) {
  const recent = days
    .filter(
      (x) =>
        x.kind === 'day' &&
        !x.del &&
        x.end &&
        x.planned &&
        x.reason &&
        ['Low energy', 'Too much work', 'Harder than expected'].includes(x.reason),
    )
    .sort((a, b) => b.end! - a.end!)
    .slice(0, 4)
  if (recent.length < 2) return capacity
  return Math.min(capacity, Math.max(15, Math.round((capacity * 0.85) / 5) * 5))
}

import { workInRange, type Span } from './daybook'
import { on } from './flags'
export const minute = 60000,
  hour = minute * 60
export const uid = () => crypto.randomUUID()
export type Kind =
  | 'task'
  | 'goal'
  | 'event'
  | 'log'
  | 'review'
  | 'session'
  | 'day'
  | 'flag'
  | 'memo'
  | 'message'
  | 'request'
  | 'pref'
  | 'timer'
  | 'activity'
  | 'resource'
  | 'notice'
  | 'audit'
  | 'signal'
export type Item = {
  id: string
  kind: Kind
  title: string
  mod: string
  at: number
  rev: number
  changeId?: string
  del?: boolean
  done?: boolean
  doneAt?: number
  minutes?: number
  due?: number
  start?: number
  end?: number
  priority?: number
  goal?: string
  parent?: string
  total?: number
  min?: number
  amount?: number
  unit?: string
  value?: string
  repeat?: string
  notes?: string
  score?: number
  step?: number
  travel?: number
  captureId?: string
  pin?: boolean
  phase?: string
  remaining?: number
  day?: string
  wakeSample?: number
  planned?: number
  carried?: number
  runId?: string
  runningSince?: number
  spans?: Span[]
  provider?: string
  expires?: number
  depends?: string
  gates?: { id: string; percent: number }[]
  also?: string[]
  mode?: 'all' | 'any'
  override?: boolean
  percent?: number
  outline?: string[]
  criteria?: string[]
  checked?: string[]
  minimumMode?: string
  buffer?: number
  feature?: string
  origin?: string
  url?: string
  restricted?: boolean
  share?: boolean
  history?: number[]
  difficulty?: number
  speed?: number
  practice?: number
  extensions?: number
  reason?: string
}
export type DB = Record<string, Item>
export type Flags = Record<string, boolean>
export const make = (kind: Kind, title: string, fields: Partial<Item> = {}): Item => ({
  id: uid(),
  kind,
  title,
  mod: 'tasks',
  at: Date.now(),
  rev: Date.now(),
  ...fields,
})
export function merge(a: DB, b: DB) {
  const out = { ...a }
  for (const [id, item] of Object.entries(b))
    if (
      !out[id] ||
      item.rev > out[id].rev ||
      (item.rev === out[id].rev && JSON.stringify(item) > JSON.stringify(out[id]))
    )
      out[id] = item
  return out
}
const shortDay =
  typeof Intl === 'undefined'
    ? undefined
    : new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' })
export const formatTime = (n: number) => {
  const d = new Date(n)
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')
}
export const fmtDay = (n: number) => (Number.isFinite(n) ? (shortDay?.format(n) ?? localDate(n)) : '—')
export function localDate(t: number, withTime = false) {
  const d = new Date(t)
  return new Date(t - d.getTimezoneOffset() * minute).toISOString().slice(0, withTime ? 16 : 10)
}
export const midnight = (t: number) => new Date(t).setHours(0, 0, 0, 0)
export function plusDay(t: number, n = 1) {
  let d = new Date(t)
  return d.setDate(d.getDate() + n)
}
export function pretty(n: number) {
  n = Math.round(n)
  return n >= 60 ? Math.floor(n / 60) + 'h' + (n % 60 ? ' ' + (n % 60) + 'm' : '') : Math.max(0, n) + 'm'
}
export const unitsLabel = (n: number, unit = 'units') =>
  String(n) +
  ' ' +
  (n === 1 &&
  /^(units|lectures|lessons|sections|chapters|exercises|videos|minutes|pages|modules)$/i.test(unit)
    ? unit.slice(0, -1)
    : unit)
export const cap = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(x, hi))
export function earned(item: Item, items: Item[]) {
  return (
    (item.amount || 0) +
    items.filter((t) => t.kind === 'log' && t.goal === item.id).reduce((a, t) => a + (t.amount || 0), 0)
  )
}
export function prerequisites(g: Item) {
  return [...(g.depends ? [{ id: g.depends, percent: g.percent || 100 }] : []), ...(g.gates || [])].filter(
    (v, i, a) => i === a.findIndex((y) => v.id === y.id),
  )
}
export function cycle(goal: Item, goals: Item[]) {
  const lookup = new Map([...goals, goal].map((g) => [g.id, g]))
  const path = new Set<string>(),
    checked = new Set<string>()
  const visit = (id: string): boolean => {
    if (path.has(id)) return true
    if (checked.has(id)) return false
    const g = lookup.get(id)
    if (!g) return false
    path.add(id)
    if (prerequisites(g).some((edge) => visit(edge.id))) return true
    path.delete(id)
    checked.add(id)
    return false
  }
  return visit(goal.id)
}
export function unlocked(goal: Item, items: Item[], counts?: Map<string, number>) {
  const gates = prerequisites(goal)
  if (!gates.length || goal.override) return true
  const pass = ({ id, percent }: { id: string; percent: number }) => {
    const dep = items.find((t) => t.id === id && t.kind === 'goal' && !t.del)
    if (!dep) return false
    if (dep.done) return true
    const n = counts?.get(id) ?? earned(dep, items)
    return (
      n * 100 >= percent * (dep.total || 1) &&
      (percent < 100 || !dep.criteria?.some((c) => !dep.checked?.includes(c)))
    )
  }
  return goal.mode === 'any' ? gates.some(pass) : gates.every(pass)
}
export function completeItems(t: Item, items: Item[], now: number, recur: boolean) {
  const list: Item[] = [{ ...t, done: !t.done, doneAt: t.done ? undefined : now }]
  if (t.done) {
    for (const c of items.filter(
      (i) => i.parent === t.id && (i.kind === 'log' || (i.kind === 'task' && !i.done)),
    ))
      list.push({ ...c, del: true })
    return list
  }
  for (const id of new Set([t.goal, ...(t.also || [])])) {
    const g = items.find((i) => i.kind === 'goal' && i.id === id && !i.done && !i.del)
    if (!g) continue
    const amount = Math.min(id === t.goal ? t.amount || 1 : 1, Math.max(0, (g.total || 1) - earned(g, items)))
    if (amount > 0)
      list.push(
        make('log', t.title, {
          id: 'credit:' + t.id + ':' + id,
          at: now,
          mod: g.mod,
          goal: id,
          parent: t.id,
          origin: t.origin,
          feature: t.feature,
          unit: g.unit,
          amount,
        }),
      )
  }
  if (recur && t.repeat && t.repeat !== 'none') {
    const n = t.repeat === 'weekly' ? 7 : 1
    const start = plusDay(midnight(now), n)
    list.push({
      ...t,
      id: t.id.split('~next~')[0] + '~next~' + localDate(start),
      parent: t.id,
      at: now,
      start,
      due: t.due ? plusDay(t.due, n) : undefined,
    })
  }
  return list
}
export function estimate(item: Item, items: Item[], learn = true) {
  const raw = cap(
    Math.ceil(((item.minutes || 50) * (item.difficulty || 1)) / (item.speed || 1) + (item.practice || 0)),
    1,
    2880,
  )
  if (!learn) return raw
  const recent = items
    .filter((t) => t.kind === 'session' && t.goal === item.id && t.amount && t.minutes)
    .sort((a, b) => b.at - a.at)
    .slice(0, 8)
  if (!recent.length) return raw
  const samples = recent.map((t) => cap(t.minutes! / t.amount!, raw * 0.4, raw * 3)).sort((a, b) => a - b)
  return Math.round(
    (samples[Math.floor(samples.length / 2)] * samples.length + raw * 2) / (samples.length + 2),
  )
}
export function forecast(g: Item, items: Item[], now: number, learn = true, since = midnight(now)) {
  const count = earned(g, items),
    left = Math.max(0, (g.total || 1) - count)
  const today = items
    .filter((t) => t.kind === 'log' && t.goal === g.id && t.at >= since)
    .reduce((s, t) => s + (t.amount || 0), 0)
  const days = g.due
    ? Math.max(1, Math.round((midnight(g.due) - midnight(now)) / (24 * hour)) + 1 - (g.buffer || 0))
    : 0
  const pace = Math.max(0, Math.ceil((left + today) / (days || Math.max(1, left))) - today)
  const cost = estimate(g, items, learn)
  const minimum =
    g.minimumMode === 'time'
      ? Math.ceil((g.min || 0) / cost)
      : g.minimumMode === 'percentage'
        ? Math.ceil(((g.total || 1) * (g.min || 0)) / 100)
        : g.minimumMode === 'adaptive'
          ? pace + today
          : g.min || 0
  const units = Math.min(left, Math.max(0, minimum - today, pace))
  const missed = (g.criteria || []).filter((c) => !g.checked?.includes(c))
  const history = items.filter(
    (t) => t.kind === 'log' && t.goal === g.id && t.at >= plusDay(midnight(now), -6),
  )
  const span = history.length
    ? 1 + Math.round((midnight(now) - midnight(Math.min(...history.map((x) => x.at)))) / (24 * hour))
    : 0
  const measured = span >= 3 ? history.reduce((s, x) => s + (x.amount || 0), 0) / span : 0
  const speed = measured || Math.max(1, Math.ceil((left + today) / (days || Math.max(1, left))), minimum)
  return {
    count,
    left,
    days,
    today,
    units,
    cost,
    minimum,
    missed,
    measured,
    minutes: Math.ceil(cost * units),
    fraction: cap(count / (g.total || 1), 0, 1),
    end: plusDay(now, Math.max(0, Math.ceil(left / speed) - 1)),
  }
}
export type Block = {
  start: number
  end: number
  label: string
  type: 'event' | 'work' | 'break' | 'prep'
  item?: Item
  late?: boolean
}
export function plan(
  items: Item[],
  flags: Flags,
  now: number,
  budget: number,
  focus = 50,
  rest = 10,
  dayStart = midnight(now),
  ready = 0,
) {
  const blocks: Block[] = [],
    alerts: string[] = [],
    enabled = (key: string) => on(key, flags)
  const active = items.filter(
    (x) =>
      !x.del &&
      (!x.feature || enabled(x.feature)) &&
      (!x.origin || enabled('integration.' + x.origin)) &&
      enabled('module.' + x.mod) &&
      (x.kind !== 'goal' || enabled('module.goals')) &&
      (x.kind !== 'task' || enabled('module.tasks')),
  )
  const goals = active.filter((x) => x.kind === 'goal' && !x.done)
  const timer = active.find((x) => x.kind === 'timer' && x.end && x.end > now)
  const from = Math.ceil(now / minute) * minute,
    until = from + 24 * hour
  let at = from
  if (ready > at) {
    blocks.push({ start: at, end: ready, label: 'Getting ready', type: 'prep' })
    at = ready
  }
  const events = active
    .filter(
      (e) =>
        e.kind === 'event' &&
        !e.done &&
        e.start &&
        e.end &&
        e.end + (enabled('module.schedule.travel_buffers') ? e.travel || 0 : 0) * minute > now &&
        e.start - (enabled('module.schedule.travel_buffers') ? e.travel || 0 : 0) * minute < until,
    )
    .sort((a, b) => a.start! - b.start!)
  for (const e of events) {
    const pad = (enabled('module.schedule.travel_buffers') ? e.travel || 0 : 0) * minute,
      start = e.start! - pad,
      end = e.end! + pad
    if (blocks.some((b) => b.end > start && b.start < end))
      alerts.push(e.title + ' overlaps another commitment or preparation time.')
    blocks.push({ start, end, label: e.title, type: 'event', item: e })
  }
  if (timer) {
    if (
      events.some(
        (e) =>
          e.start! - (enabled('module.schedule.travel_buffers') ? e.travel || 0 : 0) * minute < timer.end!,
      )
    )
      alerts.push('The running timer overlaps a fixed commitment.')
    blocks.push({
      start: from,
      end: timer.end!,
      label: timer.title,
      type: timer.phase === 'break' ? 'break' : 'work',
      item: timer,
    })
    at = Math.max(at, timer.end! + (timer.phase === 'break' ? 0 : rest * minute))
  }
  const fixed = blocks.filter((b) => b.type === 'event').sort((a, b) => a.start - b.start)
  const used = Math.round(active.reduce((n, t) => n + workInRange(t, dayStart, now + 1), 0))
  const available = Math.max(
    0,
    budget - used - (timer?.phase === 'work' ? Math.ceil((timer.end! - now) / minute) : 0),
  )
  const jobs: { item: Item; cost: number; label: string; score: number }[] = []
  for (const t of active) {
    if (!enabled('feature.planning')) break
    if (t.done || timer?.parent === t.id) continue
    if (t.kind === 'task' || (t.kind === 'review' && enabled('feature.revision') && (t.due || 0) < until)) {
      if (t.start && t.start >= until) continue
      if (t.goal && enabled('module.goals.dependencies')) {
        const parent = goals.find((g) => g.id === t.goal)
        if (parent && !unlocked(parent, active)) continue
      }
      jobs.push({ item: t, cost: t.minutes || 25, label: t.title, score: 0 })
    }
  }
  for (const g of goals) {
    if (!enabled('feature.planning')) break
    const f = forecast(
      g.mod === 'courses' && !enabled('module.courses.minimums') ? { ...g, min: 0, minimumMode: 'units' } : g,
      active,
      now,
      enabled('feature.planning.estimates'),
      dayStart,
    )
    if (!f.left) continue
    if (enabled('module.goals.dependencies') && !unlocked(g, active)) {
      alerts.push(g.title + ' is waiting for its prerequisite.')
      continue
    }
    if (timer?.parent === g.id) continue
    if (f.units) {
      const protect = enabled('feature.planning.exam_minimums')
        ? Math.min(f.units, Math.max(0, f.minimum - f.today))
        : 0
      for (const [qty, min] of [
        [protect, 1],
        [f.units - protect, 0],
      ]) {
        if (qty)
          jobs.push({
            item: g,
            cost: Math.ceil(qty * f.cost),
            label: g.title + ' · ' + unitsLabel(qty, g.unit),
            score: min * 100000,
          })
      }
    }
  }
  const energy = enabled('module.wellness.energy')
    ? active
        .filter(
          (t) => t.kind === 'log' && t.mod === 'wellness' && t.unit === 'Energy / 5' && t.at >= dayStart,
        )
        .sort((a, b) => b.at - a.at)[0]?.amount
    : undefined
  const priority = (j: (typeof jobs)[number]) =>
    j.score +
    ((energy ?? 3) - 3) * ((j.item.difficulty || 1) - 1) * 24 +
    (j.item.priority || 2) * 12 +
    (j.item.mod === 'university' ? 12 : 0) +
    (j.item.due ? 1000 / (Math.max(0, (j.item.due - now) / hour) + 1) : 0)
  if (enabled('feature.planning.prioritization'))
    jobs.sort(
      (a, b) =>
        priority(b) - priority(a) ||
        (a.item.due || Infinity) - (b.item.due || Infinity) ||
        a.item.at - b.item.at,
    )
  let demand = 0,
    spent = 0,
    streak = 0
  function place() {
    for (const b of fixed)
      if (at >= b.start && at < b.end) {
        at = b.end
        streak = 0
      }
    return Math.max(0, Math.floor(((fixed.find((b) => b.start > at)?.start || until) - at) / minute))
  }
  // Choose a ready job first. Future tasks must not consume free time before their start.
  const waiting = [...jobs]
  while (waiting.length) {
    place()
    let index = waiting.findIndex((j) => (j.item.start || 0) <= at)
    if (index < 0) index = waiting.reduce((a, j, i) => (j.item.start! < waiting[a].item.start! ? i : a), 0)
    const [j] = waiting.splice(index, 1)
    demand += j.cost
    let remain = j.cost
    if (j.item.start) at = Math.max(at, j.item.start)
    while (remain > 0 && spent < available && at < until) {
      let gap = place()
      if (at >= until) break
      if (!gap) {
        at += minute
        continue
      }
      if (streak >= focus) {
        if (gap >= rest && rest)
          blocks.push({ start: at, end: at + rest * minute, type: 'break', label: 'Break' })
        at += Math.min(rest, gap) * minute
        streak = 0
        continue
      }
      const take = Math.min(focus - streak, remain, available - spent, gap)
      if (take <= 0) break
      const end = at + take * minute,
        late = !!j.item.due && end > j.item.due
      blocks.push({ start: at, end, type: 'work', label: j.label, item: j.item, late })
      if (late) alerts.push(j.item.title + ' will run past its deadline.')
      spent += take
      streak += take
      remain -= take
      at = end
    }
    if (remain && j.score) alerts.push('Daily minimum at risk for ' + j.item.title + '.')
  }
  if (demand > spent)
    alerts.push(pretty(demand - spent) + ' of work still needs a slot. No deadlines have changed.')
  return {
    blocks: blocks.sort((a, b) => a.start - b.start),
    alerts: [...new Set(alerts)],
    demand,
    spent,
    used,
    available,
    jobs,
  }
}
export function parseCapture(text: string, now = Date.now()): Item | null {
  const normalized = text
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632))
    .replace(/(\d+)\s*(?:ونص|و نص)(?=\s|$)/g, '$1:30')
    .replace(/(\d+)\s*(?:وربع|و ربع)(?=\s|$)/g, '$1:15')
    .replace(/(?:بالليل|بليل|مساءً?|بعد الضهر|بعد الظهر)(?=\s|$)/g, 'م')
    .replace(/(?:الصبح|صباحاً?|الصباح)(?=\s|$)/g, 'ص')
    .replace(/\s+/g, ' ')
    .trim()
  const r = normalized.match(
    /(?:^|\s)(?:from |من (?:الساعة )?|الساعة )?(\d{1,2})(?::(\d\d))?\s*(am|pm|ص|م)?\s*(?:[-–]|to|until|لحد(?: الساعة)?|لغاية|لـ|إلى|الى)\s*(\d{1,2})(?::(\d\d))?\s*(am|pm|ص|م)?(?=\s|$)/i,
  )
  if (r) {
    const hh = (h: string, s: string) => (s ? (Number(h) % 12) + (/pm|م/i.test(s) ? 12 : 0) : Number(h))
    if ((r[3] && (+r[1] < 1 || +r[1] > 12)) || (r[6] && (+r[4] < 1 || +r[4] > 12))) return null
    const last = hh(r[4], r[6])
    let first = hh(r[1], r[3])
    if (!r[3] && r[6] && +r[1] >= 1 && +r[1] <= 12) {
      const a = +r[1] % 12
      const gap = (n: number) => (last * 60 + Number(r[5] || 0) - n * 60 - Number(r[2] || 0) + 1440) % 1440
      first = gap(a) <= gap(a + 12) ? a : a + 12
    }
    if (first > 23 || last > 23 || Number(r[2]) > 59 || Number(r[5]) > 59) return null
    const offset = /day after tomorrow|بعد بكر[هة]/i.test(text) ? 2 : /tomorrow|بكره|بكرة/i.test(text) ? 1 : 0
    const start = new Date(plusDay(now, offset)).setHours(first, +(r[2] || 0), 0, 0)
    let end = new Date(start).setHours(last, +(r[5] || 0), 0, 0)
    if (end <= start) end = plusDay(end)
    const travelMatch = normalized.match(
      /(?:^|\s)(?:travel|commute|مشوار|مواصلات|طريق)\s+(\d{1,3})\s*(?:minutes?|mins?|دقيقة|دقايق)(?=\s|$)/i,
    )
    const travel = travelMatch ? +travelMatch[1] : 0
    if (travel > 240) return null
    return make(
      'event',
      (travelMatch ? normalized.replace(travelMatch[0], '') : normalized)
        .replace(r[0], '')
        .replace(/day after tomorrow|بعد بكر[هة]|tomorrow|today|بكره|بكرة|النهارده|النهاردة/gi, '')
        .trim() || 'Commitment',
      { mod: 'schedule', start, end, travel: travel || undefined },
    )
  }
  const durations = normalized.match(/(?:^|\s)(نص ساعة|ربع ساعة|ساعة ونص|ساعتين|ساعة)(?=\s|$)/)
  if (durations && !/\d+\s*ساعة/.test(normalized)) {
    const minutes = (
      { 'نص ساعة': 30, 'ربع ساعة': 15, 'ساعة ونص': 90, ساعتين: 120, ساعة: 60 } as Record<string, number>
    )[durations[1]]
    return make('task', normalized.replace(durations[0], '').trim() || 'Focus', { minutes })
  }
  const m = normalized.match(/(\d+)\s*(min(?:ute)?s?|دقيقة|دقايق|ساعة|hours?)/i)
  if (!m) return null
  return make('task', normalized.replace(m[0], '').trim() || 'Focus', {
    minutes: cap(+m[1] * (/hour|ساعة/i.test(m[2]) ? 60 : 1), 1, 1440),
  })
}

import { unlocked } from './engine'
import {
  type Item,
  type Flags,
  cap,
  forecast,
  make,
  minute,
  hour,
  plusDay,
  midnight,
  localDate,
  earned,
} from './engine'
import { on } from './flags'
export type Template = [string, Item['kind'], string, number?, string?]
export const forms: Record<string, Template[]> = {
  university: [
    ['subjects', 'goal', 'lectures'],
    ['exam_planning', 'goal', 'topics'],
    ['assignments', 'task', 'assignments', 60],
    ['revision', 'review', 'revision', 25],
  ],
  courses: [
    ['manual_entry', 'goal', 'lessons'],
    ['outline_import', 'goal', 'sections'],
    ['url_import', 'goal', 'lessons'],
  ],
  projects: [
    ['milestones', 'goal', 'deliverables'],
    ['work_sessions', 'task', 'work sessions', 50],
  ],
  fitness: [
    ['workouts', 'event', 'Workout', 45],
    ['recovery', 'event', 'Recovery', 20],
    ['progress', 'log', 'Training minutes', 30],
  ],
  nutrition: [
    ['meals', 'event', 'Meal', 30],
    ['hydration', 'log', 'Water ml', 250],
    ['calories', 'log', 'Calories', 100],
  ],
  religion: [
    ['prayer_times', 'event', 'Prayer', 15, 'daily'],
    ['quran', 'goal', 'pages'],
    ['habits', 'task', 'routines', 10, 'daily'],
  ],
  leisure: [
    ['gaming', 'event', 'Gaming', 60],
    ['movies', 'event', 'Movie', 120],
    ['free_time', 'event', 'Free time', 30],
  ],
  social: [
    ['outings', 'event', 'Outing', 90],
    ['relationships', 'task', 'Check in', 15, 'weekly'],
    ['travel', 'event', 'Travel', 60],
  ],
  finance: [
    ['expenses', 'log', 'Expenses'],
    ['budgets', 'log', 'Weekly budget'],
    ['savings', 'goal', 'saved'],
  ],
  habits: [
    ['routines', 'task', 'Routine', 10, 'daily'],
    ['reminders', 'event', 'Habit reminder', 10, 'daily'],
  ],
  wellness: [
    ['mood', 'log', 'Mood / 5', 3],
    ['stress', 'log', 'Stress / 5', 3],
    ['energy', 'log', 'Energy / 5', 3],
  ],
  reading: [
    ['books', 'goal', 'chapters'],
    ['targets', 'goal', 'pages'],
    ['progress', 'log', 'Pages', 10],
  ],
  career: [
    ['applications', 'task', 'Application', 40],
    ['skills', 'goal', 'skills'],
    ['interviews', 'event', 'Interview', 60],
  ],
  wellbeing: [
    ['screen_time', 'log', 'Screen minutes', 15],
    ['review', 'review', 'Digital wellbeing', 10],
  ],
  knowledge: [
    ['notes', 'resource', 'Note'],
    ['links', 'resource', 'Link'],
  ],
}
export function template(area: string, form: Template, now = Date.now()) {
  const [key, kind, unit, cost = 1, repeat] = form
  const start = Math.ceil((now + minute) / (15 * minute)) * 15 * minute
  const patch: Partial<Item> = { mod: area, feature: 'module.' + area + '.' + key, unit, repeat }
  if (kind === 'log') Object.assign(patch, { amount: cost })
  if (kind === 'event')
    Object.assign(patch, { start, end: start + cost * minute, travel: key === 'outings' ? 15 : 0 })
  if (kind === 'goal')
    Object.assign(patch, {
      total: 10,
      min: 1,
      minutes: 50,
      amount: 0,
      buffer: key === 'exam_planning' ? 2 : 0,
      due: plusDay(start, 14),
    })
  if (kind === 'task' || kind === 'review')
    Object.assign(patch, { minutes: cost, due: kind === 'review' ? now : undefined })
  return make(kind, kind === 'log' || kind === 'event' ? unit : '', patch)
}
export function duplicate(a: Item, b: Item) {
  const norm = (s?: string) => s?.trim().toLocaleLowerCase().replace(/\/+$/, '')
  return (
    a.id !== b.id &&
    b.kind === 'resource' &&
    ((!!a.url && norm(a.url) === norm(b.url)) || norm(a.title) === norm(b.title))
  )
}
export function validURL(s: string) {
  try {
    const u = new URL(s)
    return u.protocol === 'https:' && !u.username && !u.password && s.length < 2049
  } catch {
    return false
  }
}
export function rating(t: Item, score: number, now: number, spaced: boolean) {
  const prior = t.history || []
  const hits = prior.slice(-3).filter((n) => n >= 70).length
  const step = !spaced
    ? 1
    : score < 40
      ? 0
      : score < 70
        ? 1
        : Math.min(365, Math.round((t.step || 1) * (score < 90 ? 3 : 7) * (1 + hits / 10)))
  return {
    ...t,
    history: [...prior, score].slice(-20),
    step,
    score: score < 40 ? 0 : score < 70 ? 1 : score < 90 ? 2 : 3,
    due: step ? plusDay(now, step) : now + 15 * minute,
  }
}
export function roadmap(goals: Item[], items: Item[], now: number) {
  return goals.map((g) => {
    const f = forecast(g, items, now)
    const prev = goals.find((t) => t.id === g.depends)
    const waiting = !unlocked(g, [...goals, ...items.filter((i) => i.kind !== 'goal')])
    const deadline = plusDay(g.due || now, -(g.buffer || 0))
    return {
      g,
      f,
      prev,
      waiting,
      deadline,
      marks: [0.25, 0.5, 0.75, 1].map((part) => ({
        at: Math.round(now + Math.max(0, deadline - now) * part),
        qty: Math.ceil(f.count + f.left * part),
      })),
    }
  })
}
export function scenarios(goals: Item[], items: Item[], now: number, budget: number) {
  const plan = goals
    .filter((g) => !g.done)
    .map((g) => ({ g, f: forecast(g, items, now) }))
    .filter(({ f }) => f.left > 0)
  return ['Balanced', 'Exam first', 'Intensive'].map((label, i) => {
    const capacity = i === 2 ? Math.min(1200, Math.ceil(budget * 1.25)) : budget
    const base = plan.map(({ f }) => Math.min(f.left, f.minimum) * f.cost)
    const minutes = base.reduce((a, b) => a + b, 0)
    const weights = plan.map(
      ({ f, g }) => ((f.left * f.cost) / Math.max(1, f.days)) * (g.mod === 'university' && i === 1 ? 3 : 1),
    )
    const sum = weights.reduce((a, b) => a + b, 0)
    const rows = plan.map(({ g, f }, j) => {
      const daily = Math.min(f.left * f.cost, base[j] + (Math.max(0, capacity - minutes) * weights[j]) / sum)
      const days = Math.ceil((f.left * f.cost) / Math.max(1, daily))
      return { g, daily: Math.round(daily), end: plusDay(now, days - 1) }
    })
    return { label, capacity, short: Math.max(0, minutes - capacity), rows }
  })
}
export function recovery(day: Item | undefined, unlock: number, idle: number, typical: number) {
  if (!unlock || idle < 20 * minute || (day && unlock <= (day.end || day.start || 0))) return 'skip'
  if (day && !day.end) {
    const span = unlock - day.start!
    if (idle < 3 * hour && span < Math.max(18, typical + 2) * hour) return 'nap'
    if (span < Math.max(10, typical - 3) * hour || idle < 3 * hour) return 'ask'
  }
  return idle >= 3 * hour ? 'day' : 'ask'
}
export function trend(items: Item[], area: string, unit: string, now: number) {
  const list = items.filter((t) => t.mod === area && t.unit === unit && t.kind === 'log')
  return Array.from({ length: 7 }, (_, i) => {
    const t = plusDay(midnight(now), i - 6)
    const samples = list.filter((x) => x.at >= t && x.at < plusDay(t))
    const total = samples.reduce((s, x) => s + (x.amount || 0), 0)
    return {
      label: localDate(t).slice(5),
      v: area === 'wellness' ? total / Math.max(1, samples.length) : total,
    }
  })
}
export function permitted(i: Item, flags: Flags) {
  return (
    !i.del &&
    on('module.' + i.mod, flags) &&
    (!i.feature || on(i.feature, flags)) &&
    (!i.origin || on('integration.' + i.origin, flags))
  )
}
export function contextFor(memos: Item[], flags: Flags, now: number) {
  return on('feature.memory.pinning', flags) && on('module.assistant.memory', flags)
    ? memos
        .filter(
          (m) =>
            m.kind === 'memo' &&
            permitted(m, flags) &&
            m.pin &&
            !m.restricted &&
            (!m.origin || on('integration.' + m.origin + '.ai_context', flags)) &&
            (!m.expires || m.expires > now) &&
            (!m.phase || on('feature.memory.' + m.phase, flags)),
        )
        .slice(0, 20)
        .map((m) => m.title)
        .join('\n')
    : ''
}
export function eligibleRoute(
  services: string[],
  choice: string,
  priority: string[],
  latency: (name: string) => number,
  learn: boolean,
) {
  const rank = (p: string) => (priority.includes(p) ? priority.indexOf(p) : priority.length)
  const ordered = [...services].sort((a, b) =>
    learn ? latency(a) - latency(b) || rank(a) - rank(b) : rank(a) - rank(b),
  )
  return choice === 'auto'
    ? ordered
    : [choice, ...ordered.filter((p) => p !== choice)].filter((p) => services.includes(p))
}
export function breakLength(rest: number, minutes: number, base: number) {
  return cap(rest + Math.floor(Math.max(0, minutes - base) / 5), rest, Math.min(rest + 5, 60))
}

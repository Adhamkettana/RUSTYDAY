import rows from './flags.json'
import capabilities from './capabilities.json'
export type Registry = (typeof rows)[number]
export const registry = new Map(rows.map((row) => [row.key, row]))
export const modules = rows.filter((r) => r.key.startsWith('module.') && !r.parent)
export const defaults: Record<string, boolean> = Object.fromEntries(
  rows.map((r) => [r.key, r.initial === 'On']),
)
for (const key of [
  'module.sleep',
  'module.sleep.morning_routine',
  'module.sleep.corrections',
  'module.assistant',
  'module.assistant.chat',
  'module.assistant.proactive_planning',
  'module.assistant.memory',
  'module.assistant.voice',
  'feature.planning',
  'feature.focus',
  'feature.revision',
  'feature.dashboard',
  'feature.desktop',
  'feature.android',
  'feature.memory',
  'feature.routing',
  'feature.notifications',
  'feature.voice',
  'feature.voice.push_to_talk',
  'feature.voice.local_speech',
  'feature.voice.cloud_speech',
  'feature.voice.interruptible_speech',
  'feature.voice.spoken_briefing',
]) {
  if (key in defaults) defaults[key] = true
}
for (const r of rows)
  if (
    ['feature.dashboard', 'feature.focus', 'feature.revision', 'feature.planning', 'feature.memory'].includes(
      r.parent,
    ) &&
    !['feature.focus.experiments'].includes(r.key)
  )
    defaults[r.key] = true
for (const k of [
  'feature.desktop.tray',
  'feature.desktop.launcher',
  'feature.desktop.quick_capture',
  'feature.android.home_widgets',
  'feature.android.active_timer',
  'feature.android.share_target',
  'feature.routing.manual',
  'feature.routing.priority',
  'feature.routing.fallback',
  'feature.notifications.sounds',
])
  defaults[k] = true
for (const row of rows)
  if (
    row.parent?.startsWith('module.') &&
    row.key.startsWith('module.') &&
    ![
      'wake_detection',
      'nap_detection',
      'computer_actions',
      'collaboration',
      'distraction_alerts',
      'selective_sync',
      'browser_progress',
    ].includes(row.key.split('.')[2])
  )
    defaults[row.key] = true
for (const k of [
  'feature.notifications.deduplication',
  'feature.notifications.dismissal',
  'feature.notifications.priorities',
  'feature.notifications.quick_actions',
  'feature.notifications.bundles',
  'feature.desktop.fullscreen_hide',
  'feature.focus.break_adjustment',
  'feature.routing.usage_metrics',
  'feature.routing.performance_learning',
])
  defaults[k] = true
const supported = new Set([...capabilities, ...modules.map((m) => m.key)])
export function on(k: string, flags: Record<string, boolean>): boolean {
  const r = registry.get(k)
  return !!(
    r &&
    supported.has(k) &&
    r.release !== 'Deferred' &&
    (flags[k] ?? defaults[k]) &&
    (!r.parent || on(r.parent, flags))
  )
}
export const nameOf = (k: string) => registry.get(k)?.name ?? k
export const metrics: Record<string, string[]> = {
  university: ['Lectures', 'Assignments', 'Revision minutes', 'Exam score'],
  courses: ['Lessons', 'Practice minutes', 'Units'],
  projects: ['Milestones', 'Work minutes'],
  fitness: ['Workouts', 'Steps', 'Training minutes', 'Recovery hours'],
  sleep: ['Hours slept', 'Nap minutes'],
  nutrition: ['Water ml', 'Calories', 'Meals'],
  religion: ['Prayers', 'Pages', 'Minutes'],
  leisure: ['Gaming minutes', 'Movie minutes', 'Free time'],
  social: ['Outings', 'Calls', 'Visits'],
  finance: ['Expenses', 'Income', 'Savings'],
  tasks: ['Tasks', 'Errands'],
  habits: ['Completions', 'Minutes'],
  wellness: ['Energy / 5', 'Mood / 5', 'Stress / 5'],
  reading: ['Pages', 'Chapters', 'Minutes'],
  career: ['Applications', 'Interviews', 'Practice hours'],
  wellbeing: ['Screen minutes', 'Distractions', 'Focus minutes'],
  knowledge: ['Notes', 'Links', 'Resources'],
  goals: ['Milestones', 'Targets'],
  schedule: ['Appointments', 'Travel minutes'],
  assistant: ['Check-ins', 'Ideas'],
}

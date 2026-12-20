import { test } from 'node:test'
import assert from 'node:assert/strict'
import { routine, rhythm, weekly } from '../src/adapt'
import { make, forecast, plan, minute, hour, plusDay } from '../src/engine'
const now = Date.now()
test('preparation starts at 60 and adapts within 15 minutes after three recorded days', () => {
  const logs = []
  for (let i = 1; i < 4; i++) {
    const start = plusDay(now, -i)
    logs.push(
      make('day', 'Day', { start, end: start + 15 * hour }),
      make('session', 'Study', { start: start + 95 * minute, at: start + 145 * minute, minutes: 50 }),
    )
  }
  assert.equal(routine([], 60).prep, 60)
  assert.equal(routine(logs, 60).prep, 75)
  assert.equal(routine(logs, 60).typical, 15)
})
test('focus experiment stays near the configured baseline', () => {
  const logs = Array.from({ length: 8 }, () => make('session', 'Class', { minutes: 95, amount: 1 }))
  assert.equal(rhythm(logs, 50).minutes, 55)
})
test('progress measured in minutes and percentage', () => {
  const course = make('goal', 'Lecture', {
    minutes: 30,
    total: 24,
    due: plusDay(now, 80),
    minimumMode: 'time',
    min: 75,
  })
  assert.equal(forecast(course, [], now).units, 3)
  assert.equal(forecast({ ...course, minimumMode: 'percentage', min: 25 }, [], now).units, 6)
})
test('criteria gate a downstream goal even after content ends', () => {
  const a = make('goal', 'First', { amount: 2, total: 2, criteria: ['Exam'] })
  const b = make('goal', 'Second', { depends: a.id, total: 3 })
  assert.equal(plan([a, b], {}, now, 300).jobs.length, 0)
  assert.equal(plan([{ ...a, checked: ['Exam'] }, b], {}, now, 300).jobs.length, 1)
})
test('weekly metrics, streaks and hidden areas', () => {
  const rows = [
    make('log', 'Income', { mod: 'finance', unit: 'Income', amount: 60 }),
    make('log', 'Budget', { mod: 'finance', unit: 'Expenses', amount: 35, at: plusDay(now, -1) }),
  ]
  const w = weekly(rows, 'finance', now)
  assert.equal(w.streak, 2)
  assert.equal(w.budget, 25)
  assert.equal(
    plan([make('goal', 'Hidden', { mod: 'courses', total: 5 })], { 'module.goals': false }, now, 300).demand,
    0,
  )
})
test('manual mode preserves fixed events only', () => {
  const s = plan(
    [make('task', 'Study'), make('event', 'Exam', { start: now + hour, end: now + 2 * hour })],
    { 'feature.planning': false },
    now,
    240,
  )
  assert.equal(s.blocks.length, 1)
  assert.equal(s.blocks[0].type, 'event')
})

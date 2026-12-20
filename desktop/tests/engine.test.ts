import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  make,
  merge,
  cycle,
  earned,
  estimate,
  forecast,
  plan,
  parseCapture,
  hour,
  minute,
  midnight,
  plusDay,
} from '../src/engine'
import { on, registry } from '../src/flags'
const now = new Date(2026, 11, 20, 14, 0).getTime()
const goal = make('goal', 'Course', { total: 10, minutes: 30, min: 2, mod: 'courses', due: plusDay(now, 4) })
const task = make('task', 'Study', { minutes: 90 })
test('registry has every key and disables nested features', () => {
  assert.equal(registry.size, 268)
  assert.equal(on('module.goals.forecasts', { 'module.goals': false, 'module.goals.forecasts': true }), false)
  assert.equal(on('future.materials', { 'future.materials': true }), false)
})
test('splits across event with buffers, never spends travel', () => {
  const e = make('event', 'Train', { start: now + hour, end: now + 2 * hour, travel: 15, mod: 'schedule' })
  const s = plan([task, e], {}, now, 300)
  assert.equal(s.spent, 90)
  assert.equal(s.blocks[0].end, now + 45 * minute)
  assert.equal(s.blocks.at(-1)?.start, now + 135 * minute)
})
test('conflicts remain visible', () => {
  const e = make('event', 'Exam', { start: now + hour, end: now + 2 * hour, mod: 'schedule' })
  assert.ok(plan([e, { ...e, id: 'dup' }], {}, now, 300).alerts.length)
})
test('50/10 rhythm and preparation', () => {
  const s = plan([task], {}, now, 100, 50, 10, now, now + hour)
  assert.deepEqual(
    s.blocks.map((b) => b.type),
    ['prep', 'work', 'break', 'work'],
  )
  assert.equal(s.blocks[3].start, now + 2 * hour)
})
test('calendar deadlines and rollover', () => {
  const s = plan([{ ...task, due: now + 15 * minute }], {}, now, 30)
  assert.equal(s.spent, 30)
  assert.equal(s.demand - s.spent, 60)
  assert.equal(s.alerts.length, 2)
  assert.equal(plan([task], { 'module.tasks': false }, now, 300).demand, 0)
})
test('course minimum and credit track active wake day', () => {
  const l = make('log', 'Study', { goal: goal.id, amount: 1, at: now })
  assert.equal(forecast(goal, [l], now).units, 1)
  assert.equal(forecast(goal, [l], now + 12 * hour, true, now).today, 1)
  assert.equal(earned(goal, [l]), 1)
  assert.equal(plan([task, goal], {}, now, 30).blocks[0].item?.id, goal.id)
})
test('no cycling prerequisites', () => {
  const b = { ...goal, id: 'b', depends: goal.id }
  assert.equal(cycle({ ...goal, depends: 'b' }, [b]), true)
  assert.equal(plan([b, goal], {}, now, 120).jobs.length, 1)
})
test('estimates respond only to completed units', () => {
  const s = make('session', 'focus', { minutes: 60, goal: goal.id, amount: 1 })
  assert.equal(estimate(goal, [s]), 40)
  assert.equal(estimate(goal, [{ ...s, amount: 0 }]), 30)
})
test('overnight Arabic and English capture', () => {
  const p = parseCapture('مشوار من ١١ م لحد ١ ص', now)!
  assert.equal(p.end! - p.start!, 120 * minute)
  assert.equal(parseCapture('Review 35 minutes')?.minutes, 35)
  assert.equal(parseCapture('Gym tomorrow 18:00–19:00', now)?.start, plusDay(now) + 4 * hour)
  assert.equal(parseCapture('Bad 26:00-19:00'), null)
})
test('tombstones win over older revisions', () => {
  const t = { ...task, rev: 5, del: true }
  assert.equal(merge({ a: t }, { a: task.rev > 5 ? { ...task, rev: 1 } : task }).a.del, true)
})
test('many random plans preserve protected blocks and stop within budget', () => {
  for (let i = 1; i <= 130; i++) {
    const event = make('event', 'Class', {
      start: now + i * minute,
      end: now + (i + 55) * minute,
      travel: i % 15,
    })
    const s = plan([task, event, goal], {}, now, 100)
    assert.ok(s.spent <= 100)
    for (let n = 1; n < s.blocks.length; n++) assert.ok(s.blocks[n].start >= s.blocks[n - 1].end)
  }
})

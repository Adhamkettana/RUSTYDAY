import { test } from 'node:test'
import assert from 'node:assert/strict'
import { make, minute, type DB } from '../src/engine'
import { step } from '../src/offline'

test('an outing previews moved exam work and preserves the course minimum on a tight day', () => {
  const now = new Date(2026, 1, 5, 9).getTime()
  const db: DB = {
    course: make('goal', 'JavaScript', {
      id: 'course',
      mod: 'courses',
      total: 12,
      unit: 'lessons',
      minutes: 20,
      min: 2,
      due: now + 20 * 1440 * minute,
    }),
    exam: make('goal', 'Networks', {
      id: 'exam',
      mod: 'university',
      total: 12,
      minutes: 30,
      priority: 5,
      due: now + 300 * minute,
    }),
    'pref:budget': make('pref', 'Budget', { id: 'pref:budget', value: '100' }),
  }
  const input = { now, seed: 'test', prefs: { platform: 'windows' } }
  const before = JSON.stringify(db)
  const preview = step(db, { ...input, action: 'capture', value: 'Visit 10:00-11:00 travel 20 min' })
  assert.equal(JSON.stringify(db), before)
  assert.match(preview.view!.preview, /blocks affected/)
  assert.match(preview.view!.preview, /Networks/)
  const result = step(db, { ...input, action: 'approve', value: preview.view!.approval })
  const course = result.view!.plan.find((b) => b.title.includes('JavaScript'))!
  assert.equal(course.time, '09:00')
  assert.equal(course.end, '09:40')
  const outing = result.view!.plan.find((b) => b.kind === 'event')!
  assert.equal(outing.time, '09:40')
  assert.equal(outing.end, '11:20')
  assert.equal(db.exam.due, now + 300 * minute)
  assert.equal(db.course.min, 2)
  assert.equal(
    step(db, { ...input, now: now + 16 * minute, action: 'undo', value: result.view!.undo }).update,
    undefined,
  )
})

test('an uncertain wake estimate asks for review and a disabled source is ignored', () => {
  const now = new Date(2026, 1, 6, 7).getTime()
  const flag = (key: string) => make('flag', key, { id: key, done: true })
  const db: DB = {
    android: flag('integration.android'),
    wake: flag('module.sleep.wake_detection'),
    day: make('day', 'Day', { id: 'day', mod: 'sleep', start: now - 8 * 60 * minute }),
  }
  const req = {
    now,
    seed: 'test',
    action: 'refresh',
    prefs: { platform: 'android' },
    sample: { time: now, idle: 4 * 60 * minute },
  }
  const uncertain = step(db, req)
  assert.ok(uncertain.handoff)
  assert.ok(!uncertain.update)
  db.android.done = false
  const disabled = step(db, req)
  assert.equal(disabled.view?.signal, '')
  assert.ok(!disabled.update)
  assert.equal(db.day.end, undefined)
})

test('a short interrupted unlock does not impose an extra sleep requirement on the first wake', () => {
  const now = Date.now()
  const flags = ['module.sleep', 'module.sleep.wake_detection', 'integration.android']
  const data = Object.fromEntries(flags.map((k) => [k, make('flag', k, { id: k, done: true })]))
  const req = {
    action: 'refresh',
    prefs: { platform: 'android' },
    now,
    seed: 'first',
    sample: { time: now, idle: 2 * minute },
  }
  const next = JSON.parse(step(data, req).update!)
  assert.equal(next['day:' + now].minutes, 60)
  assert.equal(step(next, req).update, undefined)
})

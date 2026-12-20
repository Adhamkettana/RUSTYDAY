import { test } from 'node:test'
import assert from 'node:assert/strict'
import { step } from '../src/offline'
import { make, minute, type DB } from '../src/engine'

for (const platform of ['windows', 'android']) {
  test(platform + ' local focus saves active spans once and offers a break', () => {
    const start = new Date(2026, 8, 10, 9, 0, 0).getTime()
    let db: DB = { task: make('task', 'JavaScript', { id: 'task', minutes: 50, at: start }) }
    function run(action: string, offset: number, value = '') {
      const result = step(db, {
        prefs: { platform },
        seed: 'test',
        now: start + offset * minute,
        action,
        value,
      })
      if (result.update) db = JSON.parse(result.update)
      return result
    }
    run('focusItem', 0, 'task')
    run('timer', 20)
    run('timer', 30)
    const review = run('timer', 60).review!
    assert.ok(review.credit)
    assert.ok(!run('creditTime', 60, 'stale').update)
    const done = run('creditTime', 60, review.token)
    assert.equal(db.task.done, true)
    assert.equal(done.view?.breakOffer, 10)
    assert.equal(db['session:' + review.token].minutes, 50)
    assert.deepEqual(db['session:' + review.token].spans, [
      [start, start + 20 * minute],
      [start + 30 * minute, start + 60 * minute],
    ])
    assert.ok(!run('creditTime', 60, review.token).update)
    run('break', 60, '10')
    assert.equal(db.timer.phase, 'break')
    const after = run('timer', 70).review!
    assert.equal(after.credit, '')
    run('saveTime', 70, after.token)
    assert.equal(db.timer.del, true)
    assert.equal(Object.values(db).filter((i) => i.kind === 'session').length, 1)
  })
}
test('no break overlaps a reservation and no hidden task can be completed', () => {
  const now = Date.now()
  const db: DB = {
    event: make('event', 'Lecture', {
      id: 'event',
      mod: 'schedule',
      start: now + minute,
      end: now + 20 * minute,
    }),
    task: make('task', 'Practice', { id: 'task' }),
    f: make('flag', 'feature.dashboard.checklist', { id: 'f', done: false }),
  }
  const request = { prefs: { platform: 'windows' }, seed: 'test', now }
  const check = step(db, { ...request, action: 'check', value: 'task' })
  assert.ok(!check.update)
  assert.equal(check.view?.tasks.length, 0)
  const rest = step(db, { ...request, action: 'break', value: '10' })
  assert.ok(!rest.update)
  assert.match(rest.view?.message || '', /Lecture/)
})

test('midnight approval retains the date and travel from the displayed preview', () => {
  const now = new Date(2026, 1, 3, 23, 59).getTime()
  const request = { prefs: { platform: 'android' }, now, seed: 'review' }
  const db: DB = {}
  const preview = step(db, {
    ...request,
    action: 'capture',
    value: 'محاضرة بكرة من ٨ لحد ٩ الصبح مواصلات ٢٠ دقيقة',
  })
  assert.ok(preview.view?.approval)
  assert.match(preview.view.preview, /20 min travel/)
  const tooLate = step(db, {
    ...request,
    action: 'approve',
    value: preview.view.approval,
    now: now + 16 * minute,
  })
  assert.ok(!tooLate.update)
  const saved = step(db, {
    ...request,
    action: 'approve',
    value: preview.view.approval,
    now: now + 2 * minute,
  })
  const event = Object.values(JSON.parse(saved.update!) as DB)[0]
  assert.equal(event.start, new Date(2026, 1, 4, 8).getTime())
  assert.equal(event.travel, 20)
})
test('turning off travel buffers prevents unnoticed travel reservations', () => {
  const now = new Date(2026, 1, 3, 9).getTime()
  const req = { prefs: { platform: 'windows' }, now, seed: 'travel' }
  const db: DB = {
    travel: make('flag', 'module.schedule.travel_buffers', { done: false, id: 'travel' }),
    outing: make('event', 'Visit', {
      mod: 'schedule',
      start: now + 60 * minute,
      end: now + 120 * minute,
      travel: 20,
      id: 'outing',
    }),
  }
  assert.equal(
    step(db, { ...req, action: 'refresh' }).view?.plan.find((b) => b.title === 'Visit')?.time,
    '10:00',
  )
  assert.ok(!step(db, { ...req, action: 'save', value: 'Visit 12:00-13:00 travel 30 min' }).update)
})

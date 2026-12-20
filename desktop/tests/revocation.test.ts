import { test } from 'node:test'
import assert from 'node:assert/strict'
import { make, minute, type DB } from '../src/engine'
import { step } from '../src/offline'
for (const platform of ['windows', 'android']) {
  test(
    platform + ' drops disabled course work from Today, deadline alarms, focus and reminders after restart',
    () => {
      const now = new Date(2026, 1, 10, 9).getTime()
      const db: DB = {
        lesson: make('task', 'COURSE-WORK', {
          mod: 'courses',
          id: 'lesson',
          due: now + 120 * minute,
          minutes: 25,
        }),
        timer: make('timer', 'COURSE-FOCUS', {
          mod: 'courses',
          id: 'timer',
          parent: 'lesson',
          start: now,
          end: now + 50 * minute,
          minutes: 50,
          phase: 'work',
        }),
        reminder: make('notice', 'COURSE-ALERT', {
          mod: 'courses',
          id: 'reminder',
          parent: 'lesson',
          at: now,
        }),
        enabled: make('flag', 'module.courses', { id: 'enabled', done: true }),
      }
      const request = { action: 'refresh', now, seed: 'fixture', prefs: { platform, alarms: true } }
      const before = step(db, request).view!
      assert.ok(before.running)
      assert.equal(before.deadlines, String(db.lesson.due))
      assert.ok(before.tasks.some((t) => t.title === 'COURSE-WORK'))
      db.enabled.done = false
      const reopened = JSON.parse(JSON.stringify(db))
      const after = step(reopened, request).view!
      assert.equal(after.running, false)
      assert.equal(after.deadlines, '')
      assert.doesNotMatch(JSON.stringify(after), /COURSE-/)
      assert.equal(step(reopened, { ...request, action: 'check', value: 'lesson' }).update, undefined)
      assert.equal(reopened.lesson.due, db.lesson.due)
      assert.equal(reopened.enabled.done, false)
    },
  )
}

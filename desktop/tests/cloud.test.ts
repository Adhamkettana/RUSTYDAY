import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cloud } from '../src/cloud'
import type { DB, Item } from '../src/engine'
const prefs = { owner: 'https://example.supabase.co/u', kinds: ['task', 'notice', 'resource', 'message'] }
const row: Item = { kind: 'task', title: 'Read', at: 1, rev: 1, id: 't', mod: 'tasks' }
test('native sync excludes imported metadata, disabled groups, attachments, messages and credentials', () => {
  const index = cloud(
    {
      t: row,
      other: { ...row, id: 'other', origin: 'chrome' },
      g: { ...row, id: 'g', kind: 'goal' },
      a: { ...row, id: 'a', kind: 'resource' },
      b: { ...row, id: 'b', kind: 'message' },
    },
    prefs,
  )
  assert.deepEqual(index.p_kinds, ['task', 'notice'])
  assert.deepEqual(Object.keys(index.p_seen!), ['t'])
  assert.throws(() => cloud({}, prefs, JSON.stringify({ owner: 'other', items: [], wanted: {} })))
})
test('native merge preserves dismissal and bounds outgoing batch', () => {
  const db: DB = { t: { ...row, kind: 'notice', done: true } }
  const delta = {
    owner: 'u',
    items: [
      { ...row, id: 'x' },
      { ...row, id: 'a', kind: 'resource' },
    ],
    wanted: { t: 20 },
  }
  const reply = cloud(db, prefs, JSON.stringify(delta))
  assert.equal(reply.changes?.[0].rev, 21)
  assert.equal(db.t.done, true)
  assert.ok(db.x)
  assert.equal(db.a, undefined)
  assert.throws(() => cloud(db, prefs, JSON.stringify({ ...delta, items: Array(101).fill(row) })))
})
test('empty delta causes no planner writes', () => {
  const response = cloud({ t: row }, prefs, JSON.stringify({ owner: 'u', items: [], wanted: {} }))
  assert.equal(response.update, undefined)
  assert.deepEqual(response.changes, [])
})

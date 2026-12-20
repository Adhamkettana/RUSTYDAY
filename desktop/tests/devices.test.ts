import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'
import { exchange } from '../src/exchange'
import { type DB, type Item, make, minute, hour } from '../src/engine'
import { assessWake, daySummary } from '../src/boundary'

test('two clients exchange changes, resolve ties, page and reconnect through a local REST fixture', async () => {
  const cloud: DB = {}
  let downloads = 0
  const client = createClient('https://fixture.invalid', 'test-key', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: async (input, init) => {
        const u = new URL(String(input))
        if (u.pathname.endsWith('/rpc/rustyday_apply')) {
          const changes = JSON.parse(String(init?.body)).changes as Item[]
          assert(changes.length <= 100)
          for (const i of changes)
            if (!cloud[i.id] || cloud[i.id].rev < i.rev) cloud[i.id] = structuredClone(i)
          return new Response(null, { status: 204 })
        }
        const q = u.searchParams
        assert.equal(q.get('owner_id'), 'eq.owner')
        const value = q.get('record_id') || ''
        if (q.get('select') === 'payload') {
          const ids = value.slice(4, -1).split(',')
          assert(ids.length <= 20)
          downloads += ids.length
          return Response.json(ids.map((key) => ({ payload: cloud[key] })))
        }
        assert.equal(
          q.get('select'),
          'record_id,revision,change_id:payload->>changeId,kind:payload->>kind,closed:payload->>done,removed:payload->>del',
        )
        const page = Object.keys(cloud)
          .sort()
          .filter((id) => id > value.slice(3))
          .slice(0, Number(q.get('limit')))
        return Response.json(
          page.map((id) => ({
            record_id: id,
            revision: cloud[id].rev,
            change_id: cloud[id].changeId || null,
          })),
        )
      },
    },
  })
  const phone: DB = {},
    pc: DB = {}
  const sync = (db: DB, valid = () => true) =>
    exchange(
      client,
      'owner',
      valid,
      (i) => !i.restricted,
      () => db,
      (v) => Object.assign(db, v),
    )
  for (let n = 0; n < 410; n++) phone['t' + n] = make('task', 'sample', { id: 't' + n, rev: 1 })
  phone.local = make('task', 'local', { id: 'local', restricted: true })
  await sync(phone)
  assert.equal(Object.keys(cloud).length, 410)
  await sync(pc)
  assert.equal(downloads, 410)
  await sync(pc)
  assert.equal(downloads, 410)
  pc.t1 = { ...pc.t1, rev: 2, done: true, changeId: 'pc' }
  phone.t1 = { ...phone.t1, rev: 2, title: 'edited offline', changeId: 'phone' }
  phone.t9 = { ...phone.t9, rev: 3, del: true }
  await sync(pc)
  await sync(phone)
  await sync(pc)
  assert.deepEqual(pc.t1, phone.t1)
  assert(pc.t1.done && pc.t9.del)
  assert.equal(downloads, 412)
  phone.t4 = { ...phone.t4, rev: 10, title: 'offline' }
  await sync(phone, () => false)
  assert.notEqual(cloud.t4.title, 'offline')
  await sync(phone)
  await sync(pc)
  assert.equal(pc.t4.title, 'offline')
  assert.equal(downloads, 413)
})
const start = new Date(2027, 1, 4, 9).getTime()
const day = make('day', 'Today', { start, wakeSample: start })
test('return to sleep suggests a correction only in absence of work', () => {
  const gap = hour,
    at = start + 2 * hour
  assert.equal(assessWake([], day, at, gap, 16, true).decision, 'correct')
  const done = make('task', 'done', { done: true, doneAt: start + minute })
  assert.equal(assessWake([done], day, at, gap, 16, true).decision, 'nap')
  assert.equal(assessWake([], day, at, gap, 16, false).decision, 'nap')
})
test('midnight study prevents automatic closure inside active work', () => {
  const session = make('session', 'Study', { at: start + 18 * hour, minutes: 50 })
  const exam = make('event', 'Exam', { start: start + 25 * hour })
  const end = start + 23 * hour
  const result = assessWake([session, exam], day, end, 7 * hour, 16, true)
  assert.equal(result.decision, 'ask')
  assert.equal(result.end, session.at + 1)
  assert.equal(daySummary({ ...day, end }, [session, exam]).focused, 50)
  assert.equal(exam.start, start + 25 * hour)
})
test('two corrected early starts reduce confidence around the same hour', () => {
  const early = [1, 2].map((n) => ({
    ...day,
    wakeSample: start - n * 24 * hour,
    start: start - n * 24 * hour + hour,
  }))
  assert.equal(assessWake(early, undefined, start, 6 * hour, 16, true).decision, 'ask')
  assert.equal(assessWake(early, undefined, start, 6 * hour, 16, false).decision, 'day')
})

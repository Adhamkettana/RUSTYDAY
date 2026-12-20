import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  make,
  cycle,
  unlocked,
  completeItems,
  merge,
  earned,
  minute,
  hour,
  plusDay,
  type Item,
} from '../src/engine'
import { intervals, project } from '../src/projection'
import { mayDispatch, missing, acceptRemote, available, deliveryKey } from '../src/protocol'
const at = new Date(2027, 0, 28, 9).getTime()
const goal = (id: string) =>
  make('goal', id, { id, total: 10, minutes: 50, due: plusDay(at, 5), mod: 'courses' })
const a = goal('a'),
  b = goal('b'),
  c = goal('c')
const gate = {
  ...c,
  gates: [
    { id: a.id, percent: 50 },
    { id: b.id, percent: 100 },
  ],
}
test('all, any, thresholds, missing links and manual override', () => {
  const list = [{ ...a, amount: 5 }, b]
  assert(!unlocked(gate, list))
  assert(unlocked({ ...gate, mode: 'any' }, list))
  assert(unlocked(gate, [...list.slice(0, 1), { ...b, amount: 10 }]))
  assert(!unlocked(gate, [...list.slice(0, 1), { ...b, amount: 10, criteria: ['exam'] }]))
  assert(unlocked({ ...gate, override: true }, []))
  assert(!unlocked(gate, []))
})
test('cycle through second branch, no false positive for shared parent', () => {
  assert(cycle({ ...b, depends: c.id }, [gate, a, b]))
  assert(!cycle({ ...b, depends: a.id }, [gate, a, b]))
})
test('two devices finish one repeating task with shared credit, then undo', () => {
  const t = make('task', 'reading', { goal: a.id, also: [a.id, b.id], repeat: 'weekly', amount: 2 })
  const done = (time: number) =>
    Object.fromEntries(completeItems(t, [a, b], time, true).map((i) => [i.id, i]))
  const all = Object.values(merge(done(at), done(at + 2000)))
  assert.equal(earned(a, all), 2)
  assert.equal(earned(b, all), 1)
  assert.equal(all.length, 4)
  assert.equal(completeItems({ ...t, done: true }, all, at + 3000, true).filter((i) => i.del).length, 3)
})
test('travel buffers overlap once and clipped appointments leave no negative gaps', () => {
  const block = (x: number, y: number) =>
    make('event', 'outing', { start: at + x * hour, end: at + y * hour, travel: 30 })
  assert.deepEqual(intervals(at, at + 5 * hour, [block(1, 2), block(2, 3), block(5, 6)]), [
    { start: at, end: at + 30 * minute },
    { start: at + 3.5 * hour, end: at + 4.5 * hour },
  ])
})
test('projection honors capacity, dependency, full-day reservation, and impossible due dates', () => {
  const block = make('event', 'outing', { start: at, end: plusDay(at, 1) })
  const plans = project(
    [block, { ...a, total: 2, due: at + hour }, gate],
    50,
    at,
    { 'module.goals.dependencies': true, 'module.goals': true },
    4,
  )
  assert.equal(plans.length, 3)
  for (const p of plans) {
    assert.equal(p.loads[0], 0)
    assert(p.loads.every((q) => q <= p.capacity))
    assert.equal(p.risk, 2)
    assert(!p.rows.find((r) => r.g.id === c.id)?.finish)
  }
})
test('50/10 forecast offsets existing work and breaks', () => {
  const [plan] = project([{ ...a, total: 2 }, make('task', 'errand', { minutes: 20 })], 120, at, {}, 2)
  assert.equal(plan.rows[0].finish, at + 140 * minute)
})
test('queue recheck refuses stale, expired, deleted and previously dispatched work', () => {
  const request = make('request', 'outline', { expires: at + 100 })
  assert(available(request, request, at))
  for (const change of [
    { done: true },
    { rev: request.rev + 1 },
    { del: true },
    { title: 'changed' },
    { changeId: 'other' },
  ])
    assert(!available(request, { ...request, ...change }, at))
  assert(!available(request, undefined, at))
  assert(!available(request, request, at + 100))
})
test('10,000 matching revisions need zero payloads, ties resolve to server', () => {
  const items: Record<string, Item> = {}
  const rows = Array.from({ length: 10000 }, (_, i) => {
    const id = 'task' + i
    items[id] = { ...a, id, rev: 5, changeId: 'x' }
    return { record_id: id, revision: 5, change_id: 'x' }
  })
  assert.deepEqual(missing(rows, items), [])
  rows[12].revision++
  rows[23].change_id = 'server'
  delete items.task34
  assert.deepEqual(missing(rows, items), ['task12', 'task23', 'task34'])
  assert(acceptRemote({ ...items.task23, changeId: 'server' }, items.task23))
  assert(!acceptRemote({ ...items.task23, rev: 4 }, items.task23))
})
test('reminder claims are stable, distinct for snoozes and escalation', () => {
  const notice = make('notice', 'Exam', { id: 'notice:exam' })
  assert.equal(deliveryKey(notice), deliveryKey({ ...notice, at: at + 200 }))
  assert.equal(new Set([notice, { ...notice, amount: 1 }, { ...notice, step: 1 }].map(deliveryKey)).size, 3)
})

test('fallback after provider failure requires a second authorized provider and live grants', () => {
  const flags = { 'provider.codex': true, 'provider.opencode': true, 'feature.routing.fallback': true }
  const approved = ['codex', 'opencode']
  assert(mayDispatch('codex', flags, false, approved, 0, false))
  assert(mayDispatch('opencode', flags, false, approved, 1, false))
  assert(!mayDispatch('antigravity', flags, false, approved, 1, false))
  assert(!mayDispatch('opencode', flags, true, approved, 1, false))
  assert(!mayDispatch('opencode', flags, false, approved, 1, true))
  for (const key of [
    'module.assistant',
    'module.assistant.chat',
    'feature.routing',
    'feature.routing.fallback',
    'provider.opencode',
  ]) {
    assert(!mayDispatch('opencode', { ...flags, [key]: false }, false, approved, 1, false))
  }
})

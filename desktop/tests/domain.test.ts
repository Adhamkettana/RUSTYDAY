import test from 'node:test'
import assert from 'node:assert/strict'
import {
  forms,
  template,
  duplicate,
  validURL,
  rating,
  roadmap,
  scenarios,
  trend,
  recovery,
  contextFor,
  eligibleRoute,
  breakLength,
  permitted,
} from '../src/domain'
import { make, plan, estimate, minute, midnight, hour, plusDay, type Item } from '../src/engine'
import { registry, on, modules } from '../src/flags'
const now = new Date(2027, 0, 10, 9).getTime()
const g = make('goal', 'JavaScript', {
  mod: 'courses',
  minutes: 30,
  total: 100,
  due: plusDay(now, 9),
  min: 2,
})
test('every area tool creates an item with a real registry parent and a working stop switch', () => {
  assert.equal(modules.length, 20)
  for (const [area, tools] of Object.entries(forms)) {
    for (const tool of tools) {
      const row = template(area, tool, now)
      const parent = 'module.' + area
      const flags = { [parent]: true, [row.feature!]: true }
      assert.equal(registry.get(row.feature!)?.parent, parent)
      assert.ok(permitted(row, flags), row.feature)
      assert.equal(permitted(row, { ...flags, [parent]: false }), false)
      assert.equal(permitted(row, { ...flags, [row.feature!]: false }), false)
      if (row.kind === 'event') assert.ok(row.end! > row.start!)
    }
  }
})
test('resource matching avoids lesson body inspection', () => {
  const r = make('resource', 'Functions', { url: 'https://example.org/foo/' })
  assert.ok(duplicate(r, { ...r, id: 'other', title: 'Different', url: 'https://example.org/foo' }))
  assert.equal(duplicate(r, r), false)
  assert.equal(validURL('file:///example'), false)
  assert.equal(validURL('https://user@example.org/'), false)
  assert.equal(validURL('https://example.org'), true)
})
test('recall adjusts to graded results, historical success and manual spacing controls', () => {
  const r = make('review', 'Topic', { step: 4 })
  assert.equal(rating(r, 20, now, true).due, now + 15 * minute)
  assert.equal(rating(r, 60, now, true).step, 1)
  assert.equal(rating(r, 98, now, false).step, 1)
  const high = rating({ ...r, history: [80, 92, 100] }, 95, now, true)
  assert.ok(high.step! > rating(r, 95, now, true).step!)
  assert.equal(high.history.length, 4)
})
test('roadmap accounts for previous progress, buffer and fractional prerequisites', () => {
  const t = { ...g, id: 'capstone', depends: g.id, percent: 50, buffer: 2 }
  const row = roadmap([g, t], [g, t], now)[1]
  assert.equal(row.waiting, true)
  assert.equal(row.deadline, plusDay(g.due!, -2))
  assert.equal(row.marks[3].qty, 100)
  assert.ok(!roadmap([{ ...g, amount: 51 }, t], [t], now)[1].waiting)
})
test('scenarios calculate daily allocations, protect courses and avoid changing deadlines', () => {
  const exam = { ...g, id: 'exam', mod: 'university' }
  const all = scenarios([exam, g], [], now, 300)
  assert.ok(all[1].rows[0].daily > all[0].rows[0].daily)
  assert.ok(all[1].rows[1].daily >= 60)
  assert.ok(all[2].capacity > all[0].capacity)
  assert.equal(scenarios([exam, g], [], now, 40)[0].short, 80)
  assert.equal(exam.due, plusDay(now, 9))
})
test('availability does not waste the morning before a protected afternoon task', () => {
  const a = make('task', 'Today', { minutes: 45 })
  const b = make('task', 'Later', { minutes: 45, start: now + 5 * hour, priority: 3 })
  const blocks = plan([a, b], {}, now, 180).blocks
  assert.equal(blocks[0].item?.id, a.id)
  assert.equal(blocks[0].start, now)
  assert.ok(blocks.find((t) => t.item?.id === b.id)!.start >= b.start!)
})
test('course estimates account for speed, difficulty and practical work', () => {
  assert.equal(estimate({ ...g, speed: 1.5, difficulty: 2, practice: 15 }, []), 55)
  assert.equal(breakLength(10, 66, 50), 13)
  assert.equal(breakLength(10, 120, 50), 15)
})
test('nap inference distinguishes short gaps, uncertain boundaries and duplicate unlocks', () => {
  const day = make('day', 'Day', { start: now })
  assert.equal(recovery(day, now, 9 * hour, 16), 'skip')
  assert.equal(recovery(day, now + 4 * hour, hour, 16), 'nap')
  assert.equal(recovery(day, now + 9 * hour, 4 * hour, 16), 'ask')
  assert.equal(recovery(day, now + 22 * hour, 7 * hour, 16), 'day')
})
test('review dates, memory restrictions, parent switches and deletion guard context', () => {
  const m = make('memo', 'Morning', { mod: 'assistant', pin: true, phase: 'preferences', notes: 'PRIVATE' })
  assert.equal(contextFor([m], {}, now), 'Morning')
  for (const patch of [{ expires: now - 1 }, { restricted: true }, { del: true }, { pin: false }])
    assert.equal(contextFor([{ ...m, ...patch }], {}, now), '')
  assert.equal(contextFor([m], { 'feature.memory': false }, now), '')
})
test('selection and fallback respect available providers and observed latency', () => {
  const a = ['codex', 'opencode']
  const latency = (s: string) => (s === 'codex' ? 4 : 2)
  assert.deepEqual(eligibleRoute(a, 'auto', a, latency, true), ['opencode', 'codex'])
  assert.deepEqual(eligibleRoute(a, 'codex', a, latency, true), a)
  assert.deepEqual(eligibleRoute(a, 'auto', a, latency, false), a)
})
test('area trends average self reports but sum expenses', () => {
  const log = (mod: string, amount: number) => make('log', '', { mod, amount, unit: 'x', at: now })
  for (const m of ['finance', 'wellness'])
    assert.equal(trend([log(m, 2), log(m, 4)], m, 'x', now)[6].v, m === 'wellness' ? 3 : 6)
})
test('disabled integration records stay out of planning', () => {
  const task = make('task', 'Test', { origin: 'notion' })
  assert.equal(plan([task], {}, now, 120).jobs.length, 0)
  assert.equal(plan([task], { 'integration.notion': true }, now, 120).jobs.length, 1)
})

import { approvedSource, Distraction } from '../src/usage'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { make, minute, hour, midnight, parseCapture } from '../src/engine'
import { stopClock, conflictingDay, recoveryBudget, totals } from '../src/daybook'
import { missing, terminal, acceptRemote } from '../src/protocol'
const at = new Date(2027, 1, 11, 0, 0).getTime()
test('midnight, paused intervals, corrected day and real calendar time', () => {
  const timer = make('timer', 'Work', { start: at - 45 * minute, end: at + 5 * minute, runId: 'x' })
  const spans = stopClock(timer, at - 15 * minute)
  const resumed = { ...timer, spans, runningSince: at - 5 * minute, end: at + 15 * minute }
  const item = make('session', 'Study', {
    at: at + 2 * hour,
    minutes: 50,
    spans: stopClock(resumed, at + 2 * hour),
  })
  assert.equal(totals([item], at - hour, at + hour).focused, 50)
  assert.equal(totals([item], at - hour, at).focused, 35)
  assert.equal(totals([item], at, at + hour).focused, 15)
  assert.equal(totals([item], at - 5 * minute, at + hour).focused, 20)
})
test('adjacent wake intervals do not overlap, a corrected overlap is rejected', () => {
  const day = make('day', 'day', { start: at - 12 * hour, end: at })
  const next = make('day', 'day', { start: at })
  assert(!conflictingDay(day, [day, next]))
  assert(conflictingDay({ ...day, end: at + 1 }, [day, next]))
  assert(!conflictingDay(next, [{ ...day, del: true, end: at + 1 }]))
})
test('capacity recovery requires separate reported days', () => {
  const d = make('day', 'day', { end: at, planned: 200, reason: 'Low energy' })
  assert.equal(recoveryBudget([d], 400), 400)
  assert.equal(recoveryBudget([d, { ...d, id: 'yesterday', end: at - 24 * hour }], 400), 340)
})
test('snoozes cannot resurrect dismissed reminders and cancelled requests', () => {
  for (const kind of ['request', 'notice'] as const) {
    const msg = make(kind, 'due', { id: 'm', rev: 99 })
    const cleared = { ...msg, done: true, rev: 20 }
    assert.equal(terminal(cleared), 1)
    assert(acceptRemote(cleared, msg))
    assert(!acceptRemote(msg, cleared))
    assert(acceptRemote({ ...cleared, del: true }, cleared))
    assert.deepEqual(missing([{ record_id: 'm', kind, revision: 20, closed: 'true' }], { m: msg }), ['m'])
  }
})
test('Egyptian Arabic time phrases preserve technical labels and real dates', () => {
  const t = parseCapture('JavaScript بعد بكرة من الساعة ٦ ونص لحد ٨ بالليل', at)!
  assert.equal(t.title, 'JavaScript')
  assert.equal(t.start, at + 48 * hour + 18.5 * hour)
  assert.equal(t.end, at + 48 * hour + 20 * hour)
  assert.equal(parseCapture('React ساعة ونص', at)?.minutes, 90)
  assert.equal(parseCapture('React نص ساعة', at)?.minutes, 30)
  assert.equal(parseCapture('CPTS 11 to 1 am', at)?.start, at + 23 * hour)
  assert.equal(parseCapture('CPTS 11 to 1 pm', at)?.start, at + 11 * hour)
  assert.equal(parseCapture('CPTS 16 pm to 1 pm', at), null)
})

test('unknown apps, missing approval and disabled parents cannot produce app time', () => {
  const yes = () => true
  assert.equal(approvedSource('Code.exe', yes, yes), 'vscode')
  assert.equal(approvedSource('other.exe', yes, yes), '')
  assert.equal(
    approvedSource('Code.exe', yes, () => false),
    '',
  )
  for (const key of ['integration.windows', 'integration.vscode', 'feature.observation.app_usage']) {
    assert.equal(
      approvedSource('Code.exe', (k) => k !== key, yes),
      '',
    )
  }
})
test('5/15/30 intervention limits, focus recovery and sleep gap', () => {
  const state = new Distraction()
  const levels = Array.from({ length: 145 }, (_, i) => state.update(true, at + i * 15000)).filter(Boolean)
  assert.deepEqual(levels, [5, 15, 30])
  assert.equal(state.update(false, at + 37 * minute), 0)
  assert.equal(state.update(true, at + 38 * minute), 0)
  assert.equal(state.update(true, at + 70 * minute), 0)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { manifest, suggestions } from '../src/extensions'
const m = { id: 'demo', version: 1, name: 'Tests', permissions: ['tasks'], maxRows: 2 }
const valid = manifest(JSON.stringify(m))
const task = { type: 'task', id: 'sample', title: 'First' }
const link = { type: 'link', id: 'ref', title: 'Example', url: 'https://example.org/' }
const packet = (...rows: unknown[]) => JSON.stringify({ from: 'demo', version: 1, rows })
test('custom connectors reject undeclared permissions, code and invalid resource budgets', () => {
  for (const patch of [
    { version: 2 },
    { permissions: ['execute'] },
    { permissions: ['tasks', 'tasks'] },
    { code: 'skip' },
    { id: '__proto__' },
    { maxRows: 51 },
    { maxRows: 0 },
  ])
    assert.throws(() => manifest(JSON.stringify({ ...m, ...patch })))
})
test('packets fail closed across IDs, destinations, URL schemes and duplicates', () => {
  const [row] = suggestions(valid, packet(task), {})
  assert.equal(row.id, 'cx:demo:sample')
  assert.ok(row.restricted && row.origin === 'custom')
  for (const supplied of [
    packet({ ...task, notes: 'body' }),
    packet(task, task),
    packet(link),
    packet({ ...task, type: 'run' }),
    packet(task, task, task),
    packet(task).replace('demo', 'someone'),
  ])
    assert.throws(() => suggestions(valid, supplied, {}))
  assert.throws(() => suggestions(valid, packet(task), { [row.id]: row }))
  const links = manifest(JSON.stringify({ ...m, permissions: ['links'] }))
  assert.equal(suggestions(links, packet(link), {})[0].url, link.url)
  assert.throws(() => suggestions(links, packet({ ...link, url: 'file:///test' }), {}))
})

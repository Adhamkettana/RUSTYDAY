import { test } from 'node:test'
import assert from 'node:assert/strict'
import { catalogue, duplicates } from '../src/catalogue'
import { earned } from '../src/engine'
test('course totals, Arabic digits and completed courses', () => {
  const rows = catalogue('udemy', 'JavaScript | 40 | 7\nعربي | ٢٢ | ٢٢', 200, 50, 100)
  assert.equal(earned(rows[0], rows), 7)
  assert.equal(rows[1].done, true)
  assert.ok(rows.every((i) => i.restricted && i.origin === 'udemy'))
  assert.ok(duplicates(rows, [{ ...rows[0], title: '  JAVASCRIPT' }]))
  assert.ok(!duplicates(rows, [{ ...rows[0], del: true }]))
})
test('bad rows cannot cause partial course writes', () => {
  for (const invalid of ['A|0', 'A|1|2', 'A|1.1', 'A|NaN', 'A|1|1|ignored', '|3', 'a|3\na|4', 'A|\u202e4'])
    assert.throws(() => catalogue('youtube', 'OK|5\n' + invalid, 200, 50, 100))
  assert.throws(() => catalogue('discord', 'A|1', 200, 30, 100))
  assert.throws(() => catalogue('udemy', 'A|2', 200, 30, 201))
})

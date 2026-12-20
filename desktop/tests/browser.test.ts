import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
test('browser progress receipt omits path, query, title and page content', async () => {
  const source = readFileSync(new URL('../../browser/popup.js', import.meta.url), 'utf8')
  const fields: Record<string, any> = { domain: {}, course: {}, qty: { value: '3' }, info: {}, reset: {} }
  const form: any = {}
  let copied = ''
  await runInNewContext(source, {
    URL,
    crypto,
    document: { getElementById: (key: string) => fields[key], querySelector: () => form },
    navigator: {
      clipboard: {
        writeText: async (text: string) => {
          copied = text
        },
      },
    },
    chrome: {
      tabs: {
        query: async () => [{ url: 'https://example.org/private/lecture?topic=1', title: 'not for export' }],
      },
      storage: { local: { get: async () => ({}), set: async () => {} } },
    },
  })
  fields.course.value = 'JavaScript'
  await form.onsubmit({ preventDefault() {} })
  const r = JSON.parse(copied)
  assert.equal(r.amount, 3)
  assert.equal(r.host, 'example.org')
  assert.equal(r.title, 'JavaScript')
  assert.ok(!copied.includes('private'))
  assert.ok(!copied.includes('not for export'))
  assert.deepEqual(Object.keys(r).sort(), ['amount', 'format', 'host', 'id', 'title'])
})

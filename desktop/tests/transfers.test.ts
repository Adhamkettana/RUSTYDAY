import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Transfers, transfer } from '../src/transfers'

const owner = '11111111-1111-1111-1111-111111111111'
const id = '22222222-2222-2222-2222-222222222222'
const file = (size: number) => ({ size }) as unknown as File
const stopped = 'Transfer cancelled because access changed.'

function client(handlers: {
  upload?: (path: string, body: unknown, options: unknown) => Promise<any>
  download?: (path: string, options: unknown, extra: unknown) => Promise<any>
  remove?: (paths: string[]) => Promise<any>
}) {
  const calls: any[] = []
  const bucket = {
    upload: async (path: string, body: unknown, options: unknown) => {
      calls.push(['upload', path, options])
      return handlers.upload ? handlers.upload(path, body, options) : { data: { path }, error: null }
    },
    download: async (path: string, options: unknown, extra: unknown) => {
      calls.push(['download', path, options, extra])
      return handlers.download ? handlers.download(path, options, extra) : { data: 'blob', error: null }
    },
    remove: async (paths: string[]) => {
      calls.push(['remove', paths])
      return handlers.remove ? handlers.remove(paths) : { data: paths.map((p) => ({ name: p })), error: null }
    },
  }
  return { calls, supabase: { storage: { from: (name: string) => (calls.push(['from', name]), bucket) } } as any }
}

test('Transfers tracks active work, revokes it on access changes and clears state in finally', async () => {
  const transfers = new Transfers()
  assert.equal(transfers.busy, false)
  let allowed = true
  let aborted = false
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const job = transfers.run(
    () => allowed,
    async (guard, signal) => {
      signal.addEventListener('abort', () => {
        aborted = true
      })
      await gate
      guard()
      return 'ok'
    },
  )
  assert.equal(transfers.busy, true)
  allowed = false
  transfers.revoke()
  assert.equal(aborted, true)
  release()
  await assert.rejects(job, new RegExp(stopped))
  assert.equal(transfers.busy, false)
  await assert.rejects(
    transfers.run(
      () => false,
      async () => 'never',
    ),
    new RegExp(stopped),
  )
  assert.equal(await transfers.run(() => true, async () => 'done'), 'done')
  assert.equal(transfers.busy, false)
})

test('upload uses non-upsert private paths and rolls back only the new object', async () => {
  const ok = client({})
  assert.equal(await transfer(ok.supabase, owner, id, 'upload', file(12), () => {}, new AbortController().signal), undefined)
  assert.deepEqual(ok.calls, [
    ['from', 'rustyday-library'],
    ['upload', owner + '/' + id, { upsert: false, contentType: 'application/octet-stream' }],
  ])

  const rollback: string[][] = []
  const revoked = client({
    upload: async () => ({ data: { path: owner + '/' + id }, error: null }),
    remove: async (paths) => {
      rollback.push(paths)
      return { data: [{ name: paths[0] }], error: null }
    },
  })
  let allowed = true
  const transfers = new Transfers()
  await assert.rejects(
    transfers.run(
      () => allowed,
      async (guard, signal) => {
        return transfer(
          revoked.supabase,
          owner,
          id,
          'upload',
          file(12),
          () => {
            guard()
            allowed = false
          },
          signal,
        )
      },
    ),
    new RegExp(stopped),
  )
  assert.deepEqual(rollback, [[owner + '/' + id]])
  assert.equal(transfers.busy, false)

  let failPermissions = 0
  const guardOnce = () => {
    failPermissions++
    if (failPermissions > 1) throw Error(stopped)
  }
  const failedRollback = client({
    upload: async () => ({ data: { path: owner + '/' + id }, error: null }),
    remove: async () => ({ data: [], error: null }),
  })
  failPermissions = 0
  await assert.rejects(
    transfer(failedRollback.supabase, owner, id, 'upload', file(12), guardOnce, new AbortController().signal),
    /Could not verify removal/,
  )
  const failedRemove = client({
    upload: async () => ({ data: { path: owner + '/' + id }, error: null }),
    remove: async () => ({ data: [{ name: 'x' }], error: { message: 'denied' } }),
  })
  failPermissions = 0
  await assert.rejects(
    transfer(failedRemove.supabase, owner, id, 'upload', file(12), guardOnce, new AbortController().signal),
    /Could not verify removal/,
  )
})

test('upload validates size, object id and owner before touching storage', async () => {
  const c = client({})
  await assert.rejects(
    transfer(c.supabase, owner, id, 'upload', file(25 * 1024 * 1024 + 1), () => {}, new AbortController().signal),
    /at most 25 MiB/,
  )
  await assert.rejects(
    transfer(c.supabase, owner, id, 'upload', undefined, () => {}, new AbortController().signal),
    /at most 25 MiB/,
  )
  await assert.rejects(
    transfer(c.supabase, '', id, 'upload', file(1), () => {}, new AbortController().signal),
    /Invalid transfer/,
  )
  await assert.rejects(
    transfer(c.supabase, owner, 'not-a-uuid', 'upload', file(1), () => {}, new AbortController().signal),
    /Invalid transfer/,
  )
  await assert.rejects(
    transfer(c.supabase, '../other', id, 'upload', file(1), () => {}, new AbortController().signal),
    /Invalid transfer/,
  )
  assert.deepEqual(c.calls, [])
})

test('download passes the abort signal, guards after completion and reports storage errors', async () => {
  const signal = new AbortController().signal
  const c = client({})
  const result = await transfer(c.supabase, owner, id, 'download', undefined, () => {}, signal)
  assert.equal(result, 'blob')
  assert.deepEqual(c.calls[1], ['download', owner + '/' + id, {}, { signal }])
  await assert.rejects(
    transfer(
      c.supabase,
      owner,
      id,
      'download',
      undefined,
      () => {
        throw Error(stopped)
      },
      signal,
    ),
    new RegExp(stopped),
  )
  const guarded = client({
    download: async () => ({ data: 'blob', error: null }),
  })
  let allow = true
  let checks = 0
  await assert.rejects(
    transfer(
      guarded.supabase,
      owner,
      id,
      'download',
      undefined,
      () => {
        checks++
        if (checks > 1) allow = false
        if (!allow) throw Error(stopped)
      },
      signal,
    ),
    new RegExp(stopped),
  )
  const denied = client({
    download: async () => ({ data: null, error: { message: 'denied' } }),
  })
  await assert.rejects(
    transfer(denied.supabase, owner, id, 'download', undefined, () => {}, signal),
    (error: any) => error.message === 'denied',
  )
})

test('delete removes only the exact object and rejects storage errors', async () => {
  const c = client({})
  await transfer(c.supabase, owner, id, 'delete', undefined, () => {}, new AbortController().signal)
  assert.deepEqual(c.calls, [
    ['from', 'rustyday-library'],
    ['remove', [owner + '/' + id]],
  ])
  const denied = client({
    remove: async () => ({ data: null, error: { message: 'forbidden' } }),
  })
  await assert.rejects(
    transfer(denied.supabase, owner, id, 'delete', undefined, () => {}, new AbortController().signal),
    (error: any) => error.message === 'forbidden',
  )
})

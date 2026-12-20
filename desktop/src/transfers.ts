import type { SupabaseClient } from '@supabase/supabase-js'

const stopped = 'Transfer cancelled because access changed.'
export class Transfers {
  private jobs = new Set<AbortController>()
  get busy() {
    return this.jobs.size > 0
  }
  revoke() {
    for (const job of this.jobs) job.abort()
  }
  async run<T>(allowed: () => boolean, work: (guard: () => void, signal: AbortSignal) => Promise<T>) {
    const controller = new AbortController()
    const guard = () => {
      if (controller.signal.aborted || !allowed()) throw Error(stopped)
    }
    guard()
    this.jobs.add(controller)
    try {
      return await work(guard, controller.signal)
    } finally {
      this.jobs.delete(controller)
    }
  }
}

export async function transfer(
  client: SupabaseClient,
  owner: string,
  id: string,
  action: 'upload' | 'download' | 'delete',
  file: File | undefined,
  guard: () => void,
  signal: AbortSignal,
) {
  guard()
  if (!owner || !/^[a-f0-9-]{36}$/i.test(owner) || !/^[a-f0-9-]{36}$/i.test(id)) throw Error('Invalid transfer.')
  if (action === 'upload' && (!file || file.size > 25 * 1024 * 1024))
    throw Error('Select a file of at most 25 MiB.')
  const bucket = client.storage.from('rustyday-library')
  const path = owner + '/' + id
  if (action === 'upload') {
    // Only a new, explicitly approved object can be rolled back. Never replace an existing file.
    const result = await bucket.upload(path, file!, { upsert: false, contentType: 'application/octet-stream' })
    if (result.error) throw result.error
    try {
      guard()
    } catch {
      const rollback = await bucket.remove([path])
      if (rollback.error || !rollback.data?.length)
        throw Error('Access changed. Could not verify removal of the new private object. Review your bucket.')
      throw Error(stopped)
    }
  } else if (action === 'download') {
    const result = await bucket.download(path, {}, { signal })
    guard()
    if (result.error) throw result.error
    return result.data
  } else {
    const result = await bucket.remove([path])
    if (result.error) throw result.error
  }
}

import type { SupabaseClient } from '@supabase/supabase-js'
import type { Item, DB } from './engine'
import { missing, acceptRemote, terminal } from './protocol'
export async function exchange(
  c: SupabaseClient,
  uid: string,
  valid: () => boolean,
  canSync: (item: Item) => boolean,
  read: () => DB,
  update: (items: DB) => void,
  receive: (kind: string) => boolean = () => true,
) {
  const remote: DB = Object.create(null),
    revisions = new Map<string, number>()
  const finals = new Map<string, number>()
  let after = ''
  while (valid()) {
    let request = c
      .from('rustyday_records')
      .select(
        'record_id,revision,change_id:payload->>changeId,kind:payload->>kind,closed:payload->>done,removed:payload->>del',
      )
      .eq('owner_id', uid)
      .order('record_id')
      .limit(200)
    if (after) request = request.gt('record_id', after)
    const { data, error } = await request
    if (error) throw error
    if (!data.length) break
    if (after === data[data.length - 1].record_id) throw Error('Sync pagination stopped')
    after = data[data.length - 1].record_id
    for (const row of data) revisions.set(row.record_id, row.revision)
    for (const row of data)
      if (row.kind === 'request' || row.kind === 'notice')
        finals.set(row.record_id, row.removed === 'true' ? 2 : row.closed === 'true' ? 1 : 0)
    const ids = missing(
      data.filter((r) => !r.kind || receive(r.kind)),
      read(),
    )
    for (let n = 0; n < ids.length; n += 20) {
      if (!valid()) return
      const keys = ids.slice(n, n + 20)
      const result = await c
        .from('rustyday_records')
        .select('payload')
        .eq('owner_id', uid)
        .in('record_id', keys)
      if (result.error) throw result.error
      for (const row of result.data) {
        const r = row.payload as Item
        if (
          r &&
          keys.includes(r.id) &&
          typeof r.title === 'string' &&
          typeof r.mod === 'string' &&
          Number.isSafeInteger(r.rev)
        ) {
          revisions.set(r.id, r.rev)
          if (canSync(r) && acceptRemote(r, read()[r.id])) remote[r.id] = r
        }
      }
    }
  }
  if (!valid()) return
  for (const [id, r] of Object.entries(remote))
    if (!canSync(r) || !acceptRemote(r, read()[id])) delete remote[id]
  if (Object.keys(remote).length) {
    update(remote)
  }
  // A local dismissal dominates an older or newer resend. Rebase on the known server revision.
  const closed: DB = Object.create(null)
  for (const [id, state] of finals) {
    const here = read()[id],
      server = revisions.get(id)!
    if (here && canSync(here) && terminal(here) > state && here.rev <= server)
      closed[id] = { ...here, rev: server + 1 }
  }
  if (Object.keys(closed).length) update(closed)
  const changes = Object.values(read()).filter((i) => i.rev > (revisions.get(i.id) ?? -1) && canSync(i))
  for (let n = 0; n < changes.length; n += 100) {
    if (!valid()) return
    const batch = changes.slice(n, n + 100).filter((i) => canSync(i) && read()[i.id] === i)
    if (!batch.length) continue
    const { error } = await c.rpc('rustyday_apply', { changes: batch })
    if (error) throw error
  }
}

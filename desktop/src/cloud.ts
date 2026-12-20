import type { DB, Item } from './engine'
import { terminal, acceptRemote } from './protocol'

const allowed = ['task', 'goal', 'day', 'event', 'review', 'session', 'timer', 'log', 'notice']
export function cloud(db: DB, prefs: { owner?: string; kinds?: string[] }, delta?: string) {
  const uid = prefs.owner?.split('/').pop()
  if (!uid || !Array.isArray(prefs.kinds)) throw Error('No linked profile')
  const kinds = allowed.filter((k) => prefs.kinds!.includes(k))
  const valid = (i?: Item) =>
    !!i &&
    kinds.includes(i.kind) &&
    (!i.origin || i.del) &&
    typeof i.title === 'string' &&
    typeof i.mod === 'string' &&
    typeof i.id === 'string' &&
    !!i.id &&
    !(i.id in Object.prototype) &&
    Number.isSafeInteger(i.rev) &&
    i.rev > 0
  if (!delta) {
    const seen: Record<string, unknown> = Object.create(null)
    for (const [id, i] of Object.entries(db))
      if (valid(i) && i.id === id) seen[id] = [i.rev, i.changeId || '', terminal(i)]
    return { p_owner: uid, p_seen: seen, p_kinds: kinds }
  }
  const { owner, items, wanted } = JSON.parse(delta) as {
    owner: string
    items: Item[]
    wanted: Record<string, number>
  }
  if (owner !== uid || items.length > 100 || Object.keys(wanted).length > 100) throw Error('Unexpected reply')
  let dirty = false
  for (const i of items) {
    if (
      valid(i) &&
      (!db[i.id] || (db[i.id].kind === i.kind && valid(db[i.id]))) &&
      acceptRemote(i, db[i.id])
    ) {
      db[i.id] = i
      dirty = true
    }
  }
  const changes: Item[] = []
  for (const [id, rev] of Object.entries(wanted)) {
    let row = db[id]
    if (!valid(row) || row.id !== id || !Number.isSafeInteger(rev) || rev < 0) continue
    if (terminal(row) > 0 && row.rev <= rev) {
      row = db[id] = { ...row, rev: rev + 1 }
      dirty = true
    }
    if (row.rev > rev) changes.push(row)
  }
  const update = dirty ? JSON.stringify(db) : undefined
  if (update && update.length > 3000000) throw Error('Open full planner')
  return { changes, update, more: items.length === 100 || changes.length === 100 }
}

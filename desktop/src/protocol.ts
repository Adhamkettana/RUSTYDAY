import { on } from './flags'
import type { DB, Item } from './engine'

export type IndexRow = {
  record_id: string
  revision: number
  change_id?: string | null
  kind?: string
  closed?: string | null
  removed?: string | null
}
export function terminal(item?: Item) {
  if (!item || !['request', 'notice'].includes(item.kind)) return 0
  return item.del ? 2 : item.done ? 1 : 0
}
export function missing(rows: IndexRow[], db: DB) {
  return rows
    .filter((r) => {
      const here = db[r.record_id]
      return (
        !here ||
        (['request', 'notice'].includes(r.kind || '') &&
          (r.removed === 'true' ? 2 : r.closed === 'true' ? 1 : 0) > terminal(here)) ||
        here.rev < r.revision ||
        (here.rev === r.revision && (here.changeId || '') !== (r.change_id || ''))
      )
    })
    .map((r) => r.record_id)
}
export function acceptRemote(item: Item, here?: Item) {
  if (here && item.kind === here.kind && terminal(item) !== terminal(here))
    return terminal(item) > terminal(here)
  return !here || item.rev > here.rev || (item.rev === here.rev && item.changeId !== here.changeId)
}
export function available(job: Item, live: Item | undefined, now: number) {
  return (
    job.kind === 'request' &&
    !!live &&
    live.kind === 'request' &&
    live.id === job.id &&
    live.rev === job.rev &&
    live.changeId === job.changeId &&
    job.title === live.title &&
    !live.del &&
    !live.done &&
    !!live.expires &&
    live.expires === job.expires &&
    live.expires > now
  )
}
export function deliveryKey(item: Item) {
  return item.id + ':' + (item.amount || 0) + ':' + (item.step || 0)
}

export function mayDispatch(
  name: string,
  flags: Record<string, boolean>,
  paused: boolean,
  approved: string[],
  index: number,
  collab: boolean,
) {
  if (
    paused ||
    !name ||
    name !== approved[index] ||
    !on('module.assistant.chat', flags) ||
    !on('provider.' + name, flags)
  )
    return false
  if (index === 0) return true
  return collab
    ? on('feature.routing.collaboration', flags) && on('module.assistant.collaboration', flags)
    : on('feature.routing.fallback', flags)
}

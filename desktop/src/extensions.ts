import { type DB, make } from './engine'
import { validURL } from './domain'
export type Extension = {
  id: string
  name: string
  version: 1
  permissions: ('tasks' | 'links')[]
  maxRows: number
}
const identifier = (v: unknown) => typeof v === 'string' && /^[a-z][a-z0-9_-]{1,31}$/.test(v)
const label = (v: unknown, max: number) =>
  typeof v === 'string' &&
  v.trim().length > 0 &&
  v.length <= max &&
  !/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/.test(v)
function exact(value: unknown, names: string[]) {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).every((k) => names.includes(k))
  )
}
export function manifest(raw: string): Extension {
  if (raw.length > 2048) throw Error('manifest')
  const m = JSON.parse(raw)
  if (
    !exact(m, ['id', 'name', 'version', 'permissions', 'maxRows']) ||
    !identifier(m.id) ||
    !label(m.name, 64) ||
    m.version !== 1 ||
    !Number.isInteger(m.maxRows) ||
    m.maxRows < 1 ||
    m.maxRows > 50 ||
    !Array.isArray(m.permissions) ||
    m.permissions.length < 1 ||
    m.permissions.length > 2 ||
    new Set(m.permissions).size !== m.permissions.length ||
    !m.permissions.every((p: unknown) => p === 'tasks' || p === 'links')
  )
    throw Error('manifest')
  return { id: m.id, name: m.name.trim(), version: 1, permissions: m.permissions, maxRows: m.maxRows }
}
// A reviewed extension is declarative. Its only input is pasted JSON, with no host callbacks.
export function suggestions(m: Extension, raw: string, db: DB) {
  if (raw.length > 32000) throw Error('size')
  const packet = JSON.parse(raw)
  if (
    !exact(packet, ['from', 'version', 'rows']) ||
    packet.from !== m.id ||
    packet.version !== m.version ||
    !Array.isArray(packet.rows) ||
    !packet.rows.length ||
    packet.rows.length > m.maxRows
  )
    throw Error('packet')
  const seen = new Set<string>()
  return packet.rows.map((r: any) => {
    const link = r?.type === 'link'
    if (
      !exact(r, link ? ['id', 'type', 'title', 'url'] : ['id', 'type', 'title']) ||
      !identifier(r.id) ||
      !label(r.title, 160) ||
      (!link && r.type !== 'task') ||
      !m.permissions.includes(link ? 'links' : 'tasks') ||
      (link && (typeof r.url !== 'string' || !validURL(r.url)))
    )
      throw Error('permission')
    const id = 'cx:' + m.id + ':' + r.id
    if (seen.has(id) || db[id]) throw Error('duplicate')
    seen.add(id)
    return make(link ? 'resource' : 'task', r.title.trim(), {
      id,
      origin: 'custom',
      restricted: true,
      ...(link
        ? { feature: 'module.knowledge.links', mod: 'knowledge', unit: 'Link', url: r.url }
        : { minutes: 25 }),
    })
  }) as ReturnType<typeof make>[]
}

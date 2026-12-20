import { Transfers, transfer } from './transfers'
import project from './project.json'
import { exchange } from './exchange'
import { available, deliveryKey } from './protocol'
import { useSyncExternalStore } from 'react'
import { invoke, isTauri } from '@tauri-apps/api/core'
import { type DB, type Item, make, uid } from './engine'
import { registry, on } from './flags'
import type { SupabaseClient } from '@supabase/supabase-js'
export const windows = isTauri()
export const phone = !!(window as any).Rusty
export const native = (action: string, value = '') => {
  if (phone) return (window as any).Rusty.send(action, value)
}
export const pref = (k: string, defaultValue = '') => localStorage.getItem('rd:' + k) ?? defaultValue
export const save = (k: string, v: string) => {
  if (
    (k === 'private' && v === '1') ||
    (k === 'sync:Library' && v !== '1') ||
    (k === 'owner' && pref('owner') !== v)
  )
    transfers.revoke()
  localStorage.setItem('rd:' + k, v)
}
let cached: DB | undefined,
  cachedFlags: Record<string, boolean> = {}
let db: DB = {}
type Slot = 'planner' | 'account' | 'quick' | 'home'
export const protectedDevice = windows || phone
export async function vaultRead(slot: Slot): Promise<string> {
  if (windows) return invoke<string>('vault_get', { slot })
  if (phone) {
    const result = native('vault:read:' + slot)
    if (result === '!error') throw Error('Device storage unavailable')
    return result || ''
  }
  return slot === 'planner' ? pref('data') : ''
}
export async function vaultSave(slot: Slot, value: string) {
  if (windows) await invoke('vault_set', { slot, value })
  else if (phone) {
    if (native('vault:write:' + slot, value) !== 'ok') throw Error('Device storage unavailable')
  } else if (slot === 'planner') save('data', value)
}
let saving = Promise.resolve(),
  stamp = 0
export function persist(slot: Slot, value: string) {
  if (phone) return vaultSave(slot, value)
  const next = saving.then(() => vaultSave(slot, value))
  saving = next.catch(() => {})
  return next
}
// Release only after the last transaction is durable and network callbacks have settled.
export async function readyForToday(policy: string) {
  if (
    !protectedDevice ||
    !policy ||
    refreshing ||
    pending ||
    restoring ||
    transfers.busy ||
    pref('private') === '1'
  )
    return false
  const revision = stamp,
    last = saving
  await last
  const prefs = await vaultRead('home')
  if (prefs !== policy) return false
  const raw = await vaultRead('planner')
  if ((raw || '{}') !== JSON.stringify(db) || raw.length > 2900000) return false
  return (
    last === saving &&
    stamp === revision &&
    !refreshing &&
    !pending &&
    !restoring &&
    !transfers.busy &&
    pref('private') !== '1'
  )
}
export const transfers = new Transfers()
export async function initialize() {
  const data = await vaultRead('planner')
  const legacy = (window as any).rustyProbe ? (window as any).rustyFixture || '' : pref('data')
  const parsed = JSON.parse(data || legacy || '{}')
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw Error('Unexpected profile format')
  if (protectedDevice && legacy) {
    if (!data) {
      await vaultSave('planner', legacy)
      if ((await vaultRead('planner')) !== legacy) throw Error('Cannot verify migration')
    }
    if (!(window as any).rustyProbe) localStorage.removeItem('rd:data')
  }
  if (protectedDevice && !pref('owner') && !(window as any).rustyProbe) {
    const account = JSON.parse((await vaultRead('account')) || 'null')
    if (
      account?.provisioned === true &&
      account.url === project.url &&
      account.key === project.key &&
      account.owner?.startsWith(project.url + '/')
    ) {
      save('url', account.url)
      save('key', account.key)
      save('remember', '1')
      save('owner', account.owner)
    }
  }
  db = parsed
}
export async function clearProfile() {
  if (phone) {
    native('pause')
    native('surfaces', '{}')
    native('widget', '')
  }
  await disconnect()
  await persist('home', '')
  await persist('quick', '')
  await persist('planner', '')
  localStorage.clear()
  location.reload()
}
const listeners = new Set<() => void>()
const events = new Set<() => void>()
let status = 'Local only',
  client: SupabaseClient | undefined,
  user = '',
  refreshing = false,
  pending = false
export function useData() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => {
        listeners.delete(cb)
      }
    },
    () => db,
  )
}
export function useConnection() {
  return useSyncExternalStore(
    (cb) => {
      events.add(cb)
      return () => {
        events.delete(cb)
      }
    },
    () => status,
  )
}
export function report(s: string) {
  status = s
  events.forEach((f) => f())
}
export const current = () => db
export const active = () => Object.values(db).filter((x) => !x.del)
export const getFlags = () => {
  if (cached === db) return cachedFlags
  cached = db
  return (cachedFlags = Object.fromEntries(
    active()
      .filter((t) => t.kind === 'flag')
      .map((t) => [t.title, !!t.done]),
  ))
}
function paint() {
  if (transfers.busy && !libraryAllowed()) transfers.revoke()
  const thisWrite = ++stamp
  const data = JSON.stringify(db)
  persist('planner', data).catch(() => {
    if (thisWrite === stamp) report('Save failed · export before closing')
  })
  listeners.forEach((f) => f())
}
export function write(...items: Item[]) {
  if (!items.length) return
  const d = { ...db }
  for (const i of items) {
    const rev = Math.max(Date.now(), (d[i.id]?.rev || 0) + 1, i.rev)
    const changeId = uid()
    d[i.id] = i.del
      ? { id: i.id, rev, changeId, del: true, title: '', mod: i.mod, kind: i.kind, at: i.at }
      : { ...i, rev, changeId }
  }
  db = d
  paint()
  queueSync()
}
export const erase = (i: Item) => write({ ...i, del: true })
export const setting = (key: string, v: string) => make('pref', key, { id: 'pref:' + key, value: v })
export function flip(key: string, value: boolean) {
  const changes = [make('flag', key, { id: 'flag:' + key, done: value })]
  if (value) {
    let parent = registry.get(key)?.parent
    while (parent) {
      changes.push(make('flag', parent, { id: 'flag:' + parent, done: true }))
      parent = registry.get(parent)?.parent
    }
  } else {
    const timer = db.timer
    if (
      timer &&
      !timer.del &&
      (key === db[timer.parent || '']?.feature ||
        key === 'integration.' + db[timer.parent || '']?.origin ||
        key === 'module.' + timer.mod ||
        key === 'feature.focus' ||
        key === 'feature.focus.pomodoro')
    )
      changes.push({ ...timer, del: true })
    if (
      ['module.assistant', 'module.assistant.chat', 'feature.routing'].includes(key) ||
      key.startsWith('provider.')
    ) {
      for (const j of active().filter(
        (x) =>
          x.kind === 'request' &&
          !x.done &&
          (!key.startsWith('provider.') || 'provider.' + x.provider === key),
      ))
        changes.push({ ...j, done: true, notes: 'Cancelled' })
      if (windows) void invoke('cancel')
    }
  }
  write(...changes)
}
export function notify(title: string, msg: string, permittedNow: () => boolean = () => true) {
  if (!on('feature.notifications', getFlags()) || pref('private') === '1') return
  if (on('feature.notifications.quiet_contexts', getFlags())) {
    const d = new Date(),
      t = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'),
      a = pref('quiet0', '23:00'),
      b = pref('quiet1', '07:00')
    if (a < b ? t >= a && t < b : t >= a || t < b) return
  }
  if (phone) native('notify', JSON.stringify({ title, msg }))
  if (windows)
    void import('@tauri-apps/plugin-notification').then(async (p) => {
      if ((await p.isPermissionGranted()) || (await p.requestPermission()) === 'granted')
        if (permittedNow() && on('feature.notifications', getFlags()) && pref('private') !== '1')
          p.sendNotification({ title, body: msg })
    })
}
export const syncGroups: Record<string, string> = {
  resource: 'Library',
  notice: 'Alerts',
  signal: 'Presence',
  task: 'Plans',
  goal: 'Plans',
  event: 'Plans',
  day: 'Plans',
  review: 'Plans',
  timer: 'Focus',
  session: 'Focus',
  log: 'Records',
  flag: 'Preferences',
  pref: 'Preferences',
  memo: 'Memory',
  request: 'AI queue',
  message: 'Chat',
}
export function enabledGroup(kind: string) {
  const group = syncGroups[kind]
  return (
    !!group &&
    pref(
      'sync:' + group,
      ['Library', 'Alerts', 'Presence', 'Memory', 'Chat', 'AI queue'].includes(group) ? '0' : '1',
    ) === '1'
  )
}
export function canSync(i: Item) {
  const g = syncGroups[i.kind]
  if (
    i.kind === 'signal' &&
    (!on('feature.notifications.active_device', getFlags()) || pref('private') === '1')
  )
    return false
  if (i.kind === 'notice' && !on('feature.notifications', getFlags())) return false
  if (i.kind === 'resource' && !i.del && (!i.share || !on('module.knowledge.selective_sync', getFlags())))
    return false
  if (i.origin && !i.del && !on('integration.' + i.origin + '.sync', getFlags())) return false
  if (
    !g ||
    (registry.get(i.title)?.scope === 'Device' && i.kind === 'flag') ||
    (i.kind === 'flag' && i.title.startsWith('provider.'))
  )
    return false
  if (i.kind === 'flag' && i.del) return false
  return enabledGroup(i.kind)
}
export function connected() {
  return !!client && !!user
}
let timer: number
export function queueSync() {
  if (!client) return
  clearTimeout(timer)
  timer = window.setTimeout(() => {
    void sync()
  }, 900)
}
export async function sync() {
  if (refreshing) {
    pending = true
    return
  }
  const c = client,
    uid = user
  if (!c || !uid) return
  refreshing = true
  const expired = Object.values(db).filter(
    (i) => i.kind === 'request' && !i.del && !i.done && i.expires && i.expires <= Date.now() && canSync(i),
  )
  if (expired.length) write(...expired.map((i) => ({ ...i, del: true })))
  try {
    await exchange(
      c,
      uid,
      () => client === c && uid === user,
      canSync,
      () => db,
      (remote) => {
        db = { ...db, ...remote }
        paint()
      },
      enabledGroup,
    )
    if (c === client)
      report('Synced · ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))
  } catch (e: any) {
    report('Pending sync · ' + e.message)
  } finally {
    refreshing = false
    if (pending) {
      pending = false
      queueSync()
    }
  }
}
export async function claim(item: Item) {
  const job = item.kind === 'request'
  if (!job && item.kind !== 'notice') return false
  const c = client
  if (!c || !user || !canSync(item) || pref('private') === '1') return !job
  if (job && !available(item, db[item.id], Date.now())) return false
  try {
    const { data, error } = await c.rpc('rustyday_try_claim', {
      p_key: job ? 'job:' + item.id : deliveryKey(item),
      p_expires: new Date(job ? item.expires! + 1000 : Date.now() + 86400000).toISOString(),
      p_revision: job ? item.rev : null,
    })
    if (error) throw error
    return (
      data === true && c === client && canSync(item) && (!job || available(item, db[item.id], Date.now()))
    )
  } catch {
    report('Coordination unavailable · check migration 003')
    return !job
  }
}
export async function disconnect() {
  transfers.revoke()
  const old = client
  clearTimeout(timer)
  pending = false
  client = undefined
  user = ''
  await persist('account', '')
  save('remember', '0')
  if (old) {
    await old.removeAllChannels()
    await old.auth.signOut({ scope: 'local' })
  }
  report('Local only')
}
export async function connect(url: string, key: string, email: string, password: string, remember = false) {
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url) || !key || key.startsWith('sb_secret_'))
    throw Error('Use your Supabase project URL and publishable key.')
  if (!email || !password) throw Error('Enter account details.')
  const { createClient } = await import('@supabase/supabase-js')
  const c = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: true, detectSessionInUrl: false },
  })
  const { data, error } = await c.auth.signInWithPassword({ email, password })
  if (error) throw error
  const owner = url.replace(/\/$/, '') + '/' + data.user.id
  if (pref('owner') && owner !== pref('owner')) {
    await c.auth.signOut({ scope: 'local' })
    throw Error('This local profile is linked to another account. Export and clear local data first.')
  }
  await disconnect()
  save('url', url)
  save('key', key)
  save('owner', owner)
  save('remember', remember && protectedDevice ? '1' : '0')
  await attach(c, data.user.id, data.session)
}
async function attach(
  c: SupabaseClient,
  id: string,
  session: { access_token: string; refresh_token: string },
) {
  user = id
  client = c
  const remember = (s: typeof session) => {
    if (c === client && protectedDevice && pref('remember') === '1') {
      const owner = pref('owner')
      void persist(
        'account',
        JSON.stringify({
          owner,
          url: pref('url'),
          key: pref('key'),
          access_token: s.access_token,
          refresh_token: s.refresh_token,
        }),
      ).catch(() => report('Could not remember session'))
    }
  }
  remember(session)
  c.auth.onAuthStateChange((event, session) => {
    if (client !== c) return
    if (event === 'TOKEN_REFRESHED' && session) remember(session)
    if (event === 'SIGNED_OUT') {
      client = undefined
      user = ''
      save('remember', '0')
      void persist('account', '')
      report('Sign in again')
    }
  })
  c.channel('planner')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'rustyday_records', filter: 'owner_id=eq.' + user },
      queueSync,
    )
    .subscribe()
  report('Connecting…')
  await sync()
}
let restoring = false
export async function restoreSession() {
  if (!protectedDevice || connected() || restoring || pref('remember') !== '1') return
  restoring = true
  try {
    const cached = JSON.parse((await vaultRead('account')) || 'null')
    if (
      !cached ||
      cached.owner !== pref('owner') ||
      cached.url !== pref('url') ||
      !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(cached.url)
    )
      return
    const { createClient } = await import('@supabase/supabase-js')
    const c = createClient(cached.url, cached.key, {
      auth: { persistSession: false, autoRefreshToken: true, detectSessionInUrl: false },
    })
    const { data, error } = await c.auth.setSession({
      access_token: cached.access_token,
      refresh_token: cached.refresh_token,
    })
    if (
      error ||
      !data.session ||
      !data.user ||
      cached.owner !== cached.url.replace(/\/$/, '') + '/' + data.user.id
    )
      throw Error()
    if (connected() || pref('remember') !== '1') {
      await c.auth.stopAutoRefresh()
      return
    }
    await attach(c, data.user.id, data.session)
  } catch {
    if (!connected()) report('Offline · reconnect or sign in again')
  } finally {
    restoring = false
  }
}
window.addEventListener('online', () => {
  if (client) queueSync()
  else if (pref('hello') !== '1') void restoreSession()
})
window.setInterval(() => {
  if (client && document.visibilityState === 'visible') queueSync()
}, 60000)

export function libraryAllowed() {
  return (
    !!client &&
    !!user &&
    pref('private') !== '1' &&
    on('module.knowledge.selective_sync', getFlags()) &&
    pref('sync:Library') === '1'
  )
}
export function withLibrary<T>(
  operation: (
    object: (id: string, action: 'upload' | 'download' | 'delete', file?: File) => Promise<Blob | undefined>,
    guard: () => void,
  ) => Promise<T>,
) {
  const c = client,
    owner = user
  if (!c || !owner || !libraryAllowed()) throw Error('Library transfer unavailable')
  return transfers.run(
    () => c === client && user === owner && libraryAllowed(),
    (guard, signal) =>
      operation((id, action, file) => transfer(c, owner, id, action, file, guard, signal), guard),
  )
}

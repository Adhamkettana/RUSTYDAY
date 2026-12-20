import project from './project.json'
import { clearProfile, protectedDevice } from './store'
import { Connections } from './connections'
import { Customize, Storage } from './surfaces'
import React, { useState } from 'react'
import {
  active,
  canSync,
  connect,
  connected,
  current,
  disconnect,
  flip,
  getFlags,
  native,
  phone,
  pref,
  queueSync,
  save,
  setting,
  sync,
  syncGroups,
  useConnection,
  windows,
  write,
} from './store'
import { registry, on } from './flags'
import { Dialog } from './editor'
import { Download, RefreshCw } from 'lucide-react'
import { type Item } from './engine'
import { invoke } from '@tauri-apps/api/core'
import capabilities from './capabilities.json'
export const available = (k: string) =>
  (k.startsWith('module.') && k.split('.').length === 2) || capabilities.includes(k)
export function Switch({
  name,
  desc,
  value,
  toggle,
  disabled = false,
}: {
  name: string
  desc?: string
  value: boolean
  toggle: (x: boolean) => void
  disabled?: boolean
}) {
  return (
    <label className="switch">
      <span>
        {name}
        <small>{desc}</small>
      </span>
      <input type="checkbox" checked={value} disabled={disabled} onChange={(e) => toggle(e.target.checked)} />
    </label>
  )
}
export function Settings({ notice, redraw }: { notice: (s: string) => void; redraw: () => void }) {
  const ar = pref('ui') === 'ar',
    tr = (en: string, eg: string) => (ar ? eg : en)
  const [tab, go] = useState('Preferences'),
    [q, query] = useState(''),
    [group, filter] = useState('module'),
    [busy, set] = useState(false)
  const state = useConnection(),
    flags = getFlags()
  const local = (k: string, v: string) => {
    save(k, v)
    redraw()
  }
  function numeric(title: string, k: string, init: number, min: number, max: number) {
    return (
      <label>
        {title}
        <input
          key={current()['pref:' + k]?.rev}
          type="number"
          min={min}
          max={max}
          defaultValue={current()['pref:' + k]?.value || init}
          onBlur={(e) => {
            const n = Math.round(Math.max(min, Math.min(max, Number(e.target.value) || min)))
            if (n !== Number(current()['pref:' + k]?.value || init)) write(setting(k, String(n)))
            e.target.value = String(n)
          }}
        />
      </label>
    )
  }
  const list = [...registry.values()].filter(
    (v) =>
      v.key.startsWith(group + '.') &&
      (q ? (v.name + v.key + v.behavior).toLowerCase().includes(q.toLowerCase()) : true),
  )
  function backup() {
    const text = JSON.stringify(
      {
        app: 'RUSTYDAY',
        version: 1,
        items: active().filter((t) => t.kind !== 'timer' && t.kind !== 'request'),
      },
      null,
      2,
    )
    if (phone) {
      native('export', text)
      return
    }
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' })),
      a = document.createElement('a')
    a.href = url
    a.download = 'RUSTYDAY-backup.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 5000)
  }
  async function restore(file: File) {
    try {
      const j = JSON.parse(await file.text())
      if (
        j.app !== 'RUSTYDAY' ||
        j.version !== 1 ||
        !Array.isArray(j.items) ||
        !j.items.every(
          (i: Item) =>
            typeof i.title === 'string' &&
            typeof i.mod === 'string' &&
            typeof i.id === 'string' &&
            i.id.length <= 160 &&
            Number.isFinite(i.at) &&
            Number.isFinite(i.rev),
        )
      )
        throw Error()
      const items = j.items.filter(
        (i: Item) =>
          !current()[i.id] &&
          [
            'task',
            'log',
            'goal',
            'memo',
            'review',
            'day',
            'event',
            'resource',
            'session',
            'message',
          ].includes(i.kind),
      )
      if (items.length > 20000) throw Error()
      if (
        confirm('Add ' + items.length + ' new records? Current items and permissions will stay as they are.')
      ) {
        for (let i = 0; i < items.length; i += 200) write(...items.slice(i, i + 200))
        notice('Import complete.')
      }
    } catch {
      notice('Select a valid RUSTYDAY backup.')
    }
  }
  return (
    <div className="stack">
      <div className="wrap preference-tabs">
        {['Preferences', 'Display', 'Features', 'Connections', 'Privacy', 'Storage', 'Sync'].map((t, i) => (
          <button
            key={t}
            aria-pressed={tab === t}
            className={tab === t ? 'primary' : 'outline'}
            onClick={() => go(t)}
          >
            {ar ? ['التفضيلات', 'العرض', 'الخصائص', 'الربط', 'الخصوصية', 'التخزين', 'المزامنة'][i] : t}
          </button>
        ))}
      </div>
      {tab === 'Connections' && <Connections notice={notice} />}
      {tab === 'Display' && <Customize redraw={redraw} />}
      {tab === 'Storage' && <Storage redraw={redraw} />}
      {tab === 'Preferences' && (
        <>
          <section className="card stack">
            <h2>{tr('Planning defaults', 'إعدادات التخطيط')}</h2>
            <div className="pair">
              {numeric(
                tr('Daily work capacity · minutes', 'الوقت المتاح في اليوم بالدقايق'),
                'budget',
                360,
                15,
                1200,
              )}
              {numeric(tr('Preparation · minutes', 'وقت التجهيز بالدقايق'), 'prep', 60, 0, 240)}
            </div>
            <div className="pair">
              {numeric(tr('Focus · minutes', 'التركيز بالدقايق'), 'focus', 50, 1, 180)}
              {numeric(tr('Break · minutes', 'الراحة بالدقايق'), 'rest', 10, 1, 60)}
            </div>
            <small>
              {tr(
                'Changes apply when you leave the field. Preparation applies at your next wake-up. The daily capacity is a starting estimate.',
                'التعديل بيتحفظ لما تخرج من الخانة. وقت التجهيز هيتطبق أول ما تصحى المرة الجاية. الوقت المتاح تقدير مبدئي.',
              )}
            </small>
            <div className="pair">
              <label>
                {tr('Briefing language', 'لغة ملخّص اليوم')}
                <select value={pref('lang', 'ar')} onChange={(e) => local('lang', e.target.value)}>
                  <option value="ar">{tr('Egyptian Arabic', 'عربي مصري')}</option>
                  <option value="en">English</option>
                </select>
              </label>
              <label>
                {tr('Voice input', 'لغة الإملاء')}
                <select value={pref('speech', 'ar-EG')} onChange={(e) => local('speech', e.target.value)}>
                  <option value="ar-EG">{tr('Egyptian Arabic', 'عربي مصري')}</option>
                  <option value="en-US">English</option>
                </select>
              </label>
            </div>
            <label>
              {tr('Speech speed', 'سرعة الكلام')}
              <input
                type="range"
                min=".6"
                max="1.5"
                step=".1"
                value={pref('speed', '1')}
                onChange={(e) => local('speed', e.target.value)}
              />
            </label>
            <Switch
              name={tr('Compact layout', 'تصميم مضغوط')}
              value={pref('compact') === '1'}
              toggle={(v) => local('compact', v ? '1' : '0')}
            />
            <Switch
              name={tr('Light theme', 'ألوان فاتحة')}
              value={pref('theme') === 'light'}
              toggle={(v) => local('theme', v ? 'light' : 'dark')}
            />
            <label>
              {tr('Today layout', 'ترتيب شاشة النهارده')}
              <select value={pref('layout', 'balanced')} onChange={(e) => local('layout', e.target.value)}>
                <option value="balanced">{tr('Focus first', 'التركيز الأول')}</option>
                <option value="schedule">{tr('Timeline first', 'المواعيد الأول')}</option>
                <option value="list">{tr('Checklist first', 'المهام الأول')}</option>
              </select>
            </label>
          </section>
          {phone && (
            <section className="card stack">
              <h2>{tr('Phone permissions', 'أذونات التليفون')}</h2>
              <button className="outline" onClick={() => native('notifyPermission')}>
                {tr('Allow notifications', 'اسمح بالإشعارات')}
              </button>
              <button className="outline" onClick={() => native('usage')}>
                {tr('Manage usage access', 'إدارة إذن الاستخدام')} ·{' '}
                {native('accessStatus') === 'allowed' ? tr('Granted', 'مسموح') : tr('Not granted', 'مقفول')}
              </button>
              <small>
                {tr(
                  'Enable Wake detection and Android system in Features. A background job checks for ten unlocked minutes with an activity signal. You can correct it when you open the app. Optional movement detection runs for 3.5 seconds on resume.',
                  'من الخصائص شغّل اكتشاف الصحوة ونظام أندرويد. بنراجع لو استخدمت التليفون ١٠ دقايق متواصلة بعد فتح القفل. تقدر تعدّل الوقت لما تفتح التطبيق. لو فعّلت رصد الحركة بيشتغل ٣ ثواني ونص لما ترجع للتطبيق.',
                )}
              </small>
              <button className="outline" onClick={() => native('lock')}>
                {tr('Manage device unlock', 'إعدادات فتح القفل')}
              </button>
            </section>
          )}
          {windows && (
            <section className="card stack">
              <h2>{tr('Windows activity', 'النشاط على ويندوز')}</h2>
              <small>
                Only executable names are checked locally while focusing. Enable Windows system, Activity
                awareness, App usage and Digital wellbeing to monitor. No keystrokes, titles or screenshots.
              </small>
              <label>
                Distracting executable names, separated by commas
                <input
                  placeholder="game.exe, player.exe"
                  value={pref('distractions')}
                  onChange={(e) => local('distractions', e.target.value)}
                />
              </label>
            </section>
          )}
        </>
      )}
      {tab === 'Features' && (
        <div className="card stack">
          <h2>{tr('Feature manager', 'إدارة الخصائص')}</h2>
          <small>
            Each supported switch operates independently inside its parent. Enabling a child also enables its
            parent. Planned switches are shown for transparency and stay inactive.
          </small>
          <div className="pair">
            <select
              value={group}
              onChange={(e) => {
                filter(e.target.value)
                query('')
              }}
            >
              {Object.entries({
                module: 'Lifestyle modules',
                integration: 'Integrations',
                feature: 'App features',
                provider: 'PC providers',
                future: 'Deferred',
              }).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <input placeholder="Find a feature" value={q} onChange={(e) => query(e.target.value)} />
          </div>
          {list.map((v) => {
            const works = available(v.key)
            return (
              <div key={v.key} className={v.parent ? 'child' : ''}>
                <Switch
                  name={v.name}
                  value={works && on(v.key, flags)}
                  desc={
                    works
                      ? (v.key === 'feature.voice.wake_word'
                          ? 'Foreground desktop listening when explicitly started and supported.'
                          : v.key === 'feature.voice.local_speech'
                            ? 'Egyptian Arabic Whisper runs locally. Install it from Assistant → Dictate. Microphone access is requested only when you start.'
                            : v.key === 'feature.voice.cloud_speech'
                              ? 'Android system online speech when explicitly chosen. Audio may be processed online; the app confirms every launch and never falls back automatically.'
                              : v.key === 'feature.automation.purchase'
                                ? 'Review an HTTPS checkout in a browser. No transaction.'
                                : v.key === 'feature.automation.external_message'
                                  ? 'Open a draft in your mail app. You control sending.'
                                  : v.key.startsWith('integration.') &&
                                      !v.parent &&
                                      !['integration.windows', 'integration.android'].includes(v.key)
                                    ? v.key === 'integration.github'
                                      ? 'Public issue preview and selected task import'
                                      : 'Selected metadata only · no live service connection'
                                    : v.behavior) +
                        ' · ' +
                        v.scope
                      : (v.release === 'Deferred' ? 'Deferred' : 'Planned') + ' · ' + v.key
                  }
                  disabled={!works}
                  toggle={(x) => flip(v.key, x)}
                />
              </div>
            )
          })}
        </div>
      )}
      {tab === 'Privacy' && (
        <div className="card stack">
          <h2>Privacy and data</h2>
          <small>
            {protectedDevice
              ? 'Planner records are protected by ' +
                (windows ? 'your Windows user account.' : 'Android Keystore.')
              : 'Browser test mode stores records locally without device encryption.'}{' '}
            Settings and exported JSON are not encrypted.
          </small>
          {windows && (
            <Switch
              name="Windows Hello"
              desc="Verify at launch and when reopening from the tray. Uses the Windows credential prompt. Device protection is applied separately to planner records."
              value={pref('hello') === '1'}
              toggle={async (v) => {
                try {
                  if (await invoke<boolean>('hello')) local('hello', v ? '1' : '0')
                  else notice('Verification cancelled.')
                } catch {
                  notice('Windows Hello unavailable on this device.')
                }
              }}
            />
          )}
          <Switch
            name="Private mode"
            desc="Pause local activity observation, provider calls and notifications. Existing planner sync is managed separately."
            value={pref('private') === '1'}
            toggle={(v) => {
              local('private', v ? '1' : '0')
              if (v && windows) void invoke('cancel')
            }}
          />
          <p>
            Only add study metadata. RUSTYDAY does not analyze uploaded material. AI requests are opt-in and
            may go to remote services through your installed tools.
          </p>
          <button className="outline" onClick={backup}>
            <Download size={17} />
            Export local records
          </button>
          <small>Plain JSON. Keep this file private. Excludes pending AI jobs and live timers.</small>
          <label>
            Import new records
            <input
              type="file"
              accept="application/json"
              onChange={(e) => {
                if (e.target.files?.length) void restore(e.target.files[0])
              }}
            />
          </label>
          <button
            className="outline"
            onClick={() => {
              if (
                confirm('Clear local data and unlink this device? Synced copies will remain in Supabase.')
              ) {
                void clearProfile().catch(() => notice('Could not clear all records. Retry when unlocked.'))
              }
            }}
          >
            Clear local profile
          </button>
        </div>
      )}
      {tab === 'Sync' && (
        <div className="card stack">
          <div className="between">
            <h2>Supabase</h2>
            <small>{state}</small>
          </div>
          <p>
            Use the same Supabase project and account on both devices. Apply the included sync migration
            first. Sign-in merges enabled local categories with this account. Saving a session is optional.
            Disconnect clears the saved session on this device.
          </p>
          {connected() ? (
            <div className="wrap">
              <button className="primary" onClick={() => void sync()}>
                <RefreshCw size={16} />
                Sync now
              </button>
              <button className="outline" onClick={() => void disconnect()}>
                Disconnect
              </button>
            </div>
          ) : (
            <form
              onSubmit={async (e) => {
                e.preventDefault()
                const data = new FormData(e.currentTarget)
                const field = (s: string) => String(data.get(s) || '')
                set(true)
                try {
                  await connect(
                    field('url').trim(),
                    field('key').trim(),
                    field('email'),
                    field('password'),
                    data.has('remember'),
                  )
                } catch (e: any) {
                  notice(e.message)
                } finally {
                  set(false)
                }
              }}
            >
              <label>
                Project URL
                <input
                  type="url"
                  required
                  name="url"
                  defaultValue={pref('url', project.url)}
                  placeholder="https://your-project.supabase.co"
                />
              </label>
              <label>
                Publishable key
                <input
                  name="key"
                  required
                  defaultValue={pref('key', project.key)}
                  placeholder="sb_publishable_…"
                />
              </label>
              <div className="pair">
                <label>
                  Email
                  <input name="email" required type="email" />
                </label>
                <label>
                  Password
                  <input required name="password" type="password" />
                </label>
              </div>
              {protectedDevice && (
                <label className="checkrow">
                  <input type="checkbox" name="remember" />
                  Remember sign-in using device-protected storage
                </label>
              )}
              <button disabled={busy} className="primary">
                Sign in and sync
              </button>
            </form>
          )}
          <h3>Data categories</h3>
          <small>Turning a category off stops new transfers. Existing copies remain on both sides.</small>
          {[...new Set(Object.values(syncGroups))].map((g) => (
            <Switch
              key={g}
              name={g}
              value={
                pref(
                  'sync:' + g,
                  ['Library', 'Presence', 'Alerts', 'Memory', 'Chat', 'AI queue'].includes(g) ? '0' : '1',
                ) === '1'
              }
              toggle={(v) => {
                local('sync:' + g, v ? '1' : '0')
                queueSync()
              }}
            />
          ))}
        </div>
      )}
    </div>
  )
}

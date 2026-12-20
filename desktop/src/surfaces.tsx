import React, { useState, useEffect } from 'react'
import { type Item, make, minute, hour, parseCapture, pretty, fmtDay, formatTime } from './engine'
import {
  getFlags,
  save,
  pref,
  active,
  write,
  erase,
  phone,
  windows,
  native,
  connected,
  syncGroups,
} from './store'
import { on, nameOf, registry } from './flags'
import { fresh } from './editor'
import { invoke } from '@tauri-apps/api/core'
const sections = ['Focus', 'Schedule', 'Checklist', 'Goals']
type Layout = { name: string; order: string[]; wide: string[] }
const layouts = (): Layout[] => JSON.parse(pref('layouts', '[]'))
const enabled = (k: string) => on(k, getFlags())
export function Widgets({ children }: { children: React.ReactNode }) {
  const config =
    enabled('feature.dashboard.named_layouts') && layouts().find((v) => v.name === pref('selectedLayout'))
  return (
    <div className={'grid2 widgets ' + (!config ? pref('layout', 'balanced') : '')}>
      {React.Children.map(children, (el, i) =>
        config && React.isValidElement(el)
          ? React.cloneElement(el as React.ReactElement<any>, {
              style: {
                order: config.order.indexOf(sections[i]),
                gridColumn: config.wide.includes(sections[i]) ? '1/-1' : undefined,
              },
            })
          : el,
      )}
    </div>
  )
}
export function Capture({ edit }: { edit: (t: Item) => void }) {
  const [text, set] = useState('')
  return (
    <form
      className="capture"
      onSubmit={(e) => {
        e.preventDefault()
        const s = text.trim()
        if (!s) return
        edit(parseCapture(s) || { ...fresh('task'), title: s })
        set('')
      }}
    >
      <input
        aria-label="Plan a change"
        placeholder="What changed?  ·  Dinner 18:00–19:00"
        maxLength={300}
        value={text}
        onChange={(e) => set(e.target.value)}
      />
      <button className="primary" disabled={!text.trim()}>
        Plan
      </button>
    </form>
  )
}
export function Customize({ redraw }: { redraw: () => void }) {
  const local = (k: string, v: string) => {
    save(k, v)
    redraw()
  }
  const device = phone && enabled('feature.android.samsung') ? JSON.parse(native('samsung') || '{}') : null
  const saved = layouts()
  const selected = saved.find((v) => v.name === pref('selectedLayout'))
  const [draft, set] = useState<Layout>(selected || { name: 'Study', order: sections, wide: [] })
  const move = (i: number, j: number) => {
    const order = [...draft.order]
    order.splice(j, 0, order.splice(i, 1)[0])
    set({ ...draft, order })
  }
  return (
    <>
      <div className="card stack">
        <h2>This device</h2>
        {(windows || phone) && (
          <div className="inset stack">
            <h3>Daily dashboard</h3>
            <label className="checkrow">
              <input
                type="checkbox"
                checked={pref('returnToday', '1') === '1'}
                onChange={(e) => local('returnToday', e.target.checked ? '1' : '0')}
              />
              {pref('ui') === 'ar'
                ? 'اقفل المحرر بعد الحفظ لما أرجع للنهارده'
                : 'Release the editor when I return to Today'}
            </label>
            <small>
              With native Today enabled, select Today after editing to reclaim memory. Pending changes,
              monitoring, and undo can keep the editor open.
            </small>
            {windows && (
              <label className="checkrow">
                <input
                  type="checkbox"
                  checked={pref('nativeHome', '1') === '1'}
                  onChange={(e) => {
                    if (e.target.checked) save('miniDefault', '0')
                    local('nativeHome', e.target.checked ? '1' : '0')
                  }}
                />
                Start with the native Windows dashboard
              </label>
            )}
            <small>
              Today syncs plans, focus, records and reminders while open with a remembered account. Open
              Planner for other categories, connected services, imported records and account settings. Restart
              to switch.
            </small>
            {phone && (
              <>
                <label className="checkrow">
                  <input
                    type="checkbox"
                    checked={pref('nativeToday', '1') === '1'}
                    onChange={(e) => local('nativeToday', e.target.checked ? '1' : '0')}
                  />
                  Use native Android Today
                </label>
                <small>
                  The Android dashboard uses the same planner and local records. Switch this off for custom
                  card layouts.
                </small>
              </>
            )}
            <label className="checkrow">
              <input
                type="checkbox"
                checked={pref('mini') === '1'}
                onChange={(e) => local('mini', e.target.checked ? '1' : '0')}
              />
              Save a protected summary for quick viewing
            </label>
            {phone && (
              <>
                <label className="checkrow">
                  <input
                    type="checkbox"
                    checked={pref('deadlineAlarms') === '1'}
                    onChange={(e) => local('deadlineAlarms', e.target.checked ? '1' : '0')}
                  />
                  Offline reminders for tasks and departures
                </label>
                <small>
                  {pref('sync:Alerts') === '1'
                    ? 'Paused while Alerts sync is on.'
                    : !enabled('feature.notifications') || !enabled('feature.android')
                      ? 'Enable Android and Notifications in Features.'
                      : 'Allow notifications. Android schedules the next 64 deadlines within seven days, about ten minutes early. Delivery may be delayed. Only times are saved for alarms.'}
                </small>
              </>
            )}
            {windows && (
              <label className="checkrow">
                <input
                  type="checkbox"
                  checked={pref('idleSync') === '1'}
                  onChange={(e) => local('idleSync', e.target.checked ? '1' : '0')}
                />
                Release the dashboard on close and sync when reopened
              </label>
            )}
            {windows && pref('idleSync') === '1' && (
              <small>
                Use a remembered sign-in to reconnect automatically. Active monitoring and AI can keep the
                dashboard loaded.
              </small>
            )}
            {windows && pref('mini') === '1' && (
              <label className="checkrow">
                <input
                  type="checkbox"
                  checked={pref('miniDefault') === '1'}
                  onChange={(e) => {
                    if (e.target.checked) save('nativeHome', '0')
                    local('miniDefault', e.target.checked ? '1' : '0')
                  }}
                />
                Start with Today mini
              </label>
            )}
            <small>
              {windows
                ? 'Close the local dashboard, then choose Today mini from the tray.'
                : 'Open Today mini from the launcher shortcuts.'}{' '}
              The summary expires after 24 hours. Open the planner for live changes. Unavailable in private
              mode or with app lock.
            </small>
          </div>
        )}
        <label>
          Interface language
          <select value={pref('ui', 'en')} onChange={(e) => local('ui', e.target.value)}>
            <option value="en">English</option>
            <option value="ar">العربية · navigation and Today</option>
          </select>
        </label>
        {device && (
          <div className="inset stack">
            <h3>{device.samsung ? 'Samsung Galaxy' : 'Android'} battery and app access</h3>
            <p>
              Battery saver · {device.saver ? 'On' : 'Off'} ·{' '}
              {device.unrestricted ? 'Unrestricted background' : 'System managed'}
            </p>
            <small>
              On Galaxy, check Background usage limits if your scheduled wake checks are delayed. Settings
              stay under your control.
            </small>
            <div className="wrap">
              <button className="chip" onClick={() => native('deviceSettings')}>
                App settings
              </button>
              <button className="chip" onClick={() => native('batterySettings')}>
                Battery saver
              </button>
            </div>
          </div>
        )}
        <label>
          Accent
          <select value={pref('accent')} onChange={(e) => local('accent', e.target.value)}>
            <option value="">Sunrise</option>
            <option value="ocean">Ocean</option>
            <option value="sage">Sage</option>
          </select>
        </label>
        {windows && (
          <>
            {enabled('feature.observation.app_usage') && (
              <>
                <small>
                  During focus only. Enter executable names separated by commas. Exclusions take priority.
                  Only classification and elapsed seconds are stored.
                </small>
                {['studyApps', 'practiceApps', 'excluded'].map((k, i) => (
                  <label key={k}>
                    {['Study applications', 'Practice applications', 'Never observe'][i]}
                    <input value={pref(k)} onChange={(v) => local(k, v.target.value)} />
                  </label>
                ))}
              </>
            )}
            {enabled('feature.desktop.launcher') && (
              <label>
                Global capture shortcut
                <select value={pref('hotkey')} onChange={(e) => local('hotkey', e.target.value)}>
                  <option value="">Off</option>
                  {['R', 'J', 'D', 'Q', 'K'].map((v) => (
                    <option key={v} value={v}>
                      Ctrl + Alt + {v}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {enabled('feature.desktop.multiple_monitors') && (
              <label>
                Widget on the active display
                <select value={pref('corner')} onChange={(e) => local('corner', e.target.value)}>
                  <option value="">Top right</option>
                  <option value="left">Top left</option>
                </select>
              </label>
            )}
            <small>
              Enable the floating widget or focus overlay in Features → Desktop. A running local timer can
              continue in the tray without loading the dashboard. Live cloud sync and foreground monitoring
              need the window process.
            </small>
          </>
        )}
        {enabled('feature.notifications.quiet_contexts') && (
          <div className="pair">
            {['Quiet from', 'Quiet until'].map((name, i) => (
              <label key={name}>
                {name}
                <input
                  type="time"
                  value={pref('quiet' + i, i ? '07:00' : '23:00')}
                  onChange={(e) => local('quiet' + i, e.target.value)}
                />
              </label>
            ))}
          </div>
        )}
        {['Alerts', 'Reports'].map((label) => (
          <label key={label}>
            {label} language
            <select
              value={pref('language' + label, 'en')}
              onChange={(e) => local('language' + label, e.target.value)}
            >
              <option value="en">English</option>
              <option value="ar">العربية المصرية</option>
            </select>
          </label>
        ))}
      </div>
      {enabled('feature.dashboard.named_layouts') && (
        <section className="card stack">
          <h2>Dashboard layouts</h2>
          <div className="wrap">
            <button className={!selected ? 'primary' : 'outline'} onClick={() => local('selectedLayout', '')}>
              Default
            </button>
            {saved.map((v) => (
              <button
                key={v.name}
                className={selected?.name === v.name ? 'primary' : 'outline'}
                onClick={() => {
                  set(v)
                  local('selectedLayout', v.name)
                }}
              >
                {v.name}
              </button>
            ))}
          </div>
          <label>
            Layout name
            <input
              value={draft.name}
              maxLength={32}
              onChange={(e) => set({ ...draft, name: e.target.value })}
            />
          </label>
          {draft.order.map((name, i) => (
            <div
              className="between"
              key={name}
              draggable
              onDragStart={(e) => e.dataTransfer.setData('text/plain', name)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault()
                const j = draft.order.indexOf(e.dataTransfer.getData('text/plain'))
                if (j >= 0) move(j, i)
              }}
            >
              <span>{name}</span>
              <div className="wrap">
                <button
                  className="chip"
                  onClick={() =>
                    set({
                      ...draft,
                      wide: draft.wide.includes(name)
                        ? draft.wide.filter((n) => n !== name)
                        : [...draft.wide, name],
                    })
                  }
                >
                  {draft.wide.includes(name) ? 'Full' : 'Half'}
                </button>
                <button aria-label={'Move ' + name + ' up'} disabled={!i} onClick={() => move(i, i - 1)}>
                  ↑
                </button>
                <button
                  aria-label={'Move ' + name + ' down'}
                  disabled={i === 3}
                  onClick={() => move(i, i + 1)}
                >
                  ↓
                </button>
              </div>
            </div>
          ))}
          <div className="wrap">
            <button
              className="primary"
              disabled={!draft.name.trim()}
              onClick={() => {
                save('layouts', JSON.stringify([...saved.filter((v) => v.name !== draft.name), draft]))
                local('selectedLayout', draft.name)
              }}
            >
              Save layout
            </button>
            {selected && (
              <button
                onClick={() => {
                  save('layouts', JSON.stringify(saved.filter((v) => v.name !== selected.name)))
                  local('selectedLayout', '')
                }}
              >
                Remove layout
              </button>
            )}
          </div>
        </section>
      )}
    </>
  )
}
export function Storage({ redraw }: { redraw: () => void }) {
  const [group, set] = useState('Records')
  const records = active().filter((i) => syncGroups[i.kind] === group)
  const [age, change] = useState(90)
  const stale = records.filter((i) => i.at < Date.now() - age * 24 * hour && !i.pin)
  const audit = active()
    .filter((i) => i.kind === 'audit')
    .slice(-25)
    .reverse()
  return (
    <section className="card stack">
      <h2>Storage and history</h2>
      <small>
        Approximate local JSON size · {Math.ceil(new Blob([JSON.stringify(active())]).size / 1024)} KiB
        excluding deletion records
      </small>
      <label>
        Category
        <select value={group} onChange={(e) => set(e.target.value)}>
          {[...new Set(Object.values(syncGroups))]
            .filter((g) => !['Preferences', 'Focus', 'Plans', 'AI queue'].includes(g))
            .map((g) => (
              <option key={g}>{g}</option>
            ))}
        </select>
      </label>
      <p>
        {records.length} records · {new Blob([JSON.stringify(records)]).size} bytes
      </p>
      <label>
        Retention review, days
        <input type="number" min={1} max={3650} value={age} onChange={(e) => change(+e.target.value)} />
      </label>
      <div className="wrap">
        <button
          className="outline"
          disabled={!records.length}
          onClick={() => {
            const text = JSON.stringify({ app: 'RUSTYDAY', version: 1, items: records }, null, 2)
            if (phone) return native('export', text)
            const a = document.createElement('a')
            a.href = URL.createObjectURL(new Blob([text]))
            a.download = group + '.json'
            a.click()
            setTimeout(() => URL.revokeObjectURL(a.href), 5000)
          }}
        >
          Export category
        </button>
        <button
          className="outline"
          disabled={!stale.length || age < 1}
          onClick={() => {
            if (confirm('Delete ' + stale.length + ' unpinned ' + group + ' records? Deletions can sync.'))
              write(...stale.map((i) => ({ ...i, del: true })))
          }}
        >
          Remove {stale.length} old records
        </button>
      </div>
      <small>Deleting progress records can change goal totals. Pinned memories are retained.</small>
      <h3>Action history</h3>
      {audit.map((i) => (
        <div className="between" key={i.id}>
          <span>{i.title}</span>
          <small>
            {fmtDay(i.at)} · {formatTime(i.at)}
          </small>
          <button onClick={() => erase(i)}>Forget</button>
        </div>
      ))}
    </section>
  )
}
export function Native({
  timer,
  next,
  privateMode,
  version,
  flags,
  locked,
  connection,
}: {
  timer?: Item
  next?: Item
  privateMode: boolean
  version: number
  flags: Record<string, boolean>
  locked: boolean
  connection: string
}) {
  const e = (k: string) => on(k, flags)
  useEffect(() => {
    if (!windows) return
    const observe = e('feature.observation.app_usage') && e('integration.windows') && !privateMode
    const hidden = privateMode || locked || pref('hello') === '1'
    const key =
      e('feature.desktop.launcher') && e('feature.desktop.quick_capture') && e('module.tasks.quick_capture')
        ? pref('hotkey')
        : ''
    void invoke('companion', {
      mode: {
        end: timer?.end || 0,
        notify: !privateMode && e('feature.notifications') && !e('feature.notifications.quiet_contexts'),
        floating: !hidden && e('feature.desktop.floating_widget'),
        overlay: !hidden && e('feature.desktop.focus_overlay'),
        hide: e('feature.desktop.fullscreen_hide'),
        corner: e('feature.desktop.multiple_monitors') && pref('corner') === 'left',
        key: key ? key.charCodeAt(0) : 0,
        label: hidden ? '' : e('feature.desktop.desktop_widgets') ? next?.title || 'Ready' : 'Today',
      },
    })
    void invoke('keep_alive', {
      active:
        (connected() && pref('idleSync') !== '1') ||
        !!((observe || e('feature.notifications.quiet_contexts')) && timer?.end),
    })
  }, [timer?.end, next?.title, flags, privateMode, version, locked, connection])
  useEffect(() => {
    if (!phone) return
    const a = (n: string) => e('feature.android.' + n) && !privateMode
    native(
      'surfaces',
      JSON.stringify({
        arabic: pref('ui') === 'ar',
        motion:
          e('feature.observation.movement') &&
          e('integration.android') &&
          e('module.sleep.wake_detection') &&
          !privateMode,
        tile: a('quick_tiles'),
        mini: pref('mini') === '1' && e('feature.android') && e('feature.dashboard') && !privateMode,
        shortcuts: a('shortcuts'),
        dynamic: a('dynamic_widgets') && a('home_widgets'),
        actions: a('lock_screen'),
        wake: e('module.sleep.wake_detection') && e('integration.android') && !privateMode,
        charging: e('feature.observation.charging') && e('integration.android') && !privateMode,
        quiet: e('feature.notifications.quiet_contexts'),
        from: pref('quiet0', '23:00'),
        until: pref('quiet1', '07:00'),
        sounds: e('feature.notifications.sounds'),
        ar: pref('languageAlerts') === 'ar',
        local:
          !privateMode &&
          !e('feature.voice.quiet_mode') &&
          e('feature.voice.push_to_talk') &&
          e('feature.voice.local_speech'),
        cloud:
          !privateMode &&
          !e('feature.voice.quiet_mode') &&
          e('feature.voice.push_to_talk') &&
          e('feature.voice.cloud_speech'),
        healthPreview: !privateMode && e('integration.samsung_health') && e('integration.android') && e('module.fitness'),
        private: privateMode,
      }),
    )
  }, [flags, privateMode, version])
  return null
}

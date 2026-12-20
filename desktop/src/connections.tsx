import { ConnectorPicker } from './connectorPicker'
import { Catalogue } from './catalogueForm'
import { HealthTools, SpotifyControls, DiscordQuiet } from './deviceTools'
import { desktopSources, phoneSources } from './usage'
import { phone, native } from './store'
import React, { useState } from 'react'
import { type Item, make, minute, localDate, cap, parseCapture, pretty } from './engine'
import { registry, on, nameOf } from './flags'
import { current, write, active, flip, getFlags, windows, pref, save, erase } from './store'
import { validURL } from './domain'
import { invoke } from '@tauri-apps/api/core'
const ExtensionPicker = React.lazy(() => import('./extensionPicker'))
const IssuePicker = React.lazy(() => import('./issuePicker').then((m) => ({ default: m.IssuePicker })))
const services = [...registry.values()].filter((r) => r.key.startsWith('integration.') && !r.parent)
const destinations: Record<string, string> = {
  youtube: 'https://www.youtube.com/',
  udemy: 'https://www.udemy.com/',
  htb_academy: 'https://academy.hackthebox.com/',
  github: 'https://github.com/',
  discord: 'https://discord.com/app',
  spotify: 'https://open.spotify.com/',
  steam: 'https://store.steampowered.com/',
  telegram: 'https://web.telegram.org/',
  whatsapp: 'https://web.whatsapp.com/',
  notion: 'https://www.notion.so/',
}
const kinds: Record<string, string> = {
  chrome: 'courses',
  edge: 'courses',
  firefox: 'courses',
  youtube: 'courses',
  htb_academy: 'courses',
  udemy: 'courses',
  github: 'projects',
  vscode: 'projects',
  discord: 'social',
  steam: 'leisure',
  spotify: 'leisure',
  samsung_health: 'fitness',
  obsidian: 'knowledge',
  notion: 'tasks',
  explorer: 'knowledge',
}
export function Connections({ notice }: { notice: (s: string) => void }) {
  const ar = pref('ui') === 'ar',
    tr = (en: string, eg: string) => (ar ? eg : en)
  const [peek, setPeek] = useState<{ minutes: number; source: string; at: number }>()
  const [version, reload] = useState(0)
  const [source, set] = useState('chrome'),
    [text, change] = useState(''),
    [link, url] = useState(''),
    [goal, select] = useState(''),
    [qty, amount] = useState(1),
    [preview, show] = useState<Item[]>([])
  const flags = getFlags(),
    e = (k: string) => on(k, flags)
  const name = 'integration.' + source
  const mod = kinds[source] || 'tasks'
  const list = active().filter((i) => i.origin === source)
  const goals = active().filter((i) => i.kind === 'goal' && !i.done && e('module.' + i.mod))
  const [folder, label] = useState(''),
    [receipt, setReceipt] = useState(''),
    [dest, addr] = useState(''),
    [draft, compose] = useState(''),
    [cart, shop] = useState('')
  const [kind, mode] = useState('task')
  function reset() {
    setPeek(undefined)
    setReceipt('')
    change('')
    url('')
    show([])
    select('')
    amount(1)
    mode('task')
  }
  function stage() {
    if (link && !validURL(link)) return notice('Enter an HTTPS address.')
    const labels = text
      .split('\n')
      .map((v) => v.trim())
      .filter(Boolean)
    if (!labels.length || labels.length > 100 || labels.some((v) => v.length > 160))
      return notice('Use 1–100 labels up to 160 characters each.')
    const g = goals.find((i) => i.id === goal)
    if (kind === 'progress' && (!g || qty <= 0)) return notice('Choose a goal and a positive amount.')
    const rows = labels.map((s) => {
      const item =
        kind === 'task'
          ? parseCapture(s) || make('task', s, { minutes: 25 })
          : kind === 'progress'
            ? make('log', s, { amount: qty, goal: g?.id, unit: g?.unit || 'Units', mod: g?.mod || mod })
            : kind === 'link'
              ? make('resource', s, { mod: 'knowledge', unit: 'Link', feature: 'module.knowledge.links' })
              : make('log', s, { unit: kind, amount: qty, mod })
      return { ...item, origin: source, url: link || undefined }
    })
    if (rows.some((r) => !e('module.' + r.mod) || (r.feature && !e(r.feature))))
      return notice('Enable the destination area and its tools first.')
    show(rows)
  }
  function progress() {
    try {
      const r = JSON.parse(receipt)
      if (
        r.format !== 'RUSTYDAY-progress-1' ||
        typeof r.title !== 'string' ||
        !Number.isInteger(r.amount) ||
        r.amount <= 0 ||
        r.amount > 9999 ||
        !/^[a-f0-9-]{36}$/i.test(r.id) ||
        typeof r.host !== 'string'
      )
        throw Error()
      const g = goals.find((g) => g.id === goal)
      if (!g) return notice('Choose a goal to credit.')
      if (current()['browser:' + r.id]) return notice('This receipt has already been imported.')
      show([
        make('log', r.title.slice(0, 80), {
          id: 'browser:' + r.id,
          goal: g.id,
          amount: r.amount,
          unit: g.unit,
          origin: source,
          mod: g.mod,
          feature: 'module.courses.browser_progress',
          reason: r.host.slice(0, 120),
        }),
      ])
    } catch {
      notice('Paste a receipt from the RUSTYDAY browser extension.')
    }
  }
  const action = async (name: string, description: string) => {
    if (pref('private') === '1' || !confirm(description + '?')) return
    try {
      const result = await invoke<string>('desktop_action', { action: name, label: folder })
      write(make('audit', description, { mod: 'assistant' }))
      notice(result)
    } catch (x) {
      notice(String(x))
    }
  }
  const open = async (target: string) => {
    if (pref('private') === '1' || !confirm('Open ' + target + '?')) return
    try {
      if (windows) await invoke('browse', { url: target })
      else if ((window as any).Rusty) (window as any).Rusty.send('external', target)
      else window.open(target, '_blank', 'noopener,noreferrer')
      write(make('audit', 'Approved opening ' + nameOf(name), { mod: 'assistant' }))
    } catch {
      notice('No browser available.')
    }
  }
  return (
    <>
      <section className="card stack">
        <h2>{tr('Selected metadata', 'اختار البيانات')}</h2>
        <p>
          {tr(
            'Enter labels yourself or enable a preview for a specific source. Each connection explains what it reads. Lesson materials stay out of RUSTYDAY.',
            'اكتب العناوين بنفسك أو فعّل المعاينة لمصدر معيّن. كل خدمة بتوضّح البيانات اللي بتقراها. مش بنفتح محتوى الدروس.',
          )}
        </p>
        <label>
          {tr('Source', 'المصدر')}
          <select
            value={source}
            onChange={(v) => {
              set(v.target.value)
              reset()
            }}
          >
            {services.map((r) => (
              <option key={r.key} value={r.key.slice(12)}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        {['', '.sync', '.ai_context'].map((suffix, i) => (
          <label className="checkrow" key={suffix}>
            <input
              type="checkbox"
              checked={e(name + suffix)}
              disabled={!!suffix && !e(name)}
              onChange={(v) => flip(name + suffix, v.target.checked)}
            />
            {
              [
                tr('Enable this source', 'شغّل المصدر ده'),
                tr(
                  'Allow selected records to sync with the category',
                  'اسمح بمزامنة البيانات اللي اخترتها مع القسم',
                ),
                tr(
                  'Allow an aggregate count in reviewed AI context',
                  'اسمح بإضافة العدد بس لملخّص المساعد بعد المراجعة',
                ),
              ][i]
            }
          </label>
        ))}
        {e(name) && (
          <>
            {windows && Object.values(desktopSources).includes(source) && (
              <div className="inset stack">
                <label className="checkrow">
                  <input
                    type="checkbox"
                    checked={pref('usage:' + source) === '1'}
                    onChange={(v) => {
                      save('usage:' + source, v.target.checked ? '1' : '0')
                      reload(version + 1)
                    }}
                  />
                  Count {nameOf(name)} foreground time during Windows focus sessions
                </label>
                <small>
                  Device only · sampled every 15 seconds. Paused after two minutes without input. Enable
                  Windows system and App usage under Features. Excluded apps and private mode are skipped.
                </small>
              </div>
            )}
            {phone && phoneSources.includes(source) && (
              <div className="inset stack">
                <h3>Android foreground time</h3>
                <small>
                  Estimate from today's app switches, available with Android system, App usage and Usage
                  Access. No health data or lesson progress is inferred. Saving replaces the same day's
                  estimate.
                </small>
                <button
                  className="outline"
                  disabled={
                    !e('integration.android') ||
                    !e('feature.observation.app_usage') ||
                    pref('private') === '1'
                  }
                  onClick={() => {
                    const result = native('usageMinutes', source)
                    if (!/^\d+$/.test(result || '')) {
                      setPeek(undefined)
                      notice('Check Usage Access in Preferences.')
                      return
                    }
                    setPeek({ minutes: Number(result), source, at: Date.now() })
                  }}
                >
                  Preview time for {nameOf(name)}
                </button>
                {peek &&
                  peek.source === source &&
                  pref('private') !== '1' &&
                  e('integration.android') &&
                  e('feature.observation.app_usage') && (
                    <button
                      disabled={!peek.minutes || !e('module.' + mod)}
                      className="primary"
                      onClick={() => {
                        if (
                          native('accessStatus') !== 'allowed' ||
                          localDate(peek.at) !== localDate(Date.now())
                        ) {
                          setPeek(undefined)
                          notice('Preview again.')
                          return
                        }
                        write(
                          make('log', nameOf(name) + ' · Android time', {
                            id: 'usage:android:' + source + ':' + localDate(peek.at),
                            mod,
                            at: peek.at,
                            unit: 'App minutes',
                            amount: peek.minutes,
                            origin: source,
                            feature: 'feature.observation.app_usage',
                          }),
                        )
                        setPeek(undefined)
                        notice('Saved app time.')
                      }}
                    >
                      Save {peek.minutes} min to {nameOf('module.' + mod)}
                    </button>
                  )}
                {!e('module.' + mod) && <small>Enable {nameOf('module.' + mod)} to save.</small>}
              </div>
            )}
            {windows && ['youtube', 'telegram', 'notion'].includes(source) && (
              <ConnectorPicker key={'preview-' + source} source={source} />
            )}
            {['udemy', 'htb_academy', 'youtube'].includes(source) && e('module.courses.outline_import') && (
              <Catalogue key={'courses-' + source} source={source} />
            )}
            {source === 'custom' && (
              <React.Suspense fallback={null}>
                <ExtensionPicker />
              </React.Suspense>
            )}
            {source === 'spotify' && <SpotifyControls />}
            {source === 'samsung_health' && <HealthTools />}
            {source === 'discord' && <DiscordQuiet />}
            {source === 'github' && (
              <React.Suspense fallback={null}>
                <IssuePicker />
              </React.Suspense>
            )}
            {destinations[source] && (
              <button className="outline" onClick={() => open(destinations[source])}>
                Open {nameOf(name)}
              </button>
            )}
            {e('module.courses.browser_progress') && ['chrome', 'edge', 'firefox'].includes(source) && (
              <details className="inset">
                <summary>Browser progress</summary>
                <label>
                  Receipt from extension
                  <textarea
                    maxLength={800}
                    value={receipt}
                    onChange={(v) => {
                      setReceipt(v.target.value)
                      show([])
                    }}
                  />
                </label>
                <label>
                  Destination goal
                  <select
                    value={goal}
                    onChange={(v) => {
                      select(v.target.value)
                      show([])
                    }}
                  >
                    <option value="">Choose goal</option>
                    {goals.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.title}
                      </option>
                    ))}
                  </select>
                </label>
                <button className="outline" onClick={progress}>
                  Review progress
                </button>
              </details>
            )}
            <label>
              Import as
              <select
                value={kind}
                onChange={(v) => {
                  mode(v.target.value)
                  show([])
                }}
              >
                <option value="task">Tasks or time ranges</option>
                <option value="link">Library links</option>
                <option value="progress">Goal progress</option>
                {[
                  'Minutes',
                  'Lessons',
                  'Steps',
                  'Training minutes',
                  'Gaming minutes',
                  'Recovery hours',
                  'Pages',
                ].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            {kind === 'progress' && (
              <label>
                Credit goal
                <select
                  value={goal}
                  onChange={(v) => {
                    select(v.target.value)
                    show([])
                  }}
                >
                  <option value="">Choose a goal</option>
                  {goals.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.title}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {!['task', 'link'].includes(kind) && (
              <label>
                Amount per row
                <input
                  type="number"
                  value={qty}
                  min={0}
                  max={100000}
                  onChange={(v) => {
                    amount(cap(+v.target.value, 0, 100000))
                    show([])
                  }}
                />
              </label>
            )}
            <label>
              Labels only · one per line
              <textarea
                maxLength={16000}
                rows={4}
                value={text}
                onChange={(v) => {
                  change(v.target.value)
                  show([])
                }}
              />
            </label>
            <label>
              Optional source address
              <input
                type="url"
                value={link}
                onChange={(v) => {
                  url(v.target.value)
                  show([])
                }}
              />
            </label>
            <button
              className="outline"
              disabled={!text.trim() || (kind === 'link' && !link) || (kind === 'progress' && !goal)}
              onClick={stage}
            >
              Preview import
            </button>
            {!!preview.length && (
              <div className="inset stack">
                {preview.map((i) => (
                  <small key={i.id}>
                    {i.title} · {i.kind} · {nameOf('module.' + i.mod)}{' '}
                    {i.goal &&
                      ' · ' +
                        i.amount +
                        ' ' +
                        i.unit +
                        ' → ' +
                        goals.find((g) => g.id === i.goal)?.title}{' '}
                    {list.some((t) => t.title === i.title) ? ' · possible duplicate' : ''}
                  </small>
                ))}
                <button
                  className="primary"
                  onClick={() => {
                    const live = getFlags()
                    if (
                      pref('private') === '1' ||
                      !on(name, live) ||
                      preview.some(
                        (r) =>
                          r.origin !== source ||
                          !on('module.' + r.mod, live) ||
                          (r.feature && !on(r.feature, live)),
                      )
                    )
                      return notice('Settings changed. Review the import again.')
                    if (preview.some((t) => current()[t.id])) return notice('Already imported.')
                    write(
                      ...preview,
                      make('audit', 'Imported ' + preview.length + ' from ' + nameOf(name), {
                        mod: 'assistant',
                      }),
                    )
                    reset()
                    notice('Selected records saved.')
                  }}
                >
                  Approve {preview.length} records
                </button>
              </div>
            )}
            <h3>{list.length} imported</h3>
            {list.slice(-30).map((i) => (
              <div className="entry" key={i.id}>
                <span className="grow">{i.title}</span>
                {i.url && validURL(i.url) && <button onClick={() => open(i.url!)}>Open</button>}
                <button
                  onClick={() => {
                    if (confirm('Remove this record?')) erase(i)
                  }}
                >
                  Remove
                </button>
              </div>
            ))}
          </>
        )}
      </section>
      {windows && e('module.assistant.computer_actions') && e('feature.automation') && (
        <section className="card stack">
          <h2>Desktop actions</h2>
          <small>
            Review each launch. Commands, arguments and file paths cannot be supplied by an AI response.
          </small>
          {e('feature.automation.open_application') && (
            <div className="wrap">
              {['Calculator', 'Notepad', 'Explorer'].map((app) => (
                <button
                  className="outline"
                  disabled={pref('private') === '1'}
                  key={app}
                  onClick={async () => {
                    if (!confirm('Launch ' + app + ' on this computer?')) return
                    try {
                      await invoke('launch_tool', { name: app })
                      write(make('audit', 'Opened ' + app, { mod: 'assistant' }))
                    } catch {
                      notice('Could not launch ' + app)
                    }
                  }}
                >
                  {app}
                </button>
              ))}
            </div>
          )}
          {e('feature.automation.close_application') && (
            <div className="wrap">
              {['Calculator', 'Notepad'].map((app) => (
                <button
                  key={app}
                  className="outline"
                  onClick={async () => {
                    if (
                      pref('private') === '1' ||
                      !confirm('Ask the ' + app + ' window opened here to close? Save any work first.')
                    )
                      return
                    try {
                      await invoke('request_close', { name: app })
                      write(make('audit', 'Requested close · ' + app, { mod: 'assistant' }))
                    } catch {
                      notice('No directly launched window available.')
                    }
                  }}
                >
                  Close {app}
                </button>
              ))}
            </div>
          )}
          {e('feature.automation.manage_files') && (
            <div className="inset">
              <label>
                New study folder in Documents / RUSTYDAY
                <input maxLength={65} value={folder} onChange={(v) => label(v.target.value)} />
              </label>
              <button
                className="outline"
                disabled={!folder.trim()}
                onClick={() => action('folder', 'Create folder ' + folder)}
              >
                Create folder
              </button>
            </div>
          )}
          {e('feature.automation.system_action') && (
            <div className="wrap">
              {['display', 'sound', 'power'].map((v) => (
                <button key={v} className="chip" onClick={() => action(v, 'Open ' + v + ' settings')}>
                  {v} settings
                </button>
              ))}
            </div>
          )}
          {e('feature.automation.external_message') && (
            <form
              className="inset"
              onSubmit={async (v) => {
                v.preventDefault()
                if (
                  pref('private') === '1' ||
                  !confirm(
                    'Open the draft in your default mail app for ' +
                      dest +
                      '? Nothing will be sent automatically.',
                  )
                )
                  return
                try {
                  await invoke('draft_mail', { address: dest, body: draft })
                  write(make('audit', 'Opened an email draft', { mod: 'assistant' }))
                } catch {
                  notice('Check the email address and default email app.')
                }
              }}
            >
              <label>
                Email address
                <input type="email" required value={dest} onChange={(v) => addr(v.target.value)} />
              </label>
              <label>
                Message draft
                <textarea value={draft} maxLength={400} required onChange={(v) => compose(v.target.value)} />
              </label>
              <button className="outline">Review draft in mail app</button>
            </form>
          )}
          {e('feature.automation.purchase') && (
            <div className="inset">
              <label>
                Purchase review link
                <input type="url" value={cart} onChange={(v) => shop(v.target.value)} />
              </label>
              <small>Review price and payment yourself in your browser. RUSTYDAY cannot place orders.</small>
              <button className="outline" disabled={!validURL(cart)} onClick={() => open(cart)}>
                Open checkout for review
              </button>
            </div>
          )}
          {e('feature.automation.open_resource') && (
            <div className="wrap">
              {active()
                .filter(
                  (i) =>
                    i.kind === 'resource' &&
                    i.url &&
                    validURL(i.url) &&
                    e('module.knowledge.links') &&
                    (!i.origin || e('integration.' + i.origin)),
                )
                .map((i) => (
                  <button className="chip" key={i.id} onClick={() => open(i.url!)}>
                    {i.title}
                  </button>
                ))}
            </div>
          )}
        </section>
      )}
    </>
  )
}

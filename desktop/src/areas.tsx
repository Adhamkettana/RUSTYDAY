import { project } from './projection'
import { prerequisites } from './engine'
import { Library } from './library'
import React, { useState } from 'react'
import { type Item, make, pretty, fmtDay, localDate, plusDay, minute, midnight } from './engine'
import { trend, forms, template, roadmap, scenarios, rating, duplicate, validURL } from './domain'
import { on, nameOf } from './flags'
import { write, flip, getFlags, pref, save, windows, native, phone, current } from './store'
import { invoke } from '@tauri-apps/api/core'
import { weekly } from './adapt'
type Props = { items: Item[]; edit: (x: Item) => void; commit: (x: Item[]) => void }
export function Workbench({ area, items, edit, commit }: { area: string } & Props) {
  const [query, find] = useState(''),
    [unit, pick] = useState('')
  const enabled = (k: string) => on(k, getFlags()),
    key = (k: string) => 'module.' + area + '.' + k
  const rows = items.filter((i) => i.mod === area)
  const tools = forms[area] || []
  const now = Date.now(),
    week = weekly(items, area, now),
    options = Object.keys(week.group)
  const metric = options.includes(unit) ? unit : options[0]
  const data = trend(rows, area, metric, now)
  const limit = rows
    .filter((r) => r.kind === 'log' && r.unit === 'Weekly budget')
    .sort((a, b) => b.at - a.at)[0]?.amount
  const resources = rows.filter((i) => i.kind === 'resource' && i.phase !== 'file')
  return (
    <>
      {tools.length > 0 && (
        <div className="inset stack">
          <div className="wrap">
            {tools.map(
              (f) =>
                enabled(key(f[0])) && (
                  <button key={f[0]} className="outline" onClick={() => edit(template(area, f, now))}>
                    + {nameOf(key(f[0]))}
                  </button>
                ),
            )}
          </div>
          <details>
            <summary>Area tools</summary>
            {tools.map(([n]) => (
              <label className="checkrow" key={n}>
                <input
                  type="checkbox"
                  checked={enabled(key(n))}
                  onChange={(e) => flip(key(n), e.target.checked)}
                />
                {nameOf(key(n))}
              </label>
            ))}
          </details>
        </div>
      )}
      {area === 'finance' && enabled(key('budgets')) && limit !== undefined && (
        <section className="inset">
          <h3>Rolling seven-day budget</h3>
          <progress max={limit || 1} value={week.group.Expenses || 0} />
          <p>
            {(limit - (week.group.Expenses || 0)).toFixed(2)} remaining from {limit}
          </p>
        </section>
      )}
      {area === 'habits' && enabled(key('streaks')) && (
        <div className="stack">
          {Array.from(new Set(rows.filter((t) => t.kind === 'task').map((i) => i.title))).map((title) => {
            const days = new Set(
              rows.filter((t) => t.title === title && t.doneAt).map((t) => localDate(t.doneAt!)),
            )
            let count = 0,
              cursor = days.has(localDate(now)) ? now : plusDay(now, -1)
            while (days.has(localDate(cursor))) {
              count++
              cursor = plusDay(cursor, -1)
            }
            return (
              <div key={title} className="between">
                <strong>{title}</strong>
                <span>{count} consecutive days</span>
              </div>
            )
          })}
        </div>
      )}
      {area === 'knowledge' && (
        <>
          {enabled(key('selective_sync')) && <Library items={items} />}
          {enabled(key('metadata_search')) && (
            <input
              placeholder="Find a title, domain or linked task"
              value={query}
              onChange={(e) => find(e.target.value)}
            />
          )}
          {resources
            .filter(
              (i) =>
                !enabled(key('metadata_search')) ||
                [i.title, i.url, items.find((j) => j.id === i.parent)?.title]
                  .join(' ')
                  .toLowerCase()
                  .includes(query.toLowerCase()),
            )
            .map((i) => (
              <div key={i.id} className="entry">
                <button className="itemName" onClick={() => edit(i)}>
                  <strong>{i.title}</strong>
                  <small>
                    {items.find((j) => j.id === i.parent)?.title || 'Unassigned'} ·{' '}
                    {i.share ? 'Selected for sync' : 'Local'}{' '}
                    {resources.some((b) => duplicate(i, b)) ? ' · Possible duplicate' : ''}
                  </small>
                </button>
                {i.url && enabled(key('links')) && <button onClick={() => openResource(i)}>Open link</button>}
              </div>
            ))}
        </>
      )}
      {area === 'sleep' &&
        enabled(key('corrections')) &&
        rows
          .filter((x) => x.kind === 'day')
          .sort((a, b) => b.start! - a.start!)
          .slice(0, 7)
          .map((x) => (
            <div key={x.id} className="entry">
              <button className="itemName" onClick={() => edit(x)}>
                {localDate(x.start!, true).replace('T', ' · ')}
                <small>{x.reason || 'Wake time'} · Edit</small>
              </button>
              {enabled(key('nap_detection')) && (
                <button
                  className="outline"
                  onClick={() => {
                    if (!confirm('Treat this day start as a nap and reopen the previous day if needed?'))
                      return
                    const prior = rows
                      .filter((i) => i.kind === 'day' && i.start! < x.start!)
                      .sort((a, b) => b.start! - a.start!)[0]
                    const newer = rows.some((i) => i.kind === 'day' && i.start! > x.start!)
                    commit([
                      { ...x, del: true },
                      make('log', 'Corrected nap', {
                        mod: area,
                        unit: 'Nap minutes',
                        amount: Math.max(1, Math.min(180, Math.round(((x.end || now) - x.start!) / minute))),
                        at: x.start,
                      }),
                      ...(!newer && prior && prior.reason === 'Inferred boundary'
                        ? [{ ...prior, end: undefined, reason: 'Corrected' }]
                        : []),
                    ])
                  }}
                >
                  Was a nap
                </button>
              )}
            </div>
          ))}
      {metric && (
        <div className="inset">
          <div className="between">
            <h3>Last 7 days</h3>
            <select className="compact" value={metric} onChange={(e) => pick(e.target.value)}>
              {options.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          </div>
          <div className="columns">
            {data.map((d) => (
              <div key={d.label}>
                <small>{+d.v.toFixed(1)}</small>
                <span style={{ height: Math.max(2, (d.v * 66) / Math.max(1, ...data.map((v) => v.v))) }} />
                <small>{d.label.slice(-2)}</small>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  )
}
export async function openResource(t: Item) {
  if (!t.url || !validURL(t.url) || !confirm('Open this address in your browser?\n' + t.url)) return
  try {
    if (phone) native('external', t.url)
    else if (windows) await invoke('browse', { url: t.url })
    else window.open(t.url, '_blank', 'noopener,noreferrer')
    write(make('audit', 'Opened approved link', { mod: t.mod, parent: t.id }))
  } catch {
    alert('Could not open the browser.')
  }
}
export function Roadmap({ items, edit, commit, budget }: { budget: number } & Props) {
  const now = Date.now(),
    goals = items.filter((g) => g.kind === 'goal')
  const [show, toggle] = useState(false)
  const deps = on('module.goals.dependencies', getFlags())
  if (!goals.length) return null
  return (
    <section className="card stack">
      <div className="between">
        <h2>Roadmap</h2>
        {on('module.goals.scenarios', getFlags()) && (
          <button className="outline" onClick={() => toggle(!show)}>
            Compare plans
          </button>
        )}
      </div>
      {show && <Plans items={items} budget={budget} />}
      {roadmap(goals, items, now).map(({ g, f, prev, waiting, deadline, marks }) => (
        <details key={g.id}>
          <summary>
            {g.title} · {g.done ? 'Complete' : deps && waiting ? 'Waiting' : f.left + ' ' + g.unit + ' left'}{' '}
            · {fmtDay(deadline)}
          </summary>
          {deps && prerequisites(g).length > 0 && (
            <div className="between">
              <small>
                {g.override ? 'Manual override' : g.mode === 'any' ? 'Requires any' : 'Requires all'} ·{' '}
                {prerequisites(g)
                  .map(
                    (v) =>
                      v.percent + '% of ' + (goals.find((n) => n.id === v.id)?.title || 'unavailable goal'),
                  )
                  .join(' / ')}
              </small>
              <button className="outline" onClick={() => edit(g)}>
                Change
              </button>
            </div>
          )}
          <div className="wrap">
            {marks.map((m, i) => (
              <button
                className="chip"
                key={i}
                onClick={() =>
                  edit({
                    ...template('projects', ['milestones', 'task', 'units', f.cost]),
                    feature: undefined,
                    mod: g.mod,
                    title: g.title + ' · reach ' + m.qty + ' ' + g.unit,
                    goal: g.id,
                    amount: 1,
                    due: m.at,
                  })
                }
              >
                + {m.qty} by {fmtDay(m.at)}
              </button>
            ))}
          </div>
          <small>Choose a checkpoint to schedule a task. {g.buffer || 0} buffer days.</small>
          {g.url && on('module.courses.url_import', getFlags()) && (
            <button className="outline" onClick={() => openResource(g)}>
              Open course
            </button>
          )}
          {g.outline?.slice(0, 150).map((title, i) => (
            <div className="entry" key={i}>
              <span className="grow">
                {i < f.count ? '✓ ' : ''}
                {title}
              </span>
              {on('feature.revision', getFlags()) && (
                <button
                  onClick={() =>
                    edit(make('review', title, { mod: g.mod, parent: g.id, minutes: 15, due: now }))
                  }
                >
                  + Review
                </button>
              )}
            </div>
          ))}
        </details>
      ))}
    </section>
  )
}
export function Plans({ items, budget }: { items: Item[]; budget: number }) {
  const plans = React.useMemo(() => project(items, budget, Date.now(), getFlags()), [items, budget])
  return (
    <div className="stack">
      <small>
        Next 120 days · uses known tasks, fixed events, travel, rest and recorded focus. Future days assume
        the same preparation window. Nothing changes unless you edit your plan.
      </small>
      {plans.every((p) => p.risk > 0) && (
        <p className="alert">
          Every option has a conflict. Check the dates, minimums and prerequisites below.
        </p>
      )}
      {plans.map((s) => (
        <div className="inset stack" key={s.label}>
          <h3>
            {s.label} · {pretty(s.capacity)} / day
          </h3>
          <small>
            {s.risk ? s.risk + ' goals at risk' : 'Within the projected budget'} · {pretty(s.loads[0] || 0)}{' '}
            scheduled today
          </small>
          <div className="wrap">
            {s.loads.slice(0, 7).map((n, i) => (
              <span className="chip" key={i}>
                D{i + 1} · {pretty(n)}
              </span>
            ))}
          </div>
          {s.rows.map((r) => (
            <div className="between" key={r.g.id}>
              <span>
                {r.g.title}
                <small> · today {pretty(r.today)}</small>
              </span>
              <small className={r.finish > r.due || !r.finish || r.missed ? 'accent' : ''}>
                {r.blocked
                  ? 'Waiting on prerequisite'
                  : r.f.missed.length
                    ? 'Completion checks pending'
                    : r.finish
                      ? fmtDay(r.finish) + (r.finish > r.due ? ' · late' : '')
                      : 'Beyond forecast'}
                {r.missed ? ' · minimum missed on ' + r.missed + ' days' : ''}
              </small>
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}
export function Recall({ t, commit }: { t: Item[]; commit: Props['commit'] }) {
  const flags = getFlags(),
    [score, set] = useState(''),
    item = t[0]
  const grade = (n: number) => {
    commit([rating(item, n, Date.now(), on('feature.revision.spaced_review', flags))])
    set('')
  }
  return (
    <div className="stack">
      {on('feature.revision.self_ratings', flags) && (
        <div className="wrap">
          {['Again', 'Hard', 'Good', 'Easy'].map((s, i) => (
            <button key={s} className="outline" onClick={() => grade([20, 55, 80, 95][i])}>
              {s}
            </button>
          ))}
        </div>
      )}
      {on('feature.revision.manual_results', flags) && (
        <form
          className="wrap"
          onSubmit={(e) => {
            e.preventDefault()
            grade(+score)
          }}
        >
          <input
            style={{ width: 135 }}
            type="number"
            placeholder="Test result %"
            required
            min={0}
            max={100}
            value={score}
            onChange={(e) => set(e.target.value)}
          />
          <button className="outline">Record score</button>
        </form>
      )}
      {item.history?.length && (
        <small>
          Recall · {item.history.slice(-5).join('% → ')}% · {item.step ? item.step + ' days' : '15 minutes'}
        </small>
      )}
    </div>
  )
}

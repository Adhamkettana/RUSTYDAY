import { prerequisites } from './engine'
import { duplicate, validURL } from './domain'
import React, { useState } from 'react'
import { X, Trash2 } from 'lucide-react'
import { make, uid, localDate, type Item, cycle, minute, hour, plusDay } from './engine'
import { modules, on, metrics } from './flags'
import { active, write, getFlags, erase, current } from './store'
import { Dialog, fresh, titles } from './editor'
export default function Editor({
  initial,
  close,
  commit,
}: {
  initial: Item
  close: () => void
  commit: (items: Item[]) => void
}) {
  const [x, set] = useState(initial),
    [err, error] = useState('')
  const [outline, setOutline] = useState((x.outline || []).join('\n')),
    [criteria, setCriteria] = useState((x.criteria || []).join('\n'))
  const change = (patch: Partial<Item>) => set({ ...x, ...patch })
  const k = x.kind,
    goal = k === 'goal',
    event = k === 'event',
    task = k === 'task',
    log = k === 'log',
    day = k === 'day'
  const flags = getFlags(),
    editing = !!current()[x.id]
  const choices = modules.filter((m) => on(m.key, flags))
  const goals = active().filter((i) => i.kind === 'goal' && i.id !== x.id && on('module.' + i.mod, flags))
  const number = (key: keyof Item, label: string, min = 0, max = 100000, step = 1) => (
    <label>
      {label}
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        value={Number(x[key] ?? min)}
        onChange={(e) => change({ [key]: Number(e.target.value) })}
      />
    </label>
  )
  const date = (key: 'due' | 'start' | 'end', label: string) => (
    <label>
      {label}
      <input
        type="datetime-local"
        value={x[key] ? localDate(x[key]!, true) : ''}
        onChange={(e) => change({ [key]: e.target.value ? new Date(e.target.value).getTime() : undefined })}
      />
    </label>
  )
  const save = (e: React.FormEvent) => {
    e.preventDefault()
    if (!on('module.' + x.mod, flags)) {
      error('Enable this module first or choose another area.')
      return
    }
    if (!x.title.trim() && !day) {
      error('Give this item a name.')
      return
    }
    if (event && (!x.start || !x.end || x.end <= x.start)) {
      error('Set an end after the start. Include the next date for overnight events.')
      return
    }
    if (
      day &&
      (!x.start ||
        x.start > Date.now() ||
        (initial.end && !x.end) ||
        (x.end && (x.start >= x.end || x.end > Date.now())))
    ) {
      error('Choose a past wake time before the end of the day.')
      return
    }
    if (goal && (!x.due || !x.unit?.trim() || cycle(x, goals))) {
      error('Check your target date, units and prerequisites.')
      return
    }
    if (log && x.goal && !goals.find((g) => g.id === x.goal)) {
      error('Select an active goal.')
      return
    }
    if (x.url && !validURL(x.url)) return error('Enter an HTTPS address without account details.')
    if (
      k === 'resource' &&
      active().some((i) => duplicate(x, i)) &&
      !confirm('A resource with this name or link exists. Keep both?')
    )
      return
    if (x.mod === 'wellness' && log && x.unit?.endsWith('/ 5') && (!x.amount || x.amount > 5))
      return error('Choose a score from 1 to 5.')
    const result = { ...x, title: day ? 'Study day' : x.title.trim() }
    if (k === 'memo' && x.phase === 'working' && !x.expires) result.expires = Date.now() + 6 * hour
    if (k === 'memo' && x.phase === 'short_term' && !x.expires) result.expires = Date.now() + 7 * 24 * hour
    if (goal) {
      const lines = (s: string) =>
        s
          .split('\n')
          .map((v) => v.trim())
          .filter(Boolean)
      result.outline = lines(outline)
      result.criteria = Array.from(new Set(lines(criteria)))
      if (result.criteria.length > 50) {
        error('Keep the checklist to 50 requirements or fewer.')
        return
      }
      if (result.outline.length) result.total = result.outline.length
      if ((result.amount || 0) > result.total!) {
        error('Starting progress exceeds the total.')
        return
      }
    }
    const list = [result]
    if (
      !editing &&
      event &&
      on('module.schedule.recurring_events', flags) &&
      x.repeat &&
      x.repeat !== 'none'
    ) {
      const period = x.repeat === 'weekly' ? 7 : 1
      for (let i = 1; i < Number(x.step || 4); i++)
        list.push({
          ...result,
          id: uid(),
          start: plusDay(x.start!, period * i),
          end: plusDay(x.end!, period * i),
          parent: x.id,
        })
    }
    commit(list)
    close()
  }
  return (
    <Dialog title={(editing ? 'Edit ' : 'New ') + titles[k].toLowerCase()} close={close}>
      <form className="edit-form" onSubmit={save}>
        <div className="editor-fields stack">
          {!day && (
            <label>
              Name
              <input
                autoFocus={!initial.title}
                required
                maxLength={180}
                placeholder={
                  goal ? 'e.g. JavaScript course' : event ? 'e.g. Final exam' : 'What do you want to do?'
                }
                value={x.title}
                onChange={(e) => change({ title: e.target.value })}
              />
            </label>
          )}
          {!day && k !== 'memo' && k !== 'resource' && !x.feature && (
            <label>
              Area
              <select
                value={x.mod}
                onChange={(e) =>
                  change({ mod: e.target.value, ...(log ? { unit: metrics[e.target.value]?.[0] } : {}) })
                }
              >
                {!on('module.' + x.mod, flags) && <option value={x.mod}>{x.mod} (off)</option>}
                {choices.map((m) => (
                  <option value={m.key.slice(7)} key={m.key}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {day && (
            <>
              {date('start', 'I woke up at')}
              {initial.end && date('end', 'Day ended at')}
              {number('minutes', 'Preparation time in minutes', 0, 240)}
            </>
          )}
          {event && (
            <>
              <div className="pair">
                {date('start', 'Starts')}
                {date('end', 'Ends')}
              </div>
              {on('module.schedule.travel_buffers', flags) &&
                number('travel', 'Travel minutes each way', 0, 480)}
              {!editing && on('module.schedule.recurring_events', flags) && (
                <div className="pair">
                  <label>
                    Repeat
                    <select
                      value={x.repeat || 'none'}
                      onChange={(e) => change({ repeat: e.target.value, step: 4 })}
                    >
                      <option value="none">Once</option>
                      <option value="daily">Daily</option>
                      <option value="weekly">Weekly</option>
                    </select>
                  </label>
                  {x.repeat && x.repeat !== 'none' && number('step', 'Occurrences', 1, 90)}
                </div>
              )}
            </>
          )}
          {goal && (
            <>
              <div className="pair">
                <label>
                  Unit
                  <input value={x.unit} onChange={(e) => change({ unit: e.target.value })} />
                </label>
                {number('total', 'Target units', 1)}
              </div>
              <div className="pair">
                {number('amount', 'Previously completed')}
                {(x.mod !== 'courses' || on('module.courses.minimums', flags)) &&
                  number('min', 'Daily minimum')}
              </div>
              <div className="pair">
                <label hidden={x.mod === 'courses' && !on('module.courses.minimums', flags)}>
                  Minimum measured in
                  <select
                    value={x.minimumMode || 'units'}
                    onChange={(e) => change({ minimumMode: e.target.value })}
                  >
                    <option value="units">Content units</option>
                    <option value="time">Minutes, rounded up to units</option>
                    <option value="percentage">% of total</option>
                    <option value="adaptive">Adaptive pace</option>
                  </select>
                </label>
                {number('buffer', 'Buffer days', 0, 90)}
              </div>
              {on('module.goals.dependencies', flags) && goals.length > 0 && (
                <details open={!!prerequisites(x).length}>
                  <summary>Prerequisites · {prerequisites(x).length}</summary>
                  <label>
                    Unlock rule
                    <select
                      value={x.mode || 'all'}
                      onChange={(e) => change({ mode: e.target.value as 'all' | 'any' })}
                    >
                      <option value="all">Meet all requirements</option>
                      <option value="any">Meet any requirement</option>
                    </select>
                  </label>
                  {goals.map((g) => {
                    const entries = prerequisites(x),
                      edge = entries.find((v) => v.id === g.id)
                    const update = (percent: number) =>
                      change({
                        depends: undefined,
                        percent: undefined,
                        gates: [
                          ...entries.filter((n) => n.id !== g.id),
                          ...(percent ? [{ id: g.id, percent }] : []),
                        ],
                      })
                    return (
                      <div key={g.id} className="pair">
                        <label className="checkrow">
                          <input
                            type="checkbox"
                            checked={!!edge}
                            onChange={(e) => update(e.target.checked ? 100 : 0)}
                          />
                          {g.title}
                        </label>
                        {edge && (
                          <label>
                            Unlock at %
                            <input
                              type="number"
                              min="1"
                              max="100"
                              value={edge.percent}
                              onChange={(e) => update(Math.max(1, Math.min(100, +e.target.value)))}
                            />
                          </label>
                        )}
                      </div>
                    )
                  })}
                  {prerequisites(x)
                    .filter((v) => !goals.some((g) => g.id === v.id))
                    .map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() =>
                          change({ depends: undefined, gates: prerequisites(x).filter((k) => k.id !== v.id) })
                        }
                      >
                        Remove unavailable prerequisite
                      </button>
                    ))}
                  <label className="checkrow">
                    <input
                      type="checkbox"
                      checked={!!x.override}
                      onChange={(e) => change({ override: e.target.checked })}
                    />
                    Allow work before prerequisites are met
                  </label>
                </details>
              )}
              <details>
                <summary>Curriculum and finish criteria</summary>
                {(x.mod !== 'courses' || on('module.courses.outline_import', flags)) && (
                  <label>
                    Lesson titles only, one per line
                    <textarea
                      value={outline}
                      rows={5}
                      maxLength={20000}
                      placeholder="Introduction&#10;Functions&#10;Objects"
                      onChange={(e) => {
                        setOutline(e.target.value)
                        const count = e.target.value.split('\n').filter((s) => s.trim()).length
                        if (count) change({ total: count })
                      }}
                    />
                  </label>
                )}
                <small>These titles set the unit count. They are never added to AI prompts.</small>
                <label>
                  Additional completion checks, one per line
                  <textarea
                    value={criteria}
                    rows={3}
                    maxLength={2000}
                    placeholder="Finish capstone project&#10;Pass final assessment"
                    onChange={(e) => setCriteria(e.target.value)}
                  />
                </label>
              </details>
            </>
          )}
          {(task || goal || k === 'review') && (
            <>
              <div className="pair">
                {number('minutes', goal ? 'Minutes per unit' : 'Minutes', 1, 1440)}
                <label>
                  Priority
                  <select value={x.priority || 2} onChange={(e) => change({ priority: +e.target.value })}>
                    <option value="1">Low</option>
                    <option value="2">Normal</option>
                    <option value="3">High</option>
                  </select>
                </label>
              </div>
              {date('due', k === 'review' ? 'Review at' : goal ? 'Deadline' : 'Deadline (optional)')}
            </>
          )}
          {task && date('start', 'Available from (optional)')}
          {task && on('module.tasks.recurrence', flags) && (
            <label>
              Repeat
              <select value={x.repeat || 'none'} onChange={(e) => change({ repeat: e.target.value })}>
                <option value="none">Once</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
              </select>
            </label>
          )}
          {log && (
            <>
              <div className="pair">
                <label>
                  Measure
                  <input
                    list="metrics"
                    value={x.unit || ''}
                    onChange={(e) => change({ unit: e.target.value })}
                  />
                  <datalist id="metrics">
                    {metrics[x.mod]?.map((v) => (
                      <option key={v} value={v} />
                    ))}
                  </datalist>
                </label>
                {number('amount', 'Amount', 0, 100000000, 0.01)}
              </div>
            </>
          )}
          {(log || task) && goals.length > 0 && (
            <label>
              Credit this goal
              <select
                value={x.goal || ''}
                onChange={(e) => {
                  const g = goals.find((g) => g.id === e.target.value)
                  change({ goal: g?.id, unit: g?.unit || x.unit, amount: x.amount || 1 })
                }}
              >
                <option value="">None</option>
                {goals.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title} · {g.unit}
                  </option>
                ))}
              </select>
            </label>
          )}
          {task && goals.length > 1 && on('module.goals.dependencies', flags) && (
            <details>
              <summary>Share this task with other goals</summary>
              <small>
                Finishing this task credits one unit to each selected goal. Reopening it reverses the credits.
              </small>
              {goals
                .filter((g) => g.id !== x.goal && !g.done)
                .map((g) => (
                  <label key={g.id} className="checkrow">
                    <input
                      type="checkbox"
                      checked={!!x.also?.includes(g.id)}
                      onChange={(e) =>
                        change({
                          also: e.target.checked
                            ? [...(x.also || []), g.id]
                            : x.also?.filter((id) => id !== g.id),
                        })
                      }
                    />
                    {g.title} · {g.unit}
                  </label>
                ))}
            </details>
          )}
          {goal && on('feature.planning.estimates', flags) && (
            <details>
              <summary>Time estimate details</summary>
              <div className="pair">
                <label>
                  Difficulty
                  <select value={x.difficulty || 1} onChange={(e) => change({ difficulty: +e.target.value })}>
                    <option value=".75">Familiar</option>
                    <option value="1">Normal</option>
                    <option value="1.5">Challenging</option>
                    <option value="2">Very difficult</option>
                  </select>
                </label>
                <label>
                  Playback speed
                  <select value={x.speed || 1} onChange={(e) => change({ speed: +e.target.value })}>
                    {[0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((v) => (
                      <option key={v} value={v}>
                        {v}×
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {number('practice', 'Notes and practice minutes per unit', 0, 480)}
              <small>
                Initial estimate ·{' '}
                {Math.ceil(((x.minutes || 50) * (x.difficulty || 1)) / (x.speed || 1) + (x.practice || 0))}{' '}
                minutes per unit
              </small>
            </details>
          )}
          {((goal && x.mod === 'courses' && on('module.courses.url_import', flags)) ||
            (k === 'resource' && on('module.knowledge.links', flags))) && (
            <label>
              Source link (metadata only)
              <input
                type="url"
                placeholder="https://"
                value={x.url || ''}
                onChange={(e) => change({ url: e.target.value })}
              />
            </label>
          )}
          {k === 'resource' && (
            <>
              <label>
                Related task or goal
                <select value={x.parent || ''} onChange={(e) => change({ parent: e.target.value })}>
                  <option value="">Unassigned</option>
                  {active()
                    .filter((i) => ['task', 'goal'].includes(i.kind) && on('module.' + i.mod, flags))
                    .map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.title}
                      </option>
                    ))}
                </select>
              </label>
              {on('module.knowledge.selective_sync', flags) && (
                <label className="checkrow">
                  <input
                    type="checkbox"
                    checked={!!x.share}
                    onChange={(e) => change({ share: e.target.checked })}
                  />
                  Sync this record when Library sync is enabled
                </label>
              )}
            </>
          )}
          {k === 'memo' && (
            <>
              <label>
                Memory type
                <select
                  value={x.phase || 'preferences'}
                  onChange={(e) => change({ phase: e.target.value, expires: undefined })}
                >
                  {['preferences', 'working', 'short_term', 'behavior', 'episodes', 'forecasts']
                    .filter((n) => on('feature.memory.' + n, flags))
                    .map((n) => (
                      <option value={n} key={n}>
                        {n.replace('_', ' ')}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Source
                <input
                  value={x.reason || ''}
                  placeholder="My correction"
                  onChange={(e) => change({ reason: e.target.value })}
                />
              </label>
              {number('percent', 'Confidence (%)', 0, 100)}
              <label>
                Review before sharing again
                <input
                  type="date"
                  value={x.expires ? localDate(x.expires) : ''}
                  onChange={(e) =>
                    change({
                      expires: e.target.value ? new Date(e.target.value + 'T00:00').getTime() : undefined,
                    })
                  }
                />
              </label>
              <label className="checkrow">
                <input
                  type="checkbox"
                  checked={!!x.restricted}
                  onChange={(e) => change({ restricted: e.target.checked })}
                />
                Never include in AI requests
              </label>
            </>
          )}
          {!day && (
            <label>
              Notes (optional)
              <textarea
                rows={2}
                maxLength={2000}
                value={x.notes || ''}
                onChange={(e) => change({ notes: e.target.value })}
              />
            </label>
          )}
        </div>
        {err && <p role="alert">{err}</p>}
        <div className="flex gap-2 editor-buttons">
          {editing && (
            <button
              type="button"
              className="outline"
              onClick={() => {
                if (confirm('Remove this item?')) {
                  commit([{ ...x, del: true }])
                  close()
                }
              }}
            >
              <Trash2 size={17} />
              Delete
            </button>
          )}
          <button className="primary flex-1" type="submit">
            {editing ? 'Save changes' : 'Save ' + titles[k].toLowerCase()}
          </button>
        </div>
      </form>
    </Dialog>
  )
}

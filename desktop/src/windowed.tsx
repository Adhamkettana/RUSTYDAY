import React, { useMemo, useState } from 'react'
import type { Item } from './engine'

export function Records({
  items,
  render,
  compact = false,
  search,
  ar = false,
}: {
  items: Item[]
  render: (t: Item) => React.ReactNode
  compact?: boolean
  search?: () => void
  ar?: boolean
}) {
  const [page, move] = useState(0)
  const [query, find] = useState('')
  const [open, filter] = useState(false)
  const size = compact ? 8 : 32
  const visible = useMemo(() => {
    const q = query.trim().toLocaleLowerCase()
    return open || q
      ? items.filter((t) => (!open || !t.done) && (!q || t.title.toLocaleLowerCase().includes(q)))
      : items
  }, [items, open, query])
  const last = Math.max(0, Math.ceil(visible.length / size) - 1)
  const index = Math.min(last, page)
  return (
    <>
      {!compact && (items.length > size || query || open) && (
        <div className="wrap py-2">
          <input
            aria-label="Find a task"
            placeholder={ar ? 'دور بالاسم' : 'Find by title'}
            dir="auto"
            value={query}
            onChange={(e) => {
              find(e.target.value)
              move(0)
            }}
          />
          <button
            className="chip"
            aria-pressed={open}
            onClick={() => {
              filter(!open)
              move(0)
            }}
          >
            {open ? (ar ? 'عرض الكل' : 'Show all') : ar ? 'المفتوح بس' : 'Open only'}
          </button>
        </div>
      )}
      {visible.slice(index * size, index * size + size).map(render)}
      {!visible.length && items.length > 0 && <small>{ar ? 'مفيش نتيجة' : 'No matching items'}</small>}
      {last > 0 && (
        <div className="between wrap pt-2">
          <button className="chip" disabled={index === 0} onClick={() => move(index - 1)}>
            {ar ? 'السابق' : 'Previous'}
          </button>
          <small dir="ltr">
            {index * size + 1}–{Math.min(visible.length, (index + 1) * size)} / {visible.length}
          </small>
          <button className="chip" disabled={index === last} onClick={() => move(index + 1)}>
            {ar ? 'التالي' : 'Next'}
          </button>
          {compact && search && (
            <button className="accent" onClick={search}>
              {ar ? 'دور في كل المهام' : 'Search all tasks'}
            </button>
          )}
        </div>
      )}
    </>
  )
}

export function FocusChoice({
  items,
  value,
  choose,
  ar,
}: {
  items: Item[]
  value: string
  choose: (id: string) => void
  ar: boolean
}) {
  const [q, filter] = useState('')
  const choices = useMemo(
    () => items.filter((t) => !t.done && ['task', 'goal', 'review'].includes(t.kind)),
    [items],
  )
  const found = choices.filter((t) => !q || t.title.toLocaleLowerCase().includes(q.toLocaleLowerCase()))
  const shown = found.slice(0, 40)
  const cur = choices.find((i) => i.id === value)
  if (cur && !shown.includes(cur)) shown.unshift(cur)
  return (
    <>
      {choices.length > 40 && (
        <input
          aria-label="Filter focus options"
          dir="auto"
          value={q}
          placeholder={ar ? 'دور في المهام والأهداف' : 'Find a task, goal or topic'}
          onChange={(e) => filter(e.target.value)}
        />
      )}
      <select aria-label="Focus task" value={value} onChange={(e) => choose(e.target.value)}>
        <option value="">{ar ? 'المهمة الجاية' : 'Next planned task'}</option>
        {shown.map((t) => (
          <option key={t.id} value={t.id}>
            {t.title}
          </option>
        ))}
      </select>
      {found.length > 40 && (
        <small>
          {ar
            ? 'اكتب جزء من الاسم عشان تشوف باقي الاختيارات'
            : 'Type to filter all ' + found.length + ' choices'}
        </small>
      )}
    </>
  )
}

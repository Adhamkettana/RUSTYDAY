import { prerequisites } from './engine'
import { duplicate, validURL } from './domain'
import React, { useState } from 'react'
import { X, Trash2 } from 'lucide-react'
import { make, uid, localDate, type Item, cycle, minute, hour, plusDay } from './engine'
import { modules, on, metrics } from './flags'
import { active, write, getFlags, erase, current } from './store'
export const titles: Record<string, string> = {
  task: 'Task',
  resource: 'Resource',
  event: 'Commitment',
  review: 'Topic review',
  goal: 'Goal',
  log: 'Record',
  day: 'Study day',
  memo: 'Memory',
  message: 'Note',
}
export const fresh = (kind: Item['kind'], mod?: string) => {
  const start = Math.ceil((Date.now() + minute) / (15 * minute)) * 15 * minute
  const m =
    mod ||
    (
      { event: 'schedule', goal: 'goals', review: 'university', memo: 'assistant', day: 'sleep' } as Record<
        string,
        string
      >
    )[kind] ||
    'tasks'
  return make(kind, '', {
    mod: m,
    minutes: kind === 'review' ? 15 : 50,
    priority: 2,
    ...(kind === 'memo' ? { phase: 'preferences', percent: 100, reason: 'User entry' } : {}),
    unit: kind === 'goal' ? 'lessons' : metrics[m]?.[0] || 'units',
    amount: kind === 'log' ? 1 : 0,
    total: 10,
    min: 1,
    ...(kind === 'event' ? { start, end: start + hour } : {}),
    ...(kind === 'day' ? { start: Date.now() } : {}),
    ...(kind === 'review' ? { due: Date.now() } : {}),
    ...(kind === 'goal' ? { due: new Date(plusDay(start, 14)).setHours(23, 59, 0, 0) } : {}),
  })
}
export function Dialog({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: React.ReactNode
}) {
  return (
    <div
      className="veil"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="dialog" role="dialog" aria-modal="true" aria-label={title}>
        <div className="between">
          <h2>{title}</h2>
          <button aria-label="Close" onClick={close}>
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
const Form = React.lazy(() => import('./editForm'))
export function Editor(props: React.ComponentProps<typeof Form>) {
  return (
    <React.Suspense
      fallback={
        <Dialog title="Loading…" close={props.close}>
          <small>Opening editor…</small>
        </Dialog>
      }
    >
      <Form {...props} />
    </React.Suspense>
  )
}

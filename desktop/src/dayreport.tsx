import React, { useState } from 'react'
import { type Item, fmtDay, formatTime, midnight, plusDay } from './engine'
import { totals } from './daybook'
import { getFlags, pref, save } from './store'
import { on } from './flags'
export default function Report({
  items,
  now,
  edit,
}: {
  items: Item[]
  now: number
  edit: (i: Item) => void
}) {
  const ar = pref('languageReports') === 'ar'
  const [byDate, change] = useState(pref('period') === 'date')
  const [week, move] = useState(0)
  const days = items.filter((t) => t.kind === 'day' && t.start).sort((a, b) => b.start! - a.start!)
  const dates = byDate || !on('module.sleep', getFlags())
  const rows = dates
    ? Array.from({ length: 7 }, (_, n) => {
        const start = plusDay(midnight(now), -n - week * 7)
        return { start, end: plusDay(start), day: undefined as Item | undefined }
      })
    : days.slice(week * 7, week * 7 + 7).map((day) => ({ start: day.start!, end: day.end || now + 1, day }))
  const labels = ar
    ? ['يوم الدراسة', 'التاريخ', 'دقيقة تركيز', 'مهام', 'وحدات', 'تعديل', 'دلوقتي', 'السابق', 'الأحدث']
    : ['Study day', 'Calendar date', 'min focus', 'tasks', 'units', 'Correct', 'now', 'Earlier', 'Newer']
  const period = (date: boolean) => {
    save('period', date ? 'date' : 'wake')
    change(date)
    move(0)
  }
  return (
    <section className="stack" dir={ar ? 'rtl' : 'ltr'}>
      <div className="between wrap">
        <h2>{ar ? 'متابعة الأسبوع' : 'Weekly review'}</h2>
        <div className="wrap">
          {on('module.sleep', getFlags()) && (
            <button
              className={!dates ? 'primary' : 'outline'}
              aria-pressed={!dates}
              onClick={() => period(false)}
            >
              {labels[0]}
            </button>
          )}
          <button className={dates ? 'primary' : 'outline'} aria-pressed={dates} onClick={() => period(true)}>
            {labels[1]}
          </button>
        </div>
      </div>
      <small>
        {dates
          ? ar
            ? 'الوقت بيتقسم عند نص الليل.'
            : 'Focus is split at local midnight.'
          : ar
            ? 'كل يوم بيبدأ من وقت صحوتك حتى لو سهرت بعد نص الليل.'
            : 'Each day follows your wake time, including work after midnight.'}
      </small>
      {!rows.length && (
        <p>{ar ? 'سجل وقت صحوتك أو اختار التاريخ.' : 'Record a wake time or switch to calendar dates.'}</p>
      )}
      {rows.map(({ start, end, day }) => {
        const t = totals(items, start, end)
        const date = new Date(start).toLocaleDateString(ar ? 'ar-EG' : 'en-GB', {
          weekday: 'short',
          month: 'short',
          day: 'numeric',
        })
        return (
          <div key={day?.id || start} className="inset stack">
            <div className="between wrap">
              <strong>
                {date}
                {day && (
                  <>
                    {' '}
                    ·{' '}
                    <bdi dir="ltr">
                      {formatTime(start)} – {day.end ? formatTime(end) : labels[6]}
                    </bdi>
                  </>
                )}
              </strong>
              {day && on('module.sleep.corrections', getFlags()) && (
                <button className="chip" onClick={() => edit(day)}>
                  {labels[5]}
                </button>
              )}
            </div>
            <div className="between wrap">
              <span>
                {t.focused}
                {day?.planned != null ? ' / ' + day.planned : ''} {labels[2]}
              </span>
              <small>
                {t.done} {labels[3]} · {+t.units.toFixed(2)} {labels[4]}
              </small>
            </div>
            {day?.planned != null && day.planned > 0 && (
              <progress max={day.planned} value={Math.min(t.focused, day.planned)} />
            )}
            {day?.carried != null && (
              <small>
                {ar ? 'مهام مترحّلة' : 'Carried forward'} · {day.carried}
              </small>
            )}
            {day?.reason && <small dir="auto">{day.reason}</small>}
          </div>
        )
      })}
      <div className="between">
        <button
          className="chip"
          disabled={dates ? week >= 51 : days.length <= (week + 1) * 7}
          onClick={() => move(week + 1)}
        >
          {labels[7]}
        </button>
        <button className="chip" disabled={!week} onClick={() => move(week - 1)}>
          {labels[8]}
        </button>
      </div>
    </section>
  )
}

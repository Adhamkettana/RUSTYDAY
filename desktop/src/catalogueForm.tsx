import React, { useState } from 'react'
import { catalogue, duplicates } from './catalogue'
import { localDate, type Item } from './engine'
import { active, write, getFlags, pref, save } from './store'
import { on } from './flags'
export function Catalogue({ source }: { source: string }) {
  const t = (en: string, eg: string) => (pref('ui') === 'ar' ? eg : en)
  const key = 'catalogue:' + source
  const [enabled, toggle] = useState(pref(key) === '1')
  const [text, edit] = useState(''),
    [date, choose] = useState(''),
    [minutes, change] = useState('50')
  const [preview, stage] = useState<Item[]>([]),
    [status, note] = useState('')
  function reset() {
    stage([])
    note('')
  }
  function review() {
    reset()
    try {
      const rows = catalogue(source, text, new Date(date + 'T23:59:59').getTime(), Number(minutes))
      if (duplicates(rows, active())) throw Error('duplicate')
      stage(rows)
    } catch (err) {
      const message = (err as Error).message
      note(
        message === 'duplicate'
          ? t('A course with this name already exists.', 'في كورس بنفس الاسم.')
          : Number(message)
            ? t('Check course number ', 'راجع الكورس رقم ') + message
            : t(
                'Use 1–50 courses, 1–480 minutes and a future deadline.',
                'اكتب من ١ لـ ٥٠ كورس، ومدة من ١ لـ ٤٨٠ دقيقة وتاريخ جاي.',
              ),
      )
    }
  }
  function confirm() {
    if (
      pref(key) !== '1' ||
      !on('integration.' + source, getFlags()) ||
      !on('module.courses.outline_import', getFlags()) ||
      !preview.length
    )
      return
    if (duplicates(preview, active()) || preview.some((i) => i.due! <= Date.now())) return review()
    write(...preview)
    edit('')
    reset()
    note(t('Courses saved.', 'الكورسات اتحفظت.'))
  }
  return (
    <div className="inset stack">
      <label className="checkrow">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => {
            save(key, e.target.checked ? '1' : '0')
            toggle(e.target.checked)
            reset()
            edit('')
          }}
        />
        {t('Import course totals', 'استيراد أعداد الدروس')}
      </label>
      {enabled && (
        <>
          <small>
            {t(
              'One course per line. Enter the title, total lessons and completed lessons. Only the numbers and labels you enter are used.',
              'كل كورس في سطر. اكتب الاسم وعدد الدروس والكام درس اللي خلّصتهم. بنستخدم بس الأرقام والعناوين اللي بتكتبها.',
            )}
          </small>
          <label>
            {t('Course | total | completed', 'الكورس | الإجمالي | اللي خلّصته')}
            <textarea
              dir="auto"
              rows={3}
              maxLength={12000}
              placeholder="JavaScript | 40 | 7"
              value={text}
              onChange={(e) => {
                reset()
                edit(e.target.value)
              }}
            />
          </label>
          <div className="pair">
            <label>
              {t('Finish by', 'آخر يوم')}
              <input
                type="date"
                min={localDate(Date.now())}
                value={date}
                onChange={(e) => {
                  reset()
                  choose(e.target.value)
                }}
              />
            </label>
            <label>
              {t('Minutes per lesson', 'دقايق الدرس')}
              <input
                type="number"
                min={1}
                max={480}
                value={minutes}
                onChange={(e) => {
                  reset()
                  change(e.target.value)
                }}
              />
            </label>
          </div>
          <button className="outline" onClick={review}>
            {t('Review courses', 'راجع الكورسات')}
          </button>
          {preview.map((i) => (
            <div key={i.id}>
              <bdi>{i.title}</bdi> · {i.amount}/{i.total} · {i.total! - i.amount!} {t('remaining', 'باقي')}
            </div>
          ))}
          {!!preview.length && (
            <button className="primary" onClick={confirm}>
              {t('Save courses', 'احفظ الكورسات')} ({preview.length})
            </button>
          )}
          <small role="status">{status}</small>
        </>
      )}
    </div>
  )
}

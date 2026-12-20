import React, { useEffect, useRef, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { current, write, getFlags, windows, pref, save } from './store'
import { on } from './flags'
import { make, type Item } from './engine'
type Entry = { id: string; title: string; done: boolean | null; url: string }
type Row = { before?: Item; item: Item; checked: boolean }
export function ConnectorPicker({ source }: { source: string }) {
  const ar = pref('ui') === 'ar',
    t = (en: string, eg: string) => (ar ? eg : en)
  const tg = source === 'telegram',
    yt = source === 'youtube'
  const key = 'metadata:' + source
  const [enabled, toggle] = useState(pref(key) === '1')
  const token = useRef<HTMLInputElement>(null),
    serial = useRef(0)
  const [target, setTarget] = useState(''),
    [message, note] = useState(''),
    [busy, wait] = useState(false),
    [rows, show] = useState<Row[]>([])
  const canUse = () =>
    windows &&
    pref('private') !== '1' &&
    ['integration.windows', 'integration.' + source, 'module.tasks'].every((k) => on(k, getFlags()))
  const allowed = canUse()
  function clear() {
    ++serial.current
    if (token.current) token.current.value = ''
    show([])
    note('')
    wait(false)
  }
  useEffect(() => {
    const hide = () => {
      if (document.hidden) clear()
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      serial.current++
      document.removeEventListener('visibilitychange', hide)
    }
  }, [allowed])
  useEffect(() => {
    if (!allowed) clear()
  }, [allowed])
  if (!allowed)
    return (
      <small>
        {t(
          'Enable Windows and Tasks and turn off private mode for service previews.',
          'شغّل ويندوز والمهام واقفل الوضع الخاص عشان تعاين البيانات.',
        )}
      </small>
    )
  const help = tg
    ? t(
        'Use a dedicated bot. Telegram returns up to 50 pending bot updates. Only your private /rustyday commands become suggestions. No replies or acknowledgements are sent.',
        'استخدم بوت مخصّص. تيليجرام بيرجع لحد ٥٠ تحديث. بنعرض بس أوامرك الخاصة اللي بتبدأ بـ /rustyday ومش بنبعت ردود.',
      )
    : yt
      ? t(
          'Read up to 50 public playlist titles and IDs. No playback or lesson downloads.',
          'هنعرض لحد ٥٠ اسم ورقم فيديو من القائمة العامة من غير تشغيل أو تنزيل.',
        )
      : t(
          'Read up to 50 task titles and the optional Done checkbox. Updates stay in your planner. No page bodies.',
          'هنعرض لحد ٥٠ عنوان مهمة وحالة Done لو متاحة. التعديل في المخطط بس ومش بنقرأ محتوى الصفحات.',
        )
  async function preview() {
    if (!canUse() || pref(key) !== '1' || busy || !token.current) return
    if (!target.trim() || !token.current.value.trim())
      return note(t('Enter both fields first.', 'اكتب البيانات في الخانتين الأول.'))
    if (!confirm(help + '\n' + t('Contact this service now?', 'نتصل بالخدمة دلوقتي؟'))) return
    const n = ++serial.current
    show([])
    wait(true)
    note('')
    try {
      const request = invoke<Entry[]>('preview_metadata', {
        source,
        target: target.trim(),
        token: token.current.value.trim(),
      })
      token.current.value = ''
      const entries = await request
      if (n !== serial.current || !canUse() || pref(key) !== '1') return
      const staged: Row[] = []
      for (const entry of entries) {
        const before = current()[entry.id]
        if (
          before &&
          (source !== 'notion' ||
            before.origin !== source ||
            before.del ||
            before.kind !== 'task' ||
            before.goal ||
            before.parent ||
            before.repeat ||
            before.mod !== 'tasks')
        )
          continue
        const done = entry.done ?? !!before?.done
        if (before && before.title === entry.title && !!before.done === done) continue
        const item = {
          ...(before || make('task', entry.title, { minutes: 25, id: entry.id })),
          title: entry.title,
          origin: source,
          restricted: true,
          done,
          doneAt: done ? before?.doneAt || Date.now() : undefined,
          url: entry.url || undefined,
        }
        staged.push({ item, before, checked: false })
      }
      show(staged)
      if (!staged.length) note(t('No new or changed tasks.', 'مفيش مهام جديدة أو متغيّرة.'))
    } catch (err) {
      if (n === serial.current) note(ar ? 'المعاينة ماكملتش. راجع الاتصال وبيانات الخدمة.' : String(err))
    } finally {
      if (n === serial.current) {
        wait(false)
        if (token.current) token.current.value = ''
      }
    }
  }
  const selected = rows.filter((r) => r.checked)
  function commit() {
    if (!selected.length || !canUse() || pref(key) !== '1') return
    if (
      selected.some(({ item, before }) => {
        const latest = current()[item.id]
        return latest?.rev !== before?.rev || latest?.changeId !== before?.changeId
      })
    ) {
      clear()
      return note(t('Tasks changed. Preview again.', 'المهام اتغيرت. اعمل معاينة تاني.'))
    }
    write(...selected.map((r) => r.item))
    clear()
    note(t('Saved selected tasks.', 'المهام المختارة اتحفظت.'))
  }
  const display = (item: Item) => (item.done ? '✓ ' : '○ ') + item.title
  return (
    <div className="inset stack">
      <label className="checkrow">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => {
            clear()
            save(key, e.target.checked ? '1' : '0')
            toggle(e.target.checked)
          }}
        />
        {t('Allow one-time previews on this PC', 'اسمح بالمعاينة مرة على الكمبيوتر ده')}
      </label>
      {enabled && (
        <>
          <small>{help}</small>
          <label>
            {tg
              ? t('Private chat ID', 'رقم المحادثة الخاصة')
              : yt
                ? t('Playlist ID', 'رقم القائمة')
                : t('Data source ID', 'رقم مصدر البيانات')}
            <input
              dir="ltr"
              autoComplete="off"
              maxLength={100}
              value={target}
              onChange={(e) => {
                clear()
                setTarget(e.target.value)
              }}
            />
          </label>
          <label>
            {tg
              ? t('Bot token', 'مفتاح البوت')
              : yt
                ? t('YouTube API key', 'مفتاح يوتيوب')
                : t('Notion integration token', 'مفتاح نوشن')}
            <input ref={token} dir="ltr" type="password" autoComplete="off" maxLength={1024} />
          </label>
          <small>
            {t(
              'The credential is cleared after the request. Only checked tasks will be saved.',
              'المفتاح بيتمسح بعد الطلب. هنحفظ المهام اللي تختارها بس.',
            )}
          </small>
          <div className="wrap">
            <button className="outline" disabled={busy} onClick={preview}>
              {busy ? '…' : t('Preview from service', 'معاينة من الخدمة')}
            </button>
            <button className="chip" onClick={clear}>
              {t('Clear preview', 'امسح المعاينة')}
            </button>
          </div>
          {rows.map(({ item, before, checked }, i) => (
            <label style={{ overflowWrap: 'anywhere' }} className="checkrow" key={item.id}>
              <input
                type="checkbox"
                checked={checked}
                onChange={() => show(rows.map((r, j) => (i === j ? { ...r, checked: !checked } : r)))}
              />
              <span>
                {before && (
                  <>
                    <s dir="auto">{display(before)}</s>
                    <br />
                  </>
                )}
                <bdi>{display(item)}</bdi>
              </span>
            </label>
          ))}
          {!!rows.length && (
            <button className="primary" disabled={!selected.length} onClick={commit}>
              {t('Save selected tasks', 'احفظ المهام المختارة')} ({selected.length})
            </button>
          )}
          <small role="status">{message}</small>
        </>
      )}
    </div>
  )
}

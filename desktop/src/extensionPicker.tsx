import React, { useState } from 'react'
import { manifest, suggestions, type Extension } from './extensions'
import { getFlags, current, pref, save, write } from './store'
import { type Item } from './engine'
import { on } from './flags'
const storage = 'reviewedExtensions'
function registrations(): Extension[] {
  try {
    const entries = JSON.parse(pref(storage, '[]'))
    return entries.slice(0, 20).map((m: unknown) => manifest(JSON.stringify(m)))
  } catch {
    return []
  }
}
const example = '{"id":"study","name":"Study list","version":1,"permissions":["tasks"],"maxRows":5}'
const toggleKey = (id: string) => 'extension:' + id
export default function ExtensionPicker() {
  const tr = (en: string, eg: string) => (pref('ui') === 'ar' ? eg : en)
  const [entries, setEntries] = useState(registrations)
  const [raw, edit] = useState(''),
    [candidate, review] = useState<Extension>()
  const [message, note] = useState(''),
    [source, choose] = useState(''),
    [packet, paste] = useState(''),
    [preview, show] = useState<Item[]>([])
  const active = (id: string) => pref(toggleKey(id)) === '1'
  const allowed = () => pref('private') !== '1' && on('integration.custom', getFlags())
  function reset() {
    note('')
    review(undefined)
    show([])
    paste('')
    choose('')
  }
  function describe(m: Extension) {
    return (
      <span>
        <bdi>{m.name}</bdi> · <bdi>{m.id}</bdi> v1 ·{' '}
        {m.permissions
          .map((p) => (p === 'tasks' ? tr('Task titles', 'عناوين مهام') : tr('HTTPS links', 'روابط آمنة')))
          .join(' + ')}{' '}
        · {tr('Limit', 'الحد')} {m.maxRows}
      </span>
    )
  }
  function register(m: Extension, remove = false) {
    const previous = registrations()
    if (!allowed() || (!remove && (previous.length >= 20 || previous.some((x) => x.id === m.id))))
      return note(tr('Choose a new ID. Limit of 20 registrations.', 'اختار رقم مختلف. الحد ٢٠ إضافة.'))
    if (
      remove &&
      !confirm(
        tr(
          'Unregister this extension? Saved items remain.',
          'تمسح تسجيل الإضافة؟ الحاجات اللي حفظتها هتفضل موجودة.',
        ),
      )
    )
      return
    const list = remove ? previous.filter((x) => x.id !== m.id) : [...previous, m]
    save(toggleKey(m.id), '0')
    save(storage, JSON.stringify(list))
    setEntries(list)
    reset()
    edit('')
  }
  function check(id: string, commit = false) {
    try {
      const m = registrations().find((x) => x.id === id)
      if (!allowed() || !active(id) || !m) throw Error()
      const rows = suggestions(m, packet, current())
      if (rows.some((i) => !on('module.' + i.mod, getFlags()) || (i.feature && !on(i.feature, getFlags()))))
        throw Error()
      if (commit) {
        if (
          rows.length !== preview.length ||
          rows.some(
            (r, i) =>
              r.id !== preview[i].id ||
              r.title !== preview[i].title ||
              r.url !== preview[i].url ||
              r.kind !== preview[i].kind,
          )
        )
          throw Error()
        write(...rows)
        reset()
        note(tr('Reviewed items saved.', 'الاختيارات اتحفظت.'))
      } else {
        note('')
        show(rows)
      }
    } catch (e) {
      show([])
      note(
        String(e).includes('duplicate')
          ? tr('Already imported or repeated ID.', 'رقم متكرر أو اتسجل قبل كده.')
          : tr(
              'Check the data, permissions and destination switches.',
              'راجع البيانات والصلاحيات والأقسام المتفعّلة.',
            ),
      )
    }
  }
  if (!allowed()) return null
  return (
    <section className="inset stack" style={{ overflowWrap: 'anywhere' }}>
      <strong>{tr('Reviewed extensions', 'إضافات بموافقتك')}</strong>
      <small>
        {tr(
          'Paste a manifest and review its limits. Only labels or links you paste can be imported. Extensions cannot run code, read planner data or use the network.',
          'الصق بيانات الإضافة وراجع حدودها. الاستيراد للعناوين والروابط اللي بتكتبها بس. مفيش تشغيل أكواد أو قراءة للمخطط أو اتصال بالنت.',
        )}
      </small>
      <label>
        {tr('Extension manifest', 'بيانات الإضافة')}
        <textarea
          dir="ltr"
          maxLength={2048}
          placeholder={example}
          value={raw}
          onChange={(e) => {
            edit(e.target.value)
            review(undefined)
            note('')
          }}
        />
      </label>
      <div className="wrap">
        <button
          className="outline"
          onClick={() => {
            edit(example)
            reset()
          }}
        >
          {tr('Load example', 'مثال')}
        </button>
        <button
          className="outline"
          onClick={() => {
            reset()
            try {
              review(manifest(raw))
            } catch {
              note(tr('Invalid manifest or unsupported permissions.', 'البيانات أو الصلاحيات مش مدعومة.'))
            }
          }}
        >
          {tr('Review permissions', 'راجع الصلاحيات')}
        </button>
      </div>
      {candidate && (
        <>
          {describe(candidate)}
          <button className="primary" onClick={() => register(candidate)}>
            {tr('Register disabled', 'سجلها وهي مقفولة')}
          </button>
        </>
      )}
      {entries.map((m) => (
        <div key={m.id} className="stack">
          <label className="checkrow">
            <input
              type="checkbox"
              checked={active(m.id)}
              onChange={(e) => {
                save(toggleKey(m.id), e.target.checked ? '1' : '0')
                setEntries([...entries])
                reset()
              }}
            />
            {describe(m)}
          </label>
          <div className="wrap">
            <button
              className="outline"
              disabled={!active(m.id)}
              onClick={() => {
                reset()
                choose(m.id)
              }}
            >
              {tr('Import from', 'استيراد من')} {m.name}
            </button>
            <button className="chip" onClick={() => register(m, true)}>
              {tr('Unregister', 'إزالة')}
            </button>
          </div>
        </div>
      ))}
      {source && active(source) && (
        <>
          <label>
            {tr('Selected packet', 'البيانات المختارة')}
            <textarea
              dir="ltr"
              maxLength={32000}
              placeholder={JSON.stringify({
                from: source,
                version: 1,
                rows: [{ type: 'task', id: 'one', title: 'Review' }],
              })}
              value={packet}
              onChange={(e) => {
                paste(e.target.value)
                show([])
                note('')
              }}
            />
          </label>
          <button className="outline" onClick={() => check(source)}>
            {tr('Preview packet', 'اعرض البيانات')}
          </button>
          {preview.map((i) => (
            <div key={i.id}>
              <bdi>{i.title}</bdi>
              {i.url && <small dir="ltr">{i.url}</small>}
            </div>
          ))}
          {!!preview.length && (
            <button className="primary" onClick={() => check(source, true)}>
              {tr('Import reviewed items', 'احفظ بعد المراجعة')} ({preview.length})
            </button>
          )}
        </>
      )}
      <small role="status">{message}</small>
    </section>
  )
}

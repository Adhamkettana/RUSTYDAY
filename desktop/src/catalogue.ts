import { make, type Item } from './engine'

const courseKey = (title: string) => title.trim().normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ')
export function duplicates(courses: Item[], existing: Item[]) {
  const seen = new Set(
    existing.filter((i) => i.kind === 'goal' && !i.del && i.mod === 'courses').map((i) => courseKey(i.title)),
  )
  return courses.some((row) => {
    const key = courseKey(row.title)
    if (seen.has(key)) return true
    seen.add(key)
    return false
  })
}
// A starting amount is already part of earned(). Adding a log as well would double-count it.
export function catalogue(source: string, input: string, due: number, minutes: number, now = Date.now()) {
  if (
    !['htb_academy', 'udemy', 'youtube'].includes(source) ||
    input.length > 12000 ||
    !Number.isSafeInteger(due) ||
    due <= now ||
    !Number.isInteger(minutes) ||
    minutes < 1 ||
    minutes > 480
  )
    throw Error('limits')
  const lines = input
    .trim()
    .split(/\r?\n/)
    .filter((s) => s.trim())
  if (lines.length < 1 || lines.length > 50) throw Error('size')
  const rows = lines.map((line, n) => {
    const parts = line.split('|').map((s) => s.trim())
    const [title, t, c = '0'] = parts
    const number = (x: string) =>
      /^[0-9٠-٩]{1,4}$/.test(x) ? Number(x.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))) : NaN
    const total = number(t),
      amount = number(c)
    if (
      parts.length < 2 ||
      parts.length > 3 ||
      !title ||
      title.length > 160 ||
      /[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/.test(title) ||
      !(total >= 1 && amount >= 0 && amount <= total)
    )
      throw Error(String(n + 1))
    return make('goal', title, {
      mod: 'courses',
      minutes,
      total,
      amount,
      due,
      origin: source,
      restricted: true,
      min: 1,
      buffer: 0,
      unit: 'lessons',
      feature: 'module.courses.outline_import',
      done: total === amount,
      doneAt: total === amount ? now : undefined,
    })
  })
  if (duplicates(rows, [])) throw Error('duplicate')
  return rows
}

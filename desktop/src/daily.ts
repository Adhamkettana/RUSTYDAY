import { type Item, make, formatTime, minute, localDate, midnight, plusDay } from './engine'
import { conflictingDay, totals } from './daybook'

export interface Choice {
  label: string
  action: string
  value: string
}
export interface Panel {
  title: string
  body: string
  options: Choice[]
}
interface ReviewResult {
  panel?: Panel
  change?: Item
  message?: string
}

export function dailyReview(
  items: Item[],
  day: Item | undefined,
  now: number,
  action: string,
  value: string,
  ar: boolean,
  reportAr: boolean,
  corrections: boolean,
): ReviewResult {
  const ui = (en: string, arabic: string) => (ar ? arabic : en)
  const choice = (label: string, action: string, value = ''): Choice => ({ label, action, value })
  if (action === 'week' || action === 'dates') {
    const dates = action === 'dates'
    const report = (en: string, arabic: string) => (reportAr ? arabic : en)
    const days = items
      .filter((i) => i.kind === 'day' && i.start)
      .sort((a, b) => b.start! - a.start!)
      .slice(0, 7)
    const ranges = dates
      ? Array.from({ length: 7 }, (_, n) => {
          const start = plusDay(midnight(now), -n)
          return { start, end: plusDay(start) }
        })
      : days.map((i) => ({ start: i.start!, end: i.end || now + 1 }))
    const lines = ranges.map(({ start, end }) => {
      const t = totals(items, start, end)
      return (
        localDate(start).slice(5) +
        (dates ? '' : '  ' + formatTime(start)) +
        '   ·   ' +
        t.focused +
        report(' min', ' د') +
        '   ·   ' +
        t.done +
        report(' tasks', ' مهام') +
        '   ·   ' +
        t.units +
        report(' units', ' وحدات')
      )
    })
    return {
      panel: {
        title: dates
          ? report('Last seven dates', 'آخر سبع تواريخ')
          : report('Last seven study days', 'آخر سبع أيام مذاكرة'),
        body: lines.join('\n') || report('No days yet', 'لسه مفيش أيام'),
        options: [
          dates
            ? choice(report('Study days', 'أيام الدراسة'), 'week')
            : choice(report('Calendar dates', 'بالتاريخ'), 'dates'),
        ],
      },
    }
  }
  if (!day?.start || day.end) return { message: ui('No open study day.', 'مفيش يوم مفتوح.') }
  const token = JSON.stringify([day.id, day.rev, day.changeId])
  const option = (label: string, action: string, n = 0) => choice(label, action, token + '|' + n)
  const n = Number(value.split('|').pop())
  if (action !== 'day' && value !== token + '|' + n)
    return { message: ui('The day changed. Review it again.', 'اليوم اتغيّر. راجعه تاني.') }
  const label = localDate(day.start) + '  ·  ' + formatTime(day.start)
  const t = totals(items, day.start, now + 1)
  const pending = items.filter((i) => i.kind === 'task' && !i.done && (!i.start || i.start <= now)).length
  const nap = items
    .filter((i) => i.kind === 'log' && i.mod === 'sleep' && i.unit === 'Nap minutes' && i.at >= day.start!)
    .reduce((sum, i) => sum + (i.amount || 0), 0)
  const stats =
    label +
    '\n' +
    t.focused +
    ui(' min focused', ' دقيقة تركيز') +
    '  ·  ' +
    t.done +
    ui(' done', ' خلصوا') +
    '  ·  ' +
    pending +
    ui(' open', ' لسه') +
    '\n' +
    nap +
    ui(' min of naps', ' دقيقة قيلولة')
  const reasons = [
    'Not specified',
    'Too much work',
    'Unexpected commitment',
    'Low energy',
    'Distractions',
    'Harder than expected',
  ]
  const labels = ar
    ? ['من غير سبب', 'شغل كتير', 'مشوار مفاجئ', 'طاقة قليلة', 'تشتيت', 'أصعب من المتوقع']
    : reasons
  const offsets = [-120, -60, -30, -15, 15, 30, 60, 120, 180]
  const naps = [10, 15, 20, 30, 45, 60, 90, 120]
  const timer = items.find((i) => i.kind === 'timer')
  if (action === 'day')
    return {
      panel: {
        title: ui('Study day', 'يوم الدراسة'),
        body: stats,
        options: [
          option(ui('Weekly review', 'متابعة الأسبوع'), 'week'),
          ...(corrections ? [option(ui('Correct wake time', 'عدّل وقت الصحيان'), 'wakeOptions')] : []),
          option(ui('Record a nap', 'سجّل قيلولة'), 'napOptions'),
          option(ui('End study day…', 'إنهاء يوم الدراسة…'), 'endOptions'),
          option(ui('Open detailed review', 'المراجعة الكاملة'), 'details'),
        ],
      },
    }
  if (action === 'wakeOptions' && corrections) {
    const options = offsets
      .filter((d) => day.start! + d * minute <= now)
      .map((d) =>
        option(
          (d > 0 ? '+' : '') +
            d +
            ui(' min', ' د') +
            '  ·  ' +
            localDate(day.start! + d * minute).slice(5) +
            ' ' +
            formatTime(day.start! + d * minute),
          'correctDay',
          d,
        ),
      )
    return { panel: { title: ui('Choose the actual wake time', 'اختار وقت صحيانك'), body: label, options } }
  }
  if (action === 'correctDay' && corrections && offsets.includes(n)) {
    const updated = { ...day, start: day.start + n * minute }
    if (updated.start > now || conflictingDay(updated, items))
      return {
        message: ui(
          'Time is in the future or overlaps another day.',
          'الوقت في المستقبل أو بيتداخل مع يوم تاني.',
        ),
      }
    return {
      change: updated,
      message: ui('Wake time updated · ', 'صحّحنا وقت الصحيان · ') + formatTime(updated.start),
    }
  }
  if (action === 'napOptions')
    return {
      panel: {
        title: ui('Record nap duration', 'مدة القيلولة'),
        body: ui('Keep the same study day.', 'هنكمل نفس اليوم.'),
        options: naps.map((d) => option(d + ui(' minutes', ' دقيقة'), 'logNap', d)),
      },
    }
  if (action === 'logNap' && naps.includes(n)) {
    if (now - day.start < (n + nap) * minute)
      return { message: ui('This exceeds the time since waking.', 'المدة أطول من الوقت من ساعة ما صحيت.') }
    return {
      change: make('log', 'Nap', { at: now, mod: 'sleep', unit: 'Nap minutes', amount: n, parent: day.id }),
      message: ui('Nap logged', 'سجّلنا القيلولة'),
    }
  }
  if (action === 'endOptions' || action === 'closeDay') {
    if (timer)
      return { message: ui('Finish your timer before closing the day.', 'خلّص المؤقت قبل ما تنهي اليوم.') }
    if (action === 'endOptions')
      return {
        panel: {
          title: ui('End day and carry open tasks forward?', 'ننهي اليوم ونرحّل المهام؟'),
          body:
            stats +
            '\n' +
            ui('Deadlines stay fixed. Choose a reason to confirm.', 'المواعيد ثابتة. اختار سبب للتأكيد.'),
          options: labels.map((r, i) => option(i === 0 ? ui('End day', 'إنهاء اليوم') : r, 'closeDay', i)),
        },
      }
    if (reasons[n] && now > day.start)
      return {
        change: { ...day, end: now, reason: reasons[n], carried: pending },
        message: ui('Day closed', 'خلصنا اليوم'),
      }
  }
  return { message: ui('Review again.', 'راجع تاني.') }
}

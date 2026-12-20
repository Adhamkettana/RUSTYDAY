const fs = require('fs'),
  { chromium } = require('playwright-core'),
  assert = require('node:assert/strict'),
  http = require('http'),
  path = require('path')
const root = path.resolve(__dirname, '../dist')
const server = http.createServer((req, res) => {
  let file = path.join(root, req.url === '/' ? 'index.html' : req.url)
  if (!file.startsWith(root) || !fs.existsSync(file)) {
    res.writeHead(404)
    return res.end()
  }
  res.setHeader(
    'Content-Type',
    {
      '.html': 'text/html',
      '.css': 'text/css',
      '.js': 'application/javascript',
      '.svg': 'image/svg+xml',
      '.woff2': 'font/woff2',
    }[path.extname(file)] || 'application/octet-stream',
  )
  res.end(fs.readFileSync(file))
})
server.listen(0, '127.0.0.1', async () => {
  const b = await chromium.launch({ channel: 'msedge', args: ['--disable-gpu'] })
  try {
    const p = await b.newPage({ viewport: { width: 1240, height: 840 } })
    // A focus session started near a fixture event (for example dinner at 18:00) asks to confirm
    // the overlap. Accept it so the smoke run is independent of the wall-clock time.
    p.on('dialog', (d) => d.accept())
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    p.setDefaultTimeout(8000)
    const btn = (name) => p.getByRole('button', { name, exact: true }).first()
    const nav = async (name) => {
      if (await btn('Menu').isVisible()) await btn('Menu').click()
      await p.locator('nav').getByText(name, { exact: true }).click()
    }
    const save = () => p.locator('.dialog button[type=submit]').click()
    await p.goto('http://127.0.0.1:' + server.address().port)
    await p.waitForSelector('.hero')
    await p.evaluate(() => document.fonts.ready)

    if (process.env.RD_PREVIEW)
      await p.screenshot({ path: path.resolve(process.env.RD_PREVIEW, 'Dashboard.png') })
    await btn('+ JavaScript').click()
    await p.getByLabel('Target units').fill('8')
    await p.getByLabel('Deadline').fill('2027-02-28T21:00')
    await save()
    await btn('Add').click()
    await p.getByRole('dialog').getByRole('button', { name: 'Task', exact: true }).click()
    await p.getByLabel('Name', { exact: true }).fill('Study for finals')
    await save()
    await btn('Search').click()
    await p.locator('.dialog input').fill('Dinner 18:00-19:00')
    await btn('Create from text').click()
    await save()
    await btn('Start focus').click()
    await btn('Pause').click()

    await btn('Resume').click()
    await btn('Finish').click()
    await btn('Save time & finish').click()
    await btn('Skip for now').click()
    await nav('Goals')
    await btn('+ 1 lessons').click()
    await p.getByText('Roadmap', { exact: true }).waitFor()
    await btn('Compare plans').click()
    await p.getByText('Balanced · 6h / day', { exact: true }).waitFor()
    if (process.env.RD_PREVIEW)
      await p.screenshot({ path: path.resolve(process.env.RD_PREVIEW, 'Roadmap.png') })
    await p.reload()
    await p.locator('.itemName').getByText('Study for finals', { exact: true }).first().waitFor()
    await nav('Settings')
    await btn('Features').click()
    await p.getByPlaceholder('Find a feature').fill('module.courses')
    await p.locator('.switch input').first().uncheck()
    await nav('Goals')
    assert.equal(await p.getByText('JavaScript', { exact: true }).count(), 0)
    await nav('Today')
    await btn('Switch theme').click()
    await p.setViewportSize({ width: 390, height: 840 })

    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 390)
    await nav('Settings')
    await btn('Display').click()
    await p.getByLabel('Layout name').fill('Exam week')
    await btn('Move Checklist up').click()
    await btn('Save layout').click()
    await btn('Exam week').waitFor()
    await btn('Connections').click()
    await p.getByLabel('Enable this source').check()
    await p.getByLabel('Labels only', { exact: false }).fill('Course planning 30 min')
    await btn('Preview import').click()
    await btn('Approve 1 records').click()
    await nav('Checklist')
    await p.getByText('Course planning', { exact: true }).first().waitFor()
    await nav('Settings')
    await btn('Connections').click()
    await p.getByLabel('Enable this source').uncheck()
    await nav('Checklist')
    assert.equal(await p.getByText('Course planning', { exact: true }).count(), 0)
    await nav('Settings')
    await btn('Features').click()
    await p.getByPlaceholder('Find a feature').fill('module.finance')
    await p.locator('.switch input').first().check()
    await nav('Areas')
    await p.locator('.area').filter({ hasText: 'Finance' }).click()
    await p.getByRole('button', { name: /^\+ Budgets/ }).click()
    await p.getByLabel('Amount', { exact: true }).fill('1200')
    await save()
    await p.getByText('1200.00 remaining from 1200').waitFor()
    await nav('Assistant')
    await btn('Add memory').click()
    await p.getByLabel('Name', { exact: true }).fill('Prefer morning work')
    await p.getByLabel('Never include in AI requests').check()
    await save()
    await p.getByText('Prefer morning work', { exact: true }).waitFor()
    assert.ok(await p.getByRole('button', { name: 'Pin', exact: true }).isDisabled())
    await nav('Today')
    await p.getByLabel('Plan a change').fill('Dinner tomorrow 19:00-20:00')
    await btn('Plan').click()
    await p.getByLabel('Starts', { exact: true }).waitFor()
    await p.keyboard.press('Escape')
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 390)
    assert.deepEqual(errors, [])

    const mobile = await b.newPage({ viewport: { width: 390, height: 840 } })
    await mobile.addInitScript(() => {
      window.Rusty = {
        send(action, value) {
          if (action === 'vault:read:planner') return localStorage.getItem('testvault') || ''
          if (action === 'vault:write:planner') {
            localStorage.setItem('testvault', value)
            return 'ok'
          }
          if (action === 'wake') return localStorage.getItem('wakeTest') || '{"restricted":true}'
          if (action === 'summary') window.summary = JSON.parse(value)
          return ''
        },
      }
    })
    await mobile.goto('http://127.0.0.1:' + server.address().port)
    await mobile.waitForFunction(() => window.summary?.focus)
    const toggle = () =>
      mobile.evaluate(() => window.dispatchEvent(new CustomEvent('rd', { detail: { action: 'timer' } })))
    await toggle()
    await mobile.waitForFunction(() => window.summary?.end > 0)
    await mobile.waitForTimeout(3200)
    await toggle()
    await mobile.waitForFunction(() => window.summary.running && !window.summary.end)
    const left = await mobile.evaluate(() => window.summary.left)
    assert(left <= 2997 && left > 2985, 'Native pause should use action time, saw ' + left)
    await mobile.reload()
    await mobile.waitForFunction(() => window.summary?.running)
    assert.equal(await mobile.evaluate(() => window.summary.left), left)
    const showSchedule = () =>
      mobile.evaluate(() =>
        window.dispatchEvent(new CustomEvent('rd', { detail: { action: 'page', text: 'Schedule' } })),
      )
    await mobile.evaluate(() => {
      const db = JSON.parse(localStorage.getItem('testvault'))
      for (const k of ['module.sleep.wake_detection', 'integration.android']) {
        const id = 'flag:' + k
        db[id] = { kind: 'flag', title: k, done: true, id, at: Date.now(), rev: Date.now(), mod: 'tasks' }
      }
      localStorage.setItem('testvault', JSON.stringify(db))
    })
    mobile.setDefaultTimeout(5000)
    await mobile.reload()
    await mobile.waitForFunction(() => window.summary?.running)
    await showSchedule()
    await mobile.getByText(/Usage Access is off/).waitFor()
    await mobile.getByRole('button', { name: 'I’m awake', exact: true }).click()
    await mobile.getByLabel('Preparation time in minutes').waitFor()
    await mobile.keyboard.press('Escape')
    await mobile.evaluate(() => {
      localStorage.setItem('wakeTest', JSON.stringify({ time: Date.now() - 60000, idle: 8 * 3600000 }))
      window.dispatchEvent(new CustomEvent('rd', { detail: { action: 'refresh' } }))
    })
    const readDays = () =>
      mobile.evaluate(() =>
        Object.values(JSON.parse(localStorage.getItem('testvault'))).filter(
          (x) => x.kind === 'day' && !x.del,
        ),
      )
    await mobile.waitForFunction(() =>
      Object.values(JSON.parse(localStorage.getItem('testvault'))).some((x) => x.kind === 'day'),
    )
    assert.equal((await readDays())[0].minutes, 60)
    await mobile.reload()
    await mobile.waitForFunction(() => window.summary?.running)
    await showSchedule()
    await mobile.getByText(/Phone estimate at/).waitFor()
    assert.equal((await readDays()).length, 1)
    await mobile.evaluate(() => {
      const now = Date.now(),
        wake = now - 3 * 3600000
      const db = JSON.parse(localStorage.getItem('testvault'))
      for (const [key, x] of Object.entries(db)) if (x.kind === 'day' || x.kind === 'timer') delete db[key]
      const put = (id, kind, fields) =>
        (db[id] = { id, kind, at: now, rev: now, mod: 'sleep', title: id, ...fields })
      put('wake', 'day', { start: wake, wakeSample: wake, minutes: 60 })
      put('flag:nap', 'flag', { title: 'module.sleep.nap_detection', done: true })
      put('exam', 'event', {
        title: 'JS finals',
        mod: 'schedule',
        start: now + 12 * 3600000,
        end: now + 13 * 3600000,
      })
      localStorage.setItem('testvault', JSON.stringify(db))
      localStorage.setItem('rd:lastWake', String(wake))
      localStorage.setItem('wakeTest', JSON.stringify({ time: now - 3600000, idle: 75 * 60000 }))
    })
    mobile.once('dialog', (d) => d.accept())
    await mobile.reload()
    await mobile.waitForFunction(() =>
      Object.values(JSON.parse(localStorage.getItem('testvault'))).some(
        (x) => x.reason === 'Corrected early wake',
      ),
    )
    await mobile.evaluate(() => {
      localStorage.setItem('wakeTest', JSON.stringify({ time: Date.now() - 60000, idle: 25 * 60000 }))
      window.dispatchEvent(new CustomEvent('rd', { detail: { action: 'refresh' } }))
    })
    await mobile.waitForFunction(() =>
      Object.values(JSON.parse(localStorage.getItem('testvault'))).some((x) => x.title === 'Possible nap'),
    )
    assert.equal((await readDays()).length, 1)
    const exam = await mobile.evaluate(() => JSON.parse(localStorage.getItem('testvault')).exam.start)
    await mobile.evaluate(() => {
      const db = JSON.parse(localStorage.getItem('testvault'))
      const now = Date.now(),
        midnight = new Date(now).setHours(0, 0, 0, 0) - 86400000
      db.old = {
        id: 'old',
        kind: 'day',
        mod: 'sleep',
        title: 'Study',
        rev: now,
        at: now,
        start: midnight - 3600000,
        end: midnight + 3600000,
      }
      db.js = {
        id: 'js',
        kind: 'session',
        mod: 'tasks',
        title: 'Practice',
        rev: now,
        at: midnight + 1200000,
        minutes: 30,
        spans: [[midnight - 600000, midnight + 1200000]],
      }
      localStorage.setItem('testvault', JSON.stringify(db))
    })
    await mobile.reload()
    await mobile.waitForFunction(() => window.summary?.focus)
    const showInsights = () =>
      mobile.evaluate(() =>
        window.dispatchEvent(new CustomEvent('rd', { detail: { action: 'page', text: 'Insights' } })),
      )
    await showInsights()
    await mobile.getByText('30 min focus', { exact: true }).waitFor()
    await mobile.getByRole('button', { name: 'Calendar date' }).click()
    await mobile.getByText('20 min focus', { exact: true }).waitFor()
    await mobile.getByText('10 min focus', { exact: true }).waitFor()
    assert.equal(await mobile.evaluate(() => JSON.parse(localStorage.getItem('testvault')).exam.start), exam)
    await mobile.evaluate(() => {
      localStorage.setItem('rd:languageReports', 'ar')
      localStorage.setItem('rd:ui', 'en')
    })
    await mobile.reload()
    await mobile.waitForFunction(() => window.summary?.focus)
    await showInsights()
    await mobile.getByText('20 دقيقة تركيز', { exact: true }).waitFor()
    assert.equal(await mobile.getByText('متابعة الأسبوع').evaluate((el) => el.closest('[dir]').dir), 'rtl')
    await mobile.evaluate(() =>
      window.dispatchEvent(
        new CustomEvent('rd', {
          detail: { action: 'capture', text: 'JavaScript بكرة من ٦ ونص لحد ٨ بالليل' },
        }),
      ),
    )
    await mobile.getByLabel('Starts', { exact: true }).waitFor()
    assert.equal((await mobile.getByLabel('Starts', { exact: true }).inputValue()).slice(-5), '18:30')
    console.log(
      'Corrected false wake, nap, cross-midnight totals, exam stability, RTL reports, and mixed input passed',
    )
    console.log('UI flow, pause, restricted wake, manual fallback and single 60-minute preparation passed')
  } catch (e) {
    console.error(e)
    process.exitCode = 1
  } finally {
    await b.close()
    server.close()
  }
})

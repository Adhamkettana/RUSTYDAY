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
    p.setDefaultTimeout(6500)
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    await p.addInitScript(() => {
      let now = Date.now()
      Date.now = () => now
      const db = {
        timer: {
          id: 'timer',
          mod: 'tasks',
          title: 'Review',
          kind: 'timer',
          at: now,
          rev: now,
          phase: 'work',
          start: now,
          end: now + 50 * 60000,
          minutes: 50,
          runId: 'one',
          runningSince: now,
        },
      }
      for (const key of [
        'feature.focus',
        'feature.focus.pomodoro',
        'feature.focus.extensions',
        'feature.notifications',
        'feature.observation',
        'feature.observation.app_usage',
        'integration.windows',
        'module.wellbeing',
        'module.wellbeing.distraction_alerts',
      ]) {
        const id = 'flag:' + key
        db[id] = { id, kind: 'flag', mod: 'tasks', title: key, done: true, at: now, rev: now }
      }
      window.notifications = []
      window.Notification = class {
        static permission = 'granted'
        constructor(title, args) {
          if (title === 'Focus check') window.notifications.push(args.body)
        }
      }
      window.samples = 0
      window.unsafe = []
      window.isTauri = true
      window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} }
      window.__TAURI_INTERNALS__ = {
        transformCallback: () => 1,
        unregisterCallback: () => {},
        invoke: async (cmd, args) => {
          if (cmd === 'vault_get')
            return args.slot === 'planner' ? sessionStorage.getItem('fixture') || JSON.stringify(db) : ''
          if (cmd === 'foreground') {
            window.samples++
            if (window.hold)
              return new Promise((resolve) => {
                window.resolveSample = resolve
              })
            return 'video.exe'
          }
          if (cmd === 'vault_set' && args.slot === 'planner') {
            window.snapshot = JSON.parse(args.value)
            sessionStorage.setItem('fixture', args.value)
          }
          if (cmd === 'desktop_action') window.unsafe.push(args)
          return 1
        },
      }
      localStorage.setItem('rd:started', '1')
      localStorage.setItem('rd:distractions', 'video.exe')
      const regular = window.setInterval,
        clear = window.clearInterval
      const intervals = new Map()
      let id = 0
      window.setInterval = (fn, ms, ...args) => {
        if (ms !== 15000) return regular(fn, ms, ...args)
        intervals.set(--id, fn)
        return id
      }
      window.clearInterval = (id) => (id < 0 ? intervals.delete(id) : clear(id))
      window.advance = async (ticks) => {
        for (let i = 0; i < ticks; i++) {
          now += 15000
          for (const fn of Array.from(intervals.values())) await fn()
        }
      }
    })
    await p.goto('http://127.0.0.1:' + server.address().port)
    const btn = (name) => p.getByRole('button', { name, exact: true }).first()
    await btn('Finish').waitFor()
    await p.evaluate(() => window.advance(25))
    await p.waitForFunction(() => window.notifications.length === 1)
    await btn('+ 5 minutes').click()
    await p.waitForFunction(() => window.snapshot?.timer?.extensions === 1)
    await p.evaluate(() => window.advance(143))
    await p.waitForFunction(() => window.notifications.length >= 3)
    await p.waitForTimeout(180)
    const messages = await p.evaluate(() => window.notifications)
    assert.equal(messages.length, 3)
    assert.equal(new Set(messages).size, 3)
    assert.match(messages[0], /come back/)
    assert.match(messages[1], /15 minutes/)
    assert.match(messages[2], /break/)
    if (process.env.RD_LEVELS) fs.writeFileSync(process.env.RD_LEVELS, '5,15,30')
    await btn('Finish').click()
    await btn('Save time & finish').click()
    await p.getByRole('button', { name: /Start .*min break/ }).click()
    await p.waitForFunction(() => window.snapshot?.timer?.phase === 'break')
    const before = await p.evaluate(() => window.samples)
    assert.ok(before >= 165)
    await p.evaluate(() => window.advance(28))
    assert.equal(await p.evaluate(() => window.samples), before)
    assert.equal(await p.evaluate(() => window.notifications.length), 3)
    assert.deepEqual(await p.evaluate(() => window.unsafe), [])
    assert.deepEqual(errors, [])
    console.log(
      '42 simulated minutes including an extension, three distinct prompts, no tracking in break and no desktop intervention.',
    )
    // Switch off the parent while a synthetic app-usage query is still in flight.
    await p.evaluate(() => sessionStorage.removeItem('fixture'))
    await p.reload()
    await btn('Finish').waitFor()
    await p.evaluate(() => window.advance(5))
    await p.evaluate(() => {
      window.hold = true
      window.inflight = window.advance(1)
    })
    await p.waitForFunction(() => !!window.resolveSample)
    const samples = await p.evaluate(() => window.samples)
    await p.locator('nav').getByText('Settings', { exact: true }).click()
    await btn('Features').click()
    await p
      .locator('select')
      .filter({ has: p.locator('option[value="feature"]') })
      .first()
      .selectOption('feature')
    await p.getByPlaceholder('Find a feature').fill('feature.observation')
    await p.locator('.switch input').first().uncheck()
    await p.waitForFunction(() => window.snapshot?.['flag:feature.observation']?.done === false)
    await p.evaluate(async () => {
      window.hold = false
      window.resolveSample('video.exe')
      await window.inflight
      await window.advance(80)
    })
    assert.equal(await p.evaluate(() => window.samples), samples)
    assert.equal(await p.evaluate(() => window.notifications.length), 0)
    assert.equal(await p.evaluate(() => window.snapshot['flag:feature.observation.app_usage'].done), true)
    await p.reload()
    await btn('Finish').waitFor()
    await p.evaluate(() => window.advance(50))
    assert.equal(await p.evaluate(() => window.samples), 0)
    assert.equal(await p.evaluate(() => window.notifications.length), 0)
    assert.deepEqual(errors, [])
    console.log(
      'Turning off Activity awareness during an in-flight sample stopped monitoring and alerts through reload. The child preference survived.',
    )
  } catch (e) {
    console.error(e)
    process.exitCode = 1
  } finally {
    await b.close()
    server.close()
  }
})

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
      const now = Date.now()
      const item = (id, kind, title, extra = {}) => ({
        id,
        kind,
        title,
        mod: 'tasks',
        at: now,
        rev: now,
        ...extra,
      })
      const db = {
        timer: item('timer', 'timer', 'Focus', {
          mod: 'courses',
          parent: 'courseTask',
          phase: 'work',
          start: now,
          end: now + 300000,
          minutes: 5,
        }),
        courseTask: item('courseTask', 'task', 'COURSE-SYNTHETIC', { mod: 'courses', minutes: 15 }),
        coursePin: item('coursePin', 'memo', 'COURSE-PIN', { pin: true, mod: 'courses' }),
        withheld: item('withheld', 'task', 'PRIVATE-LESSON', {
          restricted: true,
          minutes: 25,
          notes: 'PRIVATE-BODY',
        }),
        excluded: item('excluded', 'memo', 'PRIVATE-CHROME', { pin: true, origin: 'chrome' }),
        sensitive: item('sensitive', 'memo', 'PRIVATE-PIN', { pin: true, restricted: true }),
        permitted: item('permitted', 'memo', 'Short sessions preferred', { pin: true }),
      }
      localStorage.setItem('rd:studyApps', 'chrome.exe')
      localStorage.setItem('rd:usage:chrome', '1')
      window.records = db
      const interval = window.setInterval
      window.setInterval = (fn, ms, ...args) => interval(fn, ms === 15000 ? 350 : ms, ...args)
      for (const key of [
        'module.courses',
        'feature.memory',
        'feature.memory.pinning',
        'module.assistant.memory',
        'integration.windows',
        'integration.chrome',
        'feature.observation',
        'feature.observation.app_usage',
        'feature.observation.study_detection',
        'provider.codex',
        'provider.opencode',
        'feature.routing',
        'feature.routing.fallback',
        'module.assistant.chat',
        'module.assistant',
      ]) {
        const id = 'flag:' + key
        db[id] = { id, kind: 'flag', mod: 'tasks', title: key, done: true, at: Date.now(), rev: Date.now() }
      }
      window.outbound = []
      window.cancelled = 0
      window.isTauri = true
      window.__TAURI_INTERNALS__ = {
        transformCallback: () => 1,
        unregisterCallback: () => {},
        invoke: async (cmd, args) => {
          if (cmd === 'vault_get') return args.slot === 'planner' ? JSON.stringify(db) : ''
          if (cmd === 'foreground') return 'chrome.exe'
          if (cmd === 'vault_set' && args.slot === 'planner') window.records = JSON.parse(args.value)
          if (cmd === 'installed') return ['codex', 'opencode', 'antigravity']
          if (cmd === 'cancel') {
            window.cancelled++
            window.finish?.('discard this response')
          }
          if (cmd === 'consult') {
            window.outbound.push(args)
            if (args.prompt.includes('pause test')) return new Promise((resolve) => (window.finish = resolve))
            if (args.provider === 'codex') throw Error('Provider unavailable')
            return 'هنبدأ بمهمة واحدة.'
          }
          return 1
        },
      }
      window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} }
    })
    await p.goto('http://127.0.0.1:' + server.address().port)
    await p.locator('nav').getByText('Assistant', { exact: true }).click()
    const button = (name) => p.getByRole('button', { name, exact: true }).first()
    const ask = async (message) => {
      await p.locator('textarea').first().fill(message)
      await button('Ask AI').click()
      await button('Confirm').click()
    }
    await p.waitForFunction(() =>
      Object.values(window.records).some(
        (r) => r.kind === 'activity' && r.title === 'Study' && r.amount >= 15,
      ),
    )
    await p.getByLabel('Include briefing and permitted pinned memories').check()
    await ask('Short planning suggestion')
    await p.getByText('هنبدأ بمهمة واحدة.', { exact: true }).waitFor()
    assert.deepEqual(await p.evaluate(() => window.outbound.map((x) => x.provider)), ['codex', 'opencode'])
    assert.equal(await p.evaluate(() => window.outbound[0].language), 'ar')
    const outgoing = await p.evaluate(() => window.outbound)
    for (const request of outgoing) {
      assert.match(request.prompt, /Short sessions preferred/)
      assert.match(request.prompt, /COURSE-PIN/)
      assert.doesNotMatch(request.prompt, /PRIVATE-/)
    }
    const activity = await p.evaluate(() =>
      Object.values(window.records).filter((r) => r.kind === 'activity'),
    )
    assert.doesNotMatch(JSON.stringify(activity), /PRIVATE-|chrome\.exe|https?:|notes|path|filename/i)
    console.log(
      'Synthetic foreground study, metadata-only activity, restricted context and pinned memory permissions passed.',
    )
    await p.locator('nav').getByText('Settings', { exact: true }).click()
    await button('Features').click()
    await p.getByPlaceholder('Find a feature').fill('module.courses')
    await p.locator('.switch input').first().uncheck()
    await p.waitForFunction(() => window.records.timer.del === true)
    const atStop = await p.evaluate(() =>
      JSON.stringify(Object.values(window.records).filter((x) => x.kind === 'activity')),
    )
    await p.waitForTimeout(1100)
    assert.equal(
      await p.evaluate(() =>
        JSON.stringify(Object.values(window.records).filter((x) => x.kind === 'activity')),
      ),
      atStop,
    )
    await p.locator('nav').getByText('Assistant', { exact: true }).click()
    await p.getByLabel('Include briefing and permitted pinned memories').check()
    await ask('After disabling Courses')
    await p.waitForFunction(() => window.outbound.length === 4)
    for (const request of await p.evaluate(() => window.outbound.slice(2))) {
      assert.match(request.prompt, /Short sessions preferred/)
      assert.doesNotMatch(request.prompt, /COURSE-|PRIVATE-/)
    }
    assert.ok(await p.evaluate(() => window.records.coursePin.pin && !window.records.courseTask.del))
    console.log(
      'Disabling Courses during focus ended the clock and study samples. Both authorized provider prompts excluded the preserved course pin.',
    )
    await ask('pause test')
    await p.waitForFunction(() => window.outbound.length === 5)
    await button('Pause AI & tracking').click()
    await p.waitForFunction(() => window.cancelled > 0)
    await p.waitForTimeout(350)
    assert.equal(await p.getByText('discard this response').count(), 0)
    assert.equal(await p.evaluate(() => window.outbound.length), 5)
    assert.deepEqual(errors, [])
    console.log(
      'Simulated Windows adapters passed: approval, unavailable primary, approved fallback, Egyptian Arabic, emergency cancellation and discarded reply.',
    )
  } catch (e) {
    console.error(e)
    process.exitCode = 1
  } finally {
    await b.close()
    server.close()
  }
})

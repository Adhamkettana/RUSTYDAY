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
    for (const device of ['phone', 'desktop']) {
      const phone = device === 'phone'
      const p = await b.newPage({
        viewport: phone ? { width: 320, height: 680 } : { width: 1220, height: 850 },
      })
      p.setDefaultTimeout(5000)
      p.on('dialog', (d) => d.accept())
      const errors = []
      p.on('pageerror', (e) => errors.push(e.message))
      await p.addInitScript((phone) => {
        let data = {},
          totals = []
        for (const title of [
          'module.tasks',
          'module.courses',
          'module.fitness',
          'module.courses.outline_import',
          'integration.windows',
          'integration.telegram',
          'integration.notion',
          'integration.youtube',
          'integration.android',
          'integration.samsung_health',
          'integration.custom',
          'integration.udemy',
          'integration.spotify',
        ]) {
          const id = 'flag:' + title
          data[id] = { id, title, kind: 'flag', mod: 'tasks', done: true, at: Date.now(), rev: Date.now() }
        }
        window.records = data
        if (phone) {
          window.Rusty = {
            send(cmd, value) {
              if (cmd === 'vault:read:planner') return JSON.stringify(data)
              if (cmd === 'vault:write:planner') window.records = data = JSON.parse(value)
              if (cmd.startsWith('vault:write:')) return 'ok'
              if (cmd === 'summary') window.ready = true
              if (cmd === 'healthPreview') {
                const status = ['denied', 'granted', 'preview'][window.count || 0]
                window.count = (window.count || 0) + 1
                setTimeout(
                  () =>
                    window.dispatchEvent(
                      new CustomEvent('rdhealth', {
                        detail: { type: value, total: 1234, at: Date.now(), status },
                      }),
                    ),
                  30,
                )
              }
              if (cmd === 'healthSaved') return JSON.stringify(totals)
              if (cmd === 'healthSave') {
                totals = [JSON.parse(value)]
                return 'ok'
              }
              if (cmd === 'healthClear') {
                totals = []
                window.cleared = true
                return 'ok'
              }
              return ''
            },
          }
        } else {
          window.isTauri = true
          window.__TAURI_INTERNALS__ = {
            transformCallback: () => 1,
            unregisterCallback: () => {},
            invoke: async (cmd, args) => {
              if (cmd === 'vault_get') return args.slot === 'planner' ? JSON.stringify(data) : ''
              if (cmd === 'vault_set' && args.slot === 'planner')
                window.records = data = JSON.parse(args.value)
              if (cmd === 'installed') return []
              if (cmd === 'spotify_control') window.player = args.action
              if (cmd === 'preview_metadata') {
                if (args.token !== 'fixtureToken99') throw Error('Unexpected key')
                let done = args.source === 'notion' && !!window.records['synthetic:' + args.source]
                return [
                  {
                    title: done ? 'Changed task' : 'Fixture task',
                    done,
                    id: 'synthetic:' + args.source,
                    url: '',
                  },
                ]
              }
              return 1
            },
          }
          window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} }
        }
      }, phone)
      await p.goto('http://127.0.0.1:' + server.address().port)
      if (phone) {
        await p.waitForFunction(() => window.ready)
        await p.evaluate(() =>
          window.dispatchEvent(new CustomEvent('rd', { detail: { action: 'page', text: 'Settings' } })),
        )
      } else await p.locator('nav').getByText('Settings', { exact: true }).click()
      const button = (name) => p.getByRole('button', { name, exact: true }).first()
      await button('Connections').click()
      const source = p
        .locator('select')
        .filter({ has: p.locator('option[value="udemy"]') })
        .first()
      await source.selectOption('custom')
      await button('Load example').click()
      await button('Review permissions').click()
      await button('Register disabled').click()
      assert(await button('Import from Study list').isDisabled())
      await p
        .getByLabel(/Study list/)
        .first()
        .check()
      await button('Import from Study list').click()
      await p
        .getByLabel('Selected packet')
        .fill(
          JSON.stringify({
            from: 'study',
            version: 1,
            rows: [{ id: 'first', type: 'task', title: 'Synthetic' }],
          }),
        )
      await button('Preview packet').click()
      await button('Import reviewed items (1)').click()
      await p.waitForFunction(() => window.records['cx:study:first']?.restricted)
      await button('Unregister').click()
      await source.selectOption('udemy')
      await p.getByLabel('Import course totals').check()
      await p.getByLabel('Course | total | completed').fill('JavaScript | ٣٠ | ٧')
      await p.getByLabel('Finish by').fill('2095-09-09')
      await button('Review courses').click()
      await button('Save courses (1)').click()
      await p.waitForFunction(() =>
        Object.values(window.records).some(
          (i) => i.kind === 'goal' && i.amount === 7 && i.total === 30 && i.restricted,
        ),
      )
      if (phone) {
        await source.selectOption('samsung_health')
        for (const message of ['Permission denied', 'Permission granted', 'steps today']) {
          await button('Steps today').click()
          await p.getByText(message).last().waitFor()
        }
        await button('Save on phone').click()
        await button('Delete saved totals').click()
        assert(await p.evaluate(() => window.cleared))
        assert(!(await p.evaluate(() => JSON.stringify(window.records).includes('"total":1234'))))
        assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 320)
      } else {
        for (const s of ['telegram', 'youtube', 'notion', 'notion']) {
          await source.selectOption(s)
          await p.getByLabel('Allow one-time previews on this PC').check()
          await p.getByLabel(/chat ID|Playlist ID|Data source ID/).fill('123456789')
          const pass = p.locator('input[type=password]').first()
          await pass.fill('fixtureToken99')
          await button('Preview from service').click()
          await p
            .getByLabel(/Fixture task|Changed task/)
            .first()
            .check()
          assert.equal(await pass.inputValue(), '')
          await button('Save selected tasks (1)').click()
          await p.getByText('Saved selected tasks.').waitFor()
          assert(
            !(await p.evaluate(() =>
              JSON.stringify([window.records, localStorage]).includes('fixtureToken99'),
            )),
          )
        }
        await p.waitForFunction(
          () =>
            window.records['synthetic:notion']?.done &&
            window.records['synthetic:notion'].title === 'Changed task',
        )
        await source.selectOption('spotify')
        await button('pause').click()
        await p.waitForFunction(() => window.player === 'pause')
      }
      assert.deepEqual(errors, [])
      console.log(device, 'connection previews, consent and local persistence OK')
      await p.close()
    }
  } finally {
    await b.close()
    server.close()
  }
})

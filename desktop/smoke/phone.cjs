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
    const mobile = await b.newPage({ viewport: { width: 390, height: 840 } })
    await mobile.addInitScript(() => {
      window.Rusty = {
        send(action, value) {
          if (action === 'vault:read:planner') return localStorage.getItem('testvault') || ''
          if (action === 'vault:write:planner') {
            localStorage.setItem('testvault', value)
            return 'ok'
          }
          if (action.startsWith('vault:write:')) return 'ok'
          if (action === 'voiceStatus')
            return JSON.stringify({
              installed: true,
              online: true,
              permission: 'granted',
              cloudEnabled: true,
            })
          if (action === 'dictate') {window.engine = JSON.parse(value).engine;window.profile=JSON.parse(value).profile}
          if (action === 'wake') return localStorage.getItem('wakeTest') || '{"restricted":true}'
          if (action === 'summary') window.summary = JSON.parse(value)
          return ''
        },
      }
    })
    await mobile.goto('http://127.0.0.1:' + server.address().port)
    await mobile.waitForFunction(() => window.summary?.focus)

    mobile.setDefaultTimeout(4500)
    const btn = (name) => mobile.getByRole('button', { name, exact: true })
    const go = async (text) => {
      await mobile.evaluate(
        (text) => window.dispatchEvent(new CustomEvent('rd', { detail: { action: 'page', text } })),
        text,
      )
      await mobile.waitForTimeout(350)
    }
    const snap = async (name) => {
      assert.equal(
        await mobile.evaluate(() => document.documentElement.scrollWidth),
        mobile.viewportSize().width,
        name,
      )
      if (process.env.RD_PREVIEW)
        await mobile.screenshot({ path: path.join(process.env.RD_PREVIEW, 'ui9-' + name + '.png') })
    }
    await mobile.setViewportSize({ width: 360, height: 650 })
    await go('Assistant')
    await snap('assistant')
    await btn('Dictate').click()
    await snap('picker')
    await btn('Start recording').click()
    assert.equal(await mobile.evaluate(() => window.engine), 'local')
    assert.equal(await mobile.evaluate(() => window.profile),'wide')
    await mobile.evaluate(() =>
      window.dispatchEvent(new CustomEvent('rdvoice', { detail: 'محاضرة JavaScript الساعة ٦' })),
    )

    await mobile.waitForFunction(() => !!document.querySelector('textarea')?.value.includes('JavaScript'))
    await btn('Dictate').click()
    await mobile.getByText('Android online speech', { exact: true }).click()
    let prompts = 0
    mobile.on('dialog', (d) => {
      prompts++
      d.dismiss()
    })
    await btn('Start recording').click()
    assert.equal(prompts, 1)
    assert.equal(await mobile.evaluate(() => window.engine), 'local')
    await btn('Cancel').click()
    await mobile.setViewportSize({ width: 320, height: 610 })
    for (const name of ['Settings', 'Checklist', 'Schedule', 'Goals', 'Assistant']) {
      await go(name)
      await snap(name + '320')
    }
    console.log('Android layout, private draft, denied online consent OK')
  } finally {
    await b.close()
    server.close()
  }
})

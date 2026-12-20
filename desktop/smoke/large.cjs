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
  const b = await chromium.launch({
    channel: 'msedge',
    args: ['--disable-gpu', '--enable-precise-memory-info'],
  })
  try {
    const p = await b.newPage({ viewport: { width: 1240, height: 840 } })
    p.setDefaultTimeout(25000)
    await p.addInitScript(() => {
      const db = {}
      const now = Date.now()
      for (let n = 0; n < 1500; n++) {
        const id = 'task' + n
        db[id] = {
          id,
          title: 'Practice topic ' + (n + 1),
          mod: 'tasks',
          kind: 'task',
          rev: now,
          at: now,
          minutes: 25,
        }
      }
      localStorage.setItem('rd:started', '1')
      localStorage.setItem('rd:data', JSON.stringify(db))
    })
    await p.goto('http://127.0.0.1:' + server.address().port)
    await p.waitForSelector('.hero')
    await p.evaluate(() => document.fonts.ready)
    await p.waitForTimeout(700)
    console.log(
      '1,500 task dashboard',
      await p.evaluate(() => ({
        elements: document.getElementsByTagName('*').length,
        tasks: Object.keys(JSON.parse(localStorage.getItem('rd:data'))).filter((id) => id.startsWith('task'))
          .length,
        heapMiB: performance.memory
          ? Math.round((performance.memory.usedJSHeapSize / 1048576) * 10) / 10
          : null,
      })),
    )
    if (process.argv.includes('--verify')) {
      assert((await p.locator('*').count()) < 1200)
      await p.getByRole('button', { name: 'Search all tasks' }).click()
      await p.getByLabel('Find a task').fill('Practice topic 1500')
      await p.getByText('Practice topic 1500', { exact: true }).first().waitFor()
      console.log('Task 1,500 accessible')
    }
  } catch (e) {
    console.error(e)
    process.exitCode = 1
  } finally {
    await b.close()
    server.close()
  }
})

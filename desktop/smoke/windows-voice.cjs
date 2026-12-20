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
      // Synthetic source. Never call a system capture device even with permission granted.
      Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>{
        const ctx=new AudioContext()
        const oscillator=ctx.createOscillator()
        const destination=ctx.createMediaStreamDestination()
        oscillator.connect(destination)
        oscillator.start()
        await ctx.resume()
        const track=destination.stream.getAudioTracks()[0]
        const stop=track.stop.bind(track)
        window.stopped=false
        track.stop=()=>{stop();window.stopped=true;if(ctx.state!=='closed')void ctx.close()}
        return destination.stream
      }})
      window.__TAURI_INTERNALS__ = {
        transformCallback: () => 1,
        unregisterCallback: () => {},
        invoke: async (cmd, args) => {
          if(cmd==='voice_ready')return true
          if(cmd==='voice_decode'){
            if(!(args instanceof Uint8Array)||args[0]!==2||args.length<3201||args.length>480001||!args.some(x=>x)) throw new Error('Invalid audio packet')
            window.sent=true
            return 'مذاكرة JavaScript'
          }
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
    const button=name=>p.getByRole('button',{name,exact:true}).first()
    await button('Dictate').click()
    await button('Start recording').click()
    await p.getByText(/Recording…/).waitFor()
    await p.waitForTimeout(1600)
    await button('Done').click()
    await p.waitForFunction(()=>document.querySelector('textarea')?.value.includes('مذاكرة'))
    assert.equal(await p.evaluate(()=>window.sent),true)
    assert.equal(await p.evaluate(()=>window.stopped),true)
    await button('Dictate').click()
    await button('Start recording').click()
    await p.getByText(/Recording…/).waitFor()
    await button('Cancel').click()
    assert.equal(await p.evaluate(()=>window.stopped),true)
    assert.deepEqual(errors,[])
    console.log('Windows audio worklet with generated signal, stop, draft and cancellation passed')
  } finally {await b.close();server.close()}
})

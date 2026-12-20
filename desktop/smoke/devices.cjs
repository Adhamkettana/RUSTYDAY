// All cloud traffic is intercepted inside disposable browser contexts. Only localhost is served.
const fs = require('node:fs'),
  path = require('node:path'),
  http = require('node:http')
const { chromium } = require('playwright-core'),
  assert = require('node:assert/strict')
const { PGlite } = require('@electric-sql/pglite')
const root = path.resolve(__dirname, '../dist')
const server = http.createServer((req, res) => {
  const file = path.resolve(root, '.' + (req.url === '/' ? '/index.html' : req.url))
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file)) {
    res.writeHead(404)
    res.end()
    return
  }
  res.setHeader(
    'Content-Type',
    { '.js': 'application/javascript', '.html': 'text/html', '.css': 'text/css', '.svg': 'image/svg+xml' }[
      path.extname(file)
    ] || 'application/octet-stream',
  )
  res.end(fs.readFileSync(file))
})
const A = '11111111-1111-4111-8111-111111111111',
  B = '22222222-2222-4222-8222-222222222222'
async function run() {
  const db = new PGlite()
  const browser = await chromium.launch({ channel: 'msedge', args: ['--disable-gpu'] })
  try {
    await db.exec(
      "create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);insert into auth.users values ('" +
        A +
        "'),('" +
        B +
        "');create function auth.uid() returns uuid language sql stable as $$select current_setting('test.uid')::uuid$$;grant usage on schema auth to authenticated",
    )
    for (const file of ['001_sync.sql', '003_coordination.sql', '004_terminal.sql'])
      await db.exec(fs.readFileSync(path.resolve(__dirname, '../../supabase', file), 'utf8'))
    const now = Date.now(),
      base = { at: now, mod: 'tasks', rev: now }
    const seed = {}
    for (const name of [
      'feature.notifications',
      'feature.notifications.deduplication',
      'feature.notifications.dismissal',
      'module.tasks',
      'feature.routing',
    ]) {
      const id = 'flag:' + name
      seed[id] = { ...base, id, title: name, kind: 'flag', done: true }
    }
    seed.example = {
      ...base,
      id: 'example',
      kind: 'task',
      title: 'Test checklist',
      goal: 'goal',
      due: now + 9 * 60000,
    }
    seed.goal = { ...base, id: 'goal', kind: 'goal', title: 'JS', mod: 'courses', total: 10 }
    seed.expired = {
      ...base,
      id: 'expired',
      kind: 'request',
      title: 'Expired example',
      mod: 'assistant',
      expires: now - 10,
    }
    const errors = []
    async function tab(phone, initial) {
      const p = await browser.newPage({ viewport: { width: phone ? 390 : 1230, height: 850 } })
      p.setDefaultTimeout(8000)
      p.on('pageerror', (e) => errors.push(e.message))
      const state = { p, offline: false, owner: A }
      await p.routeWebSocket('**/*', () => {})
      await p.route('**/*', async (route) => {
        const req = route.request(),
          url = new URL(req.url())
        if (url.hostname === '127.0.0.1') return route.continue()
        if (url.hostname !== 'fixture.supabase.co' || state.offline) return route.abort()
        const headers = {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Headers': '*',
          'Access-Control-Allow-Methods': 'POST,GET,OPTIONS',
        }
        const send = (data, status = 200) =>
          route.fulfill({
            status,
            headers,
            contentType: 'application/json',
            body: status === 204 ? '' : JSON.stringify(data),
          })
        try {
          if (req.method() === 'OPTIONS') return send(null, 204)
          const body = req.postDataJSON() || {}
          if (url.pathname === '/auth/v1/token') {
            state.owner = body.email.startsWith('bob') ? B : A
            return send({
              access_token: 'fixture-only',
              refresh_token: 'fake',
              token_type: 'bearer',
              expires_in: 3600,
              user: { id: state.owner, email: body.email, app_metadata: {}, user_metadata: {} },
            })
          }
          if (url.pathname === '/auth/v1/logout') return send(null, 204)
          const data = await db.transaction(async (t) => {
            await t.exec("set local role authenticated;set local test.uid='" + state.owner + "'")
            const rows = async (s, args = []) => (await t.query(s, args)).rows
            if (url.pathname.endsWith('rustyday_apply')) {
              await rows('select public.rustyday_apply($1::jsonb)', [JSON.stringify(body.changes)])
              return null
            }
            if (url.pathname.endsWith('rustyday_try_claim')) {
              return (
                await rows('select public.rustyday_try_claim($1,$2,$3) as ok', [
                  body.p_key,
                  body.p_expires,
                  body.p_revision,
                ])
              )[0].ok
            }
            assert.equal(url.pathname, '/rest/v1/rustyday_records')
            const q = url.searchParams,
              where = q.get('record_id') || ''
            assert.equal(q.get('owner_id'), 'eq.' + state.owner)
            if (q.get('select') === 'payload') {
              const ids = where
                .slice(4, -1)
                .split(',')
                .map((s) => s.replace(/"/g, ''))
              return rows('select payload from public.rustyday_records where record_id=any($1::text[])', [
                ids,
              ])
            }
            return rows(
              "select record_id,revision::float8 as revision,payload->>'changeId' as change_id,payload->>'kind' as kind,payload->>'done' as closed,payload->>'del' as removed from public.rustyday_records where record_id>$1 order by record_id limit 200",
              [where.slice(3)],
            )
          })
          return send(data)
        } catch (e) {
          errors.push(String(e))
          return send({ message: String(e) }, 400)
        }
      })
      await p.addInitScript(
        ({ phone, initial }) => {
          if (!localStorage.getItem('rd:started')) {
            localStorage.setItem('rd:started', '1')
            localStorage.setItem('rd:sync:Alerts', '1')
            localStorage.setItem('rd:sync:AI queue', '1')
            localStorage.setItem('rd:data', JSON.stringify(initial))
          }
          if (phone)
            window.Rusty = {
              send(action, value) {
                if (action.startsWith('vault:read:')) return localStorage.getItem(action.slice(11)) || ''
                if (action.startsWith('vault:write:')) {
                  localStorage.setItem(action.slice(12), value)
                  return 'ok'
                }
                return ''
              },
            }
        },
        { phone, initial },
      )
      await p.goto('http://127.0.0.1:' + server.address().port)
      state.button = (name) => p.getByRole('button', { name, exact: true }).first()
      state.nav = async (name) => {
        if (phone)
          await p.evaluate(
            (text) => window.dispatchEvent(new CustomEvent('rd', { detail: { action: 'page', text } })),
            name,
          )
        else await p.locator('nav').getByText(name, { exact: true }).click()
      }
      state.read = () =>
        p.evaluate(() => JSON.parse(localStorage.getItem(window.Rusty ? 'planner' : 'rd:data') || '{}'))
      state.connect = async (email = 'alice@example.invalid') => {
        await state.nav('Settings')
        await state.button('Sync').click()
        await p.locator('[name=url]').fill('https://fixture.supabase.co')
        await p.locator('[name=key]').fill('sb_publishable_fixture')
        await p.locator('[name=email]').fill(email)
        await p.locator('[name=password]').fill('local-fixture')
        await state.button('Sign in and sync').click()
        if (email.startsWith('alice'))
          await p
            .getByText(/^Synced ·/)
            .last()
            .waitFor()
      }
      state.refresh = () => p.evaluate(() => window.dispatchEvent(new Event('online')))
      return state
    }
    async function eventually(test, msg) {
      for (let i = 0; i < 70; i++) {
        if (await test()) return
        await new Promise((r) => setTimeout(r, 130))
      }
      throw Error(msg + ' ' + errors.join(','))
    }
    const desktop = await tab(false, seed)
    await desktop.connect()
    assert((await desktop.read()).expired.del)
    const phone = await tab(true, {})
    await phone.connect()
    assert.equal((await phone.read()).example.title, 'Test checklist')
    await desktop.nav('Today')
    await phone.nav('Today')
    await desktop.p.evaluate(() =>
      window.dispatchEvent(new CustomEvent('rd', { detail: { action: 'refresh' } })),
    )
    await desktop.button('Dismiss Test checklist').click()
    await desktop.refresh()
    await eventually(
      async () =>
        (
          await db.query(
            "select 1 from public.rustyday_records where payload->>'kind'='notice' and payload->>'done'='true'",
          )
        ).rows.length,
      'dismiss on server',
    )
    await phone.refresh()
    await eventually(
      async () => Object.values(await phone.read()).some((i) => i.kind === 'notice' && i.done),
      'dismiss on phone',
    )
    phone.offline = true
    await phone.button('Complete').click()
    await desktop.button('Complete').click()
    await desktop.refresh()
    await eventually(
      async () =>
        (await db.query("select 1 from public.rustyday_records where payload->>'kind'='log'")).rows.length,
      'desktop credit',
    )
    phone.offline = false
    await phone.refresh()
    await phone.p.waitForTimeout(1700)
    await desktop.refresh()
    await eventually(
      async () =>
        JSON.stringify((await desktop.read()).example.changeId) ===
        JSON.stringify((await phone.read()).example.changeId),
      'matching completion',
    )
    const logs = (await db.query("select payload from public.rustyday_records where payload->>'kind'='log'"))
      .rows
    assert.equal(logs.length, 1)
    assert.equal(logs[0].payload.amount, 1)
    // The two clients share only the local PostgreSQL fixture. Exercise actual UI edits.
    const at = new Date(),
      start = new Date(+at + 50 * 60000),
      end = new Date(+at + 110 * 60000)
    const hhmm = (d) => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')
    await desktop.nav('Today')
    await desktop.button('Search').click()
    await desktop.p
      .locator('.dialog input')
      .first()
      .fill(
        'Outing ' +
          (start.getDate() !== at.getDate() ? 'tomorrow ' : '') +
          hhmm(start) +
          '-' +
          hhmm(end) +
          ' travel 20 min',
      )
    await desktop.button('Create from text').click()
    assert.equal(await desktop.p.getByLabel('Travel minutes each way').inputValue(), '20')
    await desktop.p.locator('.dialog button[type=submit]').click()
    await desktop.refresh()
    await eventually(
      async () =>
        (await db.query("select 1 from public.rustyday_records where payload->>'kind'='event'")).rows.length,
      'event sync',
    )
    await phone.refresh()
    await phone.nav('Schedule')
    const block = phone.p.locator('button.line.event').filter({ hasText: 'Outing' }).first()
    await block.waitFor()
    assert.match(await block.innerText(), new RegExp(hhmm(new Date(+start - 20 * 60000))))
    await block.click()
    await phone.p.locator('input[placeholder="e.g. Final exam"]').fill('Updated on phone')
    await phone.p.locator('.dialog button[type=submit]').click()
    await phone.refresh()
    await eventually(
      async () =>
        (await db.query("select 1 from public.rustyday_records where payload->>'title'='Updated on phone'"))
          .rows.length,
      'phone edit',
    )
    await desktop.refresh()
    await eventually(
      async () => Object.values(await desktop.read()).some((i) => i.title === 'Updated on phone'),
      'edit propagated',
    )
    await desktop.button('Undo').click()
    await desktop.p
      .getByText(/changed on another device/)
      .first()
      .waitFor()
    const final = Object.values(await desktop.read()).find((i) => i.kind === 'event' && !i.del)
    assert.equal(final.title, 'Updated on phone')
    assert.equal(final.travel, 20)
    console.log('Travel block propagated to phone, concurrent edit survived desktop Undo.')
    await desktop.nav('Settings')
    await desktop.button('Sync').click()
    await desktop.button('Disconnect').click()
    await desktop.connect('bob@example.invalid')
    await desktop.p.getByText(/linked to another account/).waitFor()
    assert.equal(
      (await db.query('select count(*)::integer as n from public.rustyday_records where owner_id=$1', [B]))
        .rows[0].n,
      0,
    )
    assert.deepEqual(errors, [])
    console.log(
      'Local two-context UI + PostgreSQL passed: auth isolation, expiry, dismissal, offline simultaneous completion and exactly one shared credit.',
    )
  } catch (e) {
    console.error(e.message)
    for (const p of browser.contexts().flatMap((c) => c.pages()))
      console.error((await p.locator('body').innerText()).slice(0, 320))
    process.exitCode = 1
  } finally {
    await browser.close()
    await db.close()
  }
}
server.listen(0, '127.0.0.1', () => run().finally(() => server.close()))

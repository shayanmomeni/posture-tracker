// End-to-end smoke test in a phone-sized Chromium with a fake camera.
// Run:  npm run build && npm run preview   (in one terminal)
//       npm run e2e                         (in another)
// Needs Playwright:  npm i -D playwright && npx playwright install chromium
const { chromium } = require('playwright')
const fs = require('fs')
const os = require('os')
const path = require('path')
const FIX = path.join(__dirname, '..', 'tests', 'fixtures') + path.sep
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'posture-e2e-')) + path.sep
const BASE = process.env.BASE || 'http://localhost:4173/'
// Chromium's fake camera plays an .mjpeg file: a few JPEG frames glued together
fs.writeFileSync(OUT + 'cam.mjpeg', Buffer.concat([1, 2, 3].map(() => fs.readFileSync(FIX + 'person-front.jpg'))))
let failed = 0
;(async () => {
  const browser = await chromium.launch({ args: [
    '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-file-for-fake-video-capture=' + OUT + 'cam.mjpeg',
    '--autoplay-policy=no-user-gesture-required', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist' ] })
  const ctx = await browser.newContext({ viewport: { width: 430, height: 932 }, hasTouch: true, isMobile: true, permissions: ['camera', 'clipboard-read', 'clipboard-write'], acceptDownloads: true })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text()) })
  page.on('dialog', (d) => { console.log('DIALOG:', d.message().slice(0, 110)); d.accept() })
  const shot = (n) => page.screenshot({ path: OUT + n + '.png' })
  const tap = (name, exact = false) => page.getByRole('button', { name, exact }).first().click()
  const go = async (h, wait = 700) => { await page.goto(BASE + '#/' + h); await page.waitForTimeout(wait) }
  const ok = (cond, msg) => { if (!cond) failed++; console.log((cond ? 'PASS ' : 'FAIL ') + msg) }

  await go('setup'); await tap('Save setup'); await page.waitForTimeout(300)
  await go('settings')
  await page.locator('label.field:has-text("Self-timer") input').fill('3')
  await page.locator('label.check:has-text("Voice guidance") input').click(); await page.waitForTimeout(300)

  // ---- hands-free camera check (fake camera)
  await go('check'); await tap('Start with the camera')
  await page.waitForSelector('video'); await page.waitForTimeout(1500); await shot('10-camera')
  // live setup guide: the sample person stands too close and faces the camera in a "side" view
  await tap('Only check my setup'); await page.waitForSelector('.card ul.list li', { timeout: 120000 }); await shot('10b-setup-guide')
  const hints = (await page.locator('.card ul.list').innerText()).replace(/\n/g, ' | ')
  console.log('SETUP HINTS:', hints, '//', await page.locator('.card p.small').innerText().catch(() => ''))
  ok(/cut off|Turn more to the side|Too close|Camera is too/.test(hints), 'live setup guide gives a hint')
  await tap('Stop'); await page.waitForTimeout(400)
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await page.waitForSelector('text=Drag a point', { timeout: 240000 }); await page.waitForTimeout(600); await shot('11-review')
  ok(await page.locator('.seg button:has-text("Photo")').count() === 3, 'camera run took 3 photos of the first view')
  {
    const pts = await page.evaluate(() => [...document.querySelectorAll('.editor svg g')].map((g) => { const r = g.querySelector('circle').getBoundingClientRect(); return { label: g.querySelector('text')?.textContent, x: r.x + r.width / 2, y: r.y + r.height / 2 } }))
    const ear = pts.find((p) => p.label === 'Ear')
    const before = await page.locator('table.metrics tbody tr').first().innerText()
    await page.mouse.move(ear.x, ear.y); await page.mouse.down(); await page.mouse.move(ear.x + 30, ear.y + 5, { steps: 5 })
    ok(await page.locator('canvas.loupe').count() === 1, 'zoom loupe shows while dragging'); await shot('12-drag')
    await page.mouse.up()
    ok(before !== await page.locator('table.metrics tbody tr').first().innerText(), 'dragging a point changes the metric')
  }
  await tap('Next: Front'); await page.waitForTimeout(400); await tap('Save check'); await page.waitForSelector('text=A few notes')
  await page.getByRole('button', { name: 'Save', exact: true }).click(); await page.waitForSelector('text=Check saved')
  await go('history'); await page.locator('a.card').first().click(); await page.waitForSelector('text=Delete check'); await tap('Delete check'); await page.waitForTimeout(600)

  // ---- check with photos from files + stickers
  await go('check')
  await page.locator('label.check:has-text("Stickers mode") input').click()
  await page.waitForSelector('text=Where the stickers go'); await shot('20-sticker-guide')
  await tap('Use iPhone camera or Photos instead')
  await page.waitForSelector('text=Pick from Photos'); await shot('21-file-mode')
  const pickers = page.locator('label.btn:has-text("Pick from Photos") input')
  await pickers.nth(0).setInputFiles([FIX + 'person-stickers-1.jpg', FIX + 'person-stickers-2.jpg'])
  await pickers.nth(1).setInputFiles([FIX + 'person-front.jpg'])
  await tap('Measure photos')
  await page.waitForSelector('text=Drag a point', { timeout: 180000 }); await page.waitForTimeout(600)
  const box = async () => page.locator('.editor').boundingBox()
  const tapAt = async (nx, ny) => { const b = await box(); await page.mouse.click(b.x + nx * b.width, b.y + ny * b.height) }
  // ASIS is preselected. Tap a few px off the sticker centre: it should snap.
  await tapAt(603 / 1080, 1012 / 1920); await page.waitForTimeout(400)
  await tapAt(468 / 1080, 978 / 1920); await page.waitForTimeout(400)   // PSIS
  await tapAt(522 / 1080, 561 / 1920); await page.waitForTimeout(400)   // C7
  await shot('22-stickers-placed')
  const row = async (label) => (await page.locator(`table.metrics tr:has-text("${label}")`).innerText()).replace(/\s+/g, ' ')
  const tilt1 = await row('Pelvic tilt'); const cva1 = await row('CVA')
  console.log('STICKERS photo1:', tilt1, '||', cva1)
  ok(/13\.0°/.test(tilt1), 'pelvic tilt on photo 1 is 13.0° (expected atan(30/130))')
  await tap('Photo 2'); await page.waitForTimeout(400)
  const tilt2 = await row('Pelvic tilt')
  console.log('STICKERS photo2 (auto-tracked):', tilt2)
  ok(/13\.0°/.test(tilt2), 'stickers were tracked into photo 2')
  await shot('23-stickers-photo2')
  await tap('Next: Front'); await page.waitForTimeout(500)
  ok((await page.evaluate(() => window.scrollY)) === 0, 'review scrolls to top on next view')
  await tap('Save check'); await page.waitForSelector('text=A few notes')
  await page.getByRole('button', { name: 'Save', exact: true }).click(); await page.waitForSelector('text=Check saved')

  // ---- seed 3 more weekly checks straight into IndexedDB (clones with changed values)
  await page.evaluate(async () => {
    const open = () => new Promise((res, rej) => { const r = indexedDB.open('posture-tracker'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error) })
    const db = await open()
    const all = (store) => new Promise((res) => { const r = db.transaction(store).objectStore(store).getAll(); r.onsuccess = () => res(r.result) })
    const put = (store, v) => new Promise((res, rej) => { const r = db.transaction(store, 'readwrite').objectStore(store).put(v); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error) })
    const [s] = await all('sessions'); const photos = await all('photos')
    const day = 86400000; const t0 = Date.now() - 21 * day
    const fh = s.metrics['right.forwardHead']
    const steps = [0, -1, -4, -4.6].map((v) => v * Math.sign(fh)) // move towards 0° = better
    await put('sessions', { ...s, date: new Date(t0).toISOString() })
    for (let i = 1; i < 4; i++) {
      const m = { ...s.metrics, 'right.forwardHead': fh + steps[i], 'right.plumbEar': s.metrics['right.plumbEar'] + [0, 0.4, -0.3, 0.2][i], 'front.shoulderDiff': s.metrics['front.shoulderDiff'] + [0, 1.5, 0.2, 2.2][i], 'right.pelvicTilt': 13 - i * 0.5 }
      const { id, ...rest } = s
      const sid = await put('sessions', { ...rest, date: new Date(t0 + i * 7 * day).toISOString(), metrics: m, notes: i === 3 ? 'Slept badly, back a bit stiff.' : '' })
      for (const p of photos) { const { id: _pid, ...pr } = p; await put('photos', { ...pr, sessionId: sid }) }
    }
    const tr = (d, testId, values) => put('testResults', { date: new Date(t0 + d * day).toISOString(), testId, values })
    await tr(0, 'kneeWall', { left: 9, right: 7 }); await tr(7, 'kneeWall', { left: 9.5, right: 9 }); await tr(14, 'kneeWall', { left: 9, right: 9 })
    await tr(0, 'pain', { morning: 4, afterTraining: 5 }); await tr(7, 'pain', { morning: 4, afterTraining: 4 }); await tr(14, 'pain', { morning: 3, afterTraining: 3 })
    await tr(0, 'squat', { heelsLift: 'yes', depth: 'above parallel', torsoLean: 52, kneesIn: 'no' })
    await tr(0, 'plank', { front: 60 }); await tr(14, 'plank', { front: 85 })
    db.close()
  })
  await page.reload(); await go('', 900); await shot('24-home-4-sessions')
  const homeTxt = await page.locator('.card:has-text("Baseline → latest")').innerText()
  console.log('HOME:', homeTxt.replace(/\n/g, ' / '))
  ok(/real improvement/.test(homeTxt), 'forward head 4.6° closer to zero for 2 weeks shows as real improvement')
  ok(/inside noise/.test(homeTxt), 'small plumb change shows as inside noise')
  await go('charts', 900); await shot('25-charts')
  await page.evaluate(() => window.scrollTo(0, 99999)); await page.waitForTimeout(300); await shot('26-charts-tests')
  await go('compare', 1200); await shot('27-compare-slider')
  await tap('Side by side'); await page.waitForTimeout(500); await shot('28-compare-side')
  await tap('Ghost blend'); await page.waitForTimeout(500); await shot('29-compare-blend')
  await go('history', 900); await shot('30-history')

  // ---- tests screen
  await go('tests'); await page.locator('h2:has-text("Pain score")').click(); await page.waitForTimeout(300)
  await page.locator('.scale10').nth(0).locator('button').nth(2).click()
  await page.locator('.scale10').nth(1).locator('button').nth(3).click()
  await page.locator('h2:has-text("Knee-to-wall")').click(); await page.waitForTimeout(200)
  const kw = page.locator('.card:has-text("Knee-to-wall") input[type=number]')
  await kw.nth(0).fill('10'); await kw.nth(1).fill('9.5'); await page.waitForTimeout(400)
  await page.locator('h2:has-text("Plank holds")').click(); await page.waitForTimeout(200)
  await page.locator('.card:has-text("Plank holds")').getByRole('button', { name: 'Timer' }).first().click(); await page.waitForTimeout(2200)
  await page.locator('.card:has-text("Plank holds")').getByRole('button', { name: 'Stop' }).first().click(); await page.waitForTimeout(400)
  await shot('31-tests')
  const res = await page.evaluate(() => new Promise((res) => { const r = indexedDB.open('posture-tracker'); r.onsuccess = () => { const q = r.result.transaction('testResults').objectStore('testResults').getAll(); q.onsuccess = () => res(q.result.filter((x) => new Date(x.date).toDateString() === new Date().toDateString())) } }))
  console.log('TODAY TESTS', JSON.stringify(res.map((r) => [r.testId, r.values])))
  ok(res.find((r) => r.testId === 'pain')?.values.morning === 2 && res.find((r) => r.testId === 'kneeWall')?.values.right === 9.5, 'test results saved')
  ok(res.find((r) => r.testId === 'plank')?.values.front >= 2, 'stopwatch saved seconds')

  // ---- exercises
  await go('exercises'); await tap('Add exercise')
  await page.locator('label.field:has-text("Name") input').fill('Dead bug')
  await page.locator('label.field:has-text("Short note") textarea').fill('Lower back stays flat on the floor.')
  await page.getByRole('button', { name: 'Save', exact: true }).click(); await page.waitForTimeout(400)
  await tap('Add exercise'); await page.locator('label.field:has-text("Name") input').fill('Hip flexor stretch'); await tap('After lifting')
  await page.getByRole('button', { name: 'Save', exact: true }).click(); await page.waitForTimeout(400)
  await page.getByLabel('Done: Dead bug').click(); await page.waitForTimeout(400)
  await shot('32-exercises')
  ok(/1\s*day streak/.test(await page.locator('.card').first().innerText()), 'streak is 1 after ticking the daily exercise')

  // ---- report + Claude export
  await go('report', 1200); await shot('33-report')
  await tap('Copy for Claude'); await page.waitForTimeout(500)
  const txt = await page.locator('textarea[aria-label="Export text"]').inputValue()
  const json = JSON.parse(txt.slice(txt.indexOf('{')))
  ok(json.checks.length === 4 && json.tests.length >= 9, `Claude export has ${json.checks.length} checks and ${json.tests.length} test results`)
  const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => '')
  ok(clip === txt, 'export text is on the clipboard')
  fs.writeFileSync(OUT + 'claude-export.txt', txt)
  const [dl1] = await Promise.all([page.waitForEvent('download'), tap('Save report as image')])
  await dl1.saveAs(OUT + 'report.jpg'); ok(fs.statSync(OUT + 'report.jpg').size > 30000, 'report image saved')

  // ---- settings: learn noise, calendar, backup, wipe, restore
  await go('settings')
  await tap('Learn my own noise'); await page.waitForTimeout(500)
  const [ics] = await Promise.all([page.waitForEvent('download'), tap('save / share the .ics file')])
  await ics.saveAs(OUT + 'reminder.ics'); ok(/RRULE:FREQ=WEEKLY;BYDAY=SA/.test(fs.readFileSync(OUT + 'reminder.ics', 'utf8')), 'calendar file has a weekly Saturday rule')
  const [bk] = await Promise.all([page.waitForEvent('download'), tap('Back up everything')])
  await bk.saveAs(OUT + 'backup.zip'); console.log('backup size', fs.statSync(OUT + 'backup.zip').size)
  await page.waitForTimeout(500); await shot('34-settings')
  await page.evaluate(() => window.scrollTo(0, 99999)); await tap('Delete all data'); await page.waitForTimeout(800)
  await go('history'); ok(await page.locator('text=No checks yet').count() === 1, 'all data deleted')
  await go('settings')
  await page.locator('label.btn:has-text("Restore from a backup") input').setInputFiles(OUT + 'backup.zip'); await page.waitForTimeout(2500)
  await go('history', 900); ok(await page.locator('a.card').count() === 4, 'restore brought back 4 checks')
  await page.locator('a.card').first().click(); await page.waitForTimeout(900); await shot('35-session-after-restore')
  ok(await page.locator('.thumbs img').count() === 2, 'photos are back after restore')
  await go('exercises'); ok(await page.locator('text=Dead bug').count() >= 1, 'exercises are back after restore')

  // ---- movement camera (static picture: no squat expected, but the pipeline must run)
  await go('movecam/squat-side', 1500); await shot('36-movecam-idle')
  await tap('Start (5 s countdown)'); await page.waitForSelector('text=Done', { timeout: 120000 }); await page.waitForTimeout(2500)
  await shot('37-movecam-live')
  console.log('LIVE:', await page.locator('p.center').first().innerText())
  await page.getByRole('button', { name: 'Done', exact: true }).click(); await page.waitForTimeout(600); await shot('38-movecam-result')
  console.log('RESULT:', (await page.locator('.card ul').innerText()).replace(/\n/g, ' / '))

  ok(errors.length === 0, 'no JavaScript errors' + (errors.length ? ': ' + JSON.stringify(errors) : ''))
  console.log('Screenshots and files: ' + OUT)
  await browser.close()
  process.exit(failed ? 1 : 0)
})().catch((e) => { console.error('FAILED', e); process.exit(1) })

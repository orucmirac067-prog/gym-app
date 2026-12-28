// Run with: node tests/e2e.mjs [url]. Drives the real app in Chromium at iPhone size.
import test, { before, after, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { readFile, readdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright')

const TYPES = { html: 'text/html', css: 'text/css', js: 'text/javascript', png: 'image/png', webmanifest: 'application/manifest+json' }
const root = new URL('..', import.meta.url)
let server, browser, context, page, url, errors

before(async () => {
  server = http.createServer(async (req, res) => {
    const path = new URL(req.url, 'http://x').pathname.replace(/^\/gym-app\//, '') || 'index.html'
    try {
      const body = await readFile(new URL(path, root))
      res.writeHead(200, { 'content-type': TYPES[path.split('.').pop()] ?? 'text/plain' }).end(body)
    } catch { res.writeHead(404).end() }
  }).listen(0)
  await new Promise(r => server.once('listening', r))
  url = process.argv[2] ?? `http://localhost:${server.address().port}/gym-app/`
  browser = await chromium.launch()
})
after(async () => { await browser.close(); server.closeAllConnections(); server.close() })
beforeEach(async () => {
  context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'nl-BE' })
  page = await context.newPage()
  page.setDefaultTimeout(4000)
  errors = []
  page.on('pageerror', e => errors.push(String(e)))
  await page.goto(url)
})
afterEach(async () => { await context.close(); assert.deepEqual(errors, []) })

const button = (name, exact = true) => page.getByRole('button', { name, exact })
const field = name => page.getByLabel(name, { exact: true })
const sees = text => page.getByText(text).first().waitFor()
const hidden = async text => assert.equal(await page.getByText(text).count(), 0, `"${text}" should not be visible`)
const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('gym-app')))
async function confirm(name) {
  await page.getByRole('dialog').getByRole('button', { name, exact: true }).click()
  // The dialog's close event arrives one task later.
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))
}
const daysAgo = n => new Date(Date.now() - n * 864e5).toISOString()

async function seed({ weights = [], start = { kg: 60, reps: 8 }, extra = {} } = {}) {
  await page.evaluate(s => localStorage.setItem('gym-app', s), JSON.stringify({
    version: 1,
    exercises: [{ id: 'e1', name: 'Bankdrukken', start }, { id: 'e2', name: 'Roeien', start: null }],
    days: [{ id: 'd1', name: 'Push', items: [{ exerciseId: 'e1', sets: 3 }] }],
    workouts: weights.map((kg, i) => ({ id: 'w' + i, dayName: 'Push', startedAt: daysAgo(weights.length - i), finishedAt: daysAgo(weights.length - i), entries: [{ exerciseId: 'e1', sets: [{ kg, reps: 8 }] }] })),
    active: null, lastBackupAt: null, restSeconds: 180, timerEndsAt: null, ...extra,
  }))
  await page.reload()
}
async function addExercise(name, sets, kg = '', reps = '') {
  await field('Oefening').fill(name)
  await field('Sets').fill(sets)
  await field('Startgewicht in kilo').fill(kg)
  await field('Herhalingen bij startgewicht').fill(reps)
  await button('Oefening toevoegen').click()
  await button(`${name} aanpassen`).waitFor()
}
async function addDay(name) {
  await field('Nieuwe trainingsdag').fill(name)
  await button('Dag toevoegen').click()
}
const exerciseNames = () => page.locator('.item .name').allTextContents()

test('schedule: build, reorder, share, rename and remove', async () => {
  await addDay('Push')
  await addExercise('Bankdrukken', '3', '60', '8')
  await addExercise('Schouderdrukken', '3')
  await button('Schouderdrukken omhoog').click()
  assert.deepEqual(await exerciseNames(), ['Schouderdrukken', 'Bankdrukken'])
  await button('Terug').click()
  await addDay('Benen')
  await addExercise('bankdrukken'.replace('b', 'B'), '4')
  await button('Bankdrukken aanpassen').click()
  await field('Naam').fill('<b>x</b>')
  await button('Opslaan').click()
  assert.deepEqual(await exerciseNames(), ['<b>x</b>'])
  await page.reload()
  await button('Push bewerken').click()
  assert.deepEqual(await exerciseNames(), ['Schouderdrukken', '<b>x</b>'])
  const s = await stored()
  assert.equal(s.exercises.length, 2)
  assert.deepEqual(s.exercises[0].start, { kg: 60, reps: 8 })
  await button('Dag verwijderen').click()
  await confirm('Annuleren')
  assert.equal((await stored()).days.length, 2)
  await button('Dag verwijderen').click()
  await confirm('Verwijderen')
  assert.deepEqual((await stored()).days.map(d => d.name), ['Benen'])
})

test('schedule: a half-filled start weight or taken name is refused', async () => {
  await seed()
  await button('Push bewerken').click()
  await field('Oefening').fill('Dips')
  await field('Startgewicht in kilo').fill('20')
  await button('Oefening toevoegen').click()
  await sees('Vul bij het startgewicht')
  await button('Bankdrukken aanpassen').click()
  await field('Naam').fill('roeien')
  await button('Opslaan').click()
  await sees('Deze oefening bestaat al')
})

test('training: prefill, record, refusal, restart, finish', async () => {
  await seed()
  await button('Push starten').click()
  assert.equal(await field("Kilo's set 1 Bankdrukken").inputValue(), '60')
  await sees('60 x 8')
  await field("Kilo's set 1 Bankdrukken").fill('62,5')
  await button('Set 1 Bankdrukken afvinken').click()
  await sees('Nieuw record: 62,5 kg x 8')
  await field("Kilo's set 2 Bankdrukken").fill('')
  await button('Set 2 Bankdrukken afvinken').click()
  assert.equal(await field("Kilo's set 2 Bankdrukken").evaluate(e => e === document.activeElement), true)
  assert.equal(await button('Set 2 Bankdrukken afvinken').getAttribute('aria-pressed'), 'false')
  await field("Kilo's set 2 Bankdrukken").fill('61,')
  await page.reload()
  assert.equal(await field("Kilo's set 2 Bankdrukken").inputValue(), '61,')
  assert.equal(await button('Set 1 Bankdrukken afvinken').getAttribute('aria-pressed'), 'true')
  await button('Set toevoegen bij Bankdrukken').click()
  await field('Extra oefening').fill('Roeien')
  await button('Extra oefening toevoegen').click()
  await field("Kilo's set 1 Roeien").waitFor()
  assert.deepEqual((await stored()).days[0].items, [{ exerciseId: 'e1', sets: 3 }])
  await button('Klaar').click()
  await sees('niet afgevinkt')
  await confirm('Afronden')
  const s = await stored()
  assert.deepEqual(s.workouts[0].entries, [{ exerciseId: 'e1', sets: [{ kg: 62.5, reps: 8 }] }])
  await button('Push starten').click()
  await sees('62,5 x 8')
})

test('training: changing a ticked set unticks it', async () => {
  await seed()
  await button('Push starten').click()
  await button('Set 1 Bankdrukken afvinken').click()
  await field("Kilo's set 1 Bankdrukken").fill('')
  assert.equal(await button('Set 1 Bankdrukken afvinken').getAttribute('aria-pressed'), 'false')
  assert.equal((await stored()).active.entries[0].sets[0].done, false)
})

test('training: nothing ticked offers discarding, discarding needs confirmation', async () => {
  await seed()
  await button('Push starten').click()
  await button('Klaar').click()
  await confirm('Annuleren')
  assert.ok((await stored()).active)
  await button('Training weggooien').click()
  await confirm('Weggooien')
  const s = await stored()
  assert.deepEqual([s.active, s.workouts], [null, []])
})

test('training: schedule changes leave the running workout alone', async () => {
  await seed()
  await button('Push starten').click()
  await button('Schema').click()
  await button('Push bewerken').click()
  await button('Bankdrukken verwijderen').click()
  await confirm('Verwijderen')
  await button('Trainen').click()
  await field("Kilo's set 1 Bankdrukken").waitFor()
})

test('a failed save is shown', async () => {
  await seed()
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('vol') } })
  await button('Push starten').click()
  await sees('Opslaan is mislukt')
})

test('unreadable data is reported', async () => {
  await page.evaluate(() => localStorage.setItem('gym-app', '{kapot'))
  await page.reload()
  await sees('Je gegevens konden niet gelezen worden')
  assert.equal(await page.evaluate(() => localStorage.getItem('gym-app-kapot')), '{kapot')
})

test('progress: chart, record and corrections in history', async () => {
  await seed({ weights: [60, 62.5, 100], start: null })
  await button('Progressie').click()
  await sees('Roeien')
  await button('Bankdrukken', false).click()
  assert.equal(await page.locator('svg circle.point').count(), 3)
  await sees('100 kg x 8')
  await button('Terug').click()
  await button('Geschiedenis').click()
  await page.locator('.workout').first().click()
  await field("Kilo's set 1 Bankdrukken").fill('60')
  await field("Kilo's set 1 Bankdrukken").blur()
  assert.equal((await stored()).workouts[2].entries[0].sets[0].kg, 60)
  await field("Kilo's set 1 Bankdrukken").fill('x')
  await field("Kilo's set 1 Bankdrukken").blur()
  assert.equal((await stored()).workouts[2].entries[0].sets[0].kg, 60)
  await button('Training verwijderen').click()
  await confirm('Verwijderen')
  await button('Terug').click()
  await button('Bankdrukken', false).click()
  assert.equal(await page.locator('svg circle.point').count(), 2)
  await sees('62,5 kg x 8')
  await button('Terug').click()
  await button('Roeien', false).click()
  await sees('Nog geen trainingen')
})

test('timer: any duration, survives reload, independent of sets', async () => {
  await seed()
  await button('Push starten').click()
  await button('Timer').click()
  assert.equal(await field('Minuten').inputValue(), '3')
  await field('Minuten').fill('0'); await field('Seconden').fill('0')
  await button('Start timer').click()
  await sees('Kies een tijd')
  await field('Minuten').fill('1'); await field('Seconden').fill('30')
  await button('Start timer').click()
  await sees(/^1:(30|29)$/)
  const { timerEndsAt } = await stored()
  await button('Set 1 Bankdrukken afvinken').click()
  assert.equal((await stored()).timerEndsAt, timerEndsAt)
  await page.reload()
  await sees(/^1:2\d$/)
  assert.equal((await stored()).timerEndsAt, timerEndsAt)
  await button('Stop timer').click()
  await button('Timer').click()
  assert.deepEqual([await field('Minuten').inputValue(), await field('Seconden').inputValue()], ['1', '30'])
  await field('Minuten').fill('0'); await field('Seconden').fill('1')
  await button('Start timer').click()
  await sees('Rust voorbij')
  await button('Opnieuw').click()
  await button('Stop timer').waitFor()
  await sees('Rust voorbij')
  await button('Sluiten').click()
  await button('Timer').waitFor()
})

test('backup: export, restore, refuse a broken file', async () => {
  await seed({ weights: [60, 62.5] })
  await button('Instellingen').click()
  const download = page.waitForEvent('download')
  await button('Reservekopie bewaren').click()
  const file = await (await download).path()
  assert.match((await download).suggestedFilename(), /^gym-app-\d{4}-\d\d-\d\d\.json$/)
  const saved = await stored()
  assert.ok(saved.lastBackupAt)
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await button('Instellingen').click()
  await field('Reservekopie inladen').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{kapot') })
  await sees('geen geldige reservekopie')
  assert.equal(await page.evaluate(() => localStorage.getItem('gym-app')), null)
  await field('Reservekopie inladen').setInputFiles(file)
  await confirm('Vervangen')
  await sees('ingeladen')
  assert.deepEqual(await stored(), saved)
})

test('backup: cancelling the share sheet is not a backup', async () => {
  await seed({ weights: [60] })
  await page.evaluate(() => {
    navigator.canShare = () => true
    navigator.share = async () => { throw new DOMException('weg', 'AbortError') }
  })
  await button('Instellingen').click()
  await button('Reservekopie bewaren').click()
  await sees('niet bewaard')
  assert.equal((await stored()).lastBackupAt, null)
})

test('backup: reminder after 14 days', async () => {
  await seed({ weights: [60] })
  await hidden('Tijd voor een reservekopie')
  const old = daysAgo(20)
  await seed({ extra: { workouts: [{ id: 'w', dayName: 'Push', startedAt: old, finishedAt: old, entries: [{ exerciseId: 'e1', sets: [{ kg: 60, reps: 8 }] }] }] } })
  await sees('Tijd voor een reservekopie')
})

test('browser tab explains the home screen', () => sees('Zet op beginscherm'))

test('offline: the app opens without network, with every file cached', { timeout: 15000 }, async () => {
  await page.evaluate(() => navigator.serviceWorker.ready)
  await context.setOffline(true)
  await page.reload()
  await button('Instellingen').waitFor()
  await context.setOffline(false)
  const cached = await page.evaluate(async () => {
    const [name] = await caches.keys()
    return (await (await caches.open(name)).keys()).map(r => r.url)
  })
  const scripts = await readdir(new URL('js/', root))
  for (const file of ['', 'style.css', 'manifest.webmanifest', 'icon-180.png', ...scripts.map(f => 'js/' + f)]) assert.ok(cached.includes(new URL(file, url).href), file)
})

// Found in the review of version 1.
test('history: a forgotten set and exercise can be added', async () => {
  await seed({ weights: [60] })
  await button('Progressie').click(); await button('Geschiedenis').click()
  await page.locator('.workout').click()
  await button('Set toevoegen bij Bankdrukken').click()
  await field("Kilo's set 2 Bankdrukken").fill('65')
  assert.equal((await stored()).workouts[0].entries[0].sets[1].kg, 65) // saved without leaving the field
  await field('Vergeten oefening').fill('Roeien')
  await button('Vergeten oefening toevoegen').click()
  await sees('Vul kilo')
  await field('Kilo').fill('40'); await field('Herhalingen').fill('10')
  await button('Vergeten oefening toevoegen').click()
  await field("Kilo's set 1 Roeien").waitFor()
  assert.deepEqual((await stored()).workouts[0].entries[1], { exerciseId: 'e2', sets: [{ kg: 40, reps: 10 }] })
})
test('training: a corrected typo removes the record message', async () => {
  await seed()
  await button('Push starten').click()
  await field("Kilo's set 1 Bankdrukken").fill('620')
  await button('Set 1 Bankdrukken afvinken').click()
  await sees('Nieuw record')
  await field("Kilo's set 1 Bankdrukken").fill('60')
  await hidden('Nieuw record')
})
test('training: the timer sits above the page, clear of the keyboard, and your place is kept', async () => {
  await seed({ extra: { days: [{ id: 'd1', name: 'Push', items: Array(6).fill({ exerciseId: 'e1', sets: 3 }) }] } })
  await button('Push starten').click()
  const timer = await page.locator('#timer').boundingBox(), main = await page.locator('main').boundingBox()
  assert.ok(timer.y + timer.height <= main.y + 1)
  await button('Set 2 Bankdrukken afvinken').nth(3).click()
  const inView = () => button('Set 3 Bankdrukken afvinken').nth(3).evaluate(e => { const r = e.getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight })
  await button('Progressie').click(); await button('Trainen').click()
  assert.equal(await inView(), true)
  await page.reload()
  assert.equal(await inView(), true)
})
test('schedule: renaming a day or changing sets keeps the form and the next tap', async () => {
  await seed()
  await button('Push bewerken').click()
  await field('Oefening').fill('Dips')
  await button('Bankdrukken meer sets').click()
  assert.equal(await field('Oefening').inputValue(), 'Dips')
  await field('Naam van de dag').fill('Duwen')
  await button('Oefening toevoegen').click()
  await button('Dips aanpassen').waitFor()
  assert.equal((await stored()).days[0].name, 'Duwen')
  assert.equal(await field('Oefening').inputValue(), '')
})
test('an exercise outside the schedule can be renamed from its chart', async () => {
  await seed()
  await button('Progressie').click(); await button('Roeien', false).click()
  await button('Aanpassen').click()
  await field('Naam').fill('Kabelroeien'); await button('Opslaan').click()
  await page.getByRole('heading', { name: 'Kabelroeien' }).waitFor()
})
test('adding a known exercise keeps its start weight', async () => {
  await seed()
  await button('Push bewerken').click()
  await field('Oefening').fill('bankdrukken')
  await field('Startgewicht in kilo').fill('40'); await field('Herhalingen bij startgewicht').fill('8')
  await button('Oefening toevoegen').click()
  assert.deepEqual((await stored()).exercises[0].start, { kg: 60, reps: 8 })
})
test('unreadable data stays reported and can be saved as a file until dismissed', async () => {
  await page.evaluate(() => localStorage.setItem('gym-app', '{kapot'))
  await page.reload()
  await addDay('Push')
  await page.reload()
  await sees('Je gegevens konden niet gelezen worden')
  const download = page.waitForEvent('download')
  await button('Onleesbare gegevens bewaren').click()
  assert.equal(await readFile(await (await download).path(), 'utf8'), '{kapot')
  await button('Melding verwijderen').click()
  await confirm('Verwijderen')
  await hidden('Je gegevens konden niet gelezen worden')
  await page.reload()
  await hidden('Je gegevens konden niet gelezen worden')
  assert.equal((await stored()).days.length, 1)
})

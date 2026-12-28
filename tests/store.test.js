import test from 'node:test'
import assert from 'node:assert/strict'
import { newState, startWorkout } from '../js/logic.js'
import { load, save, dismissBroken, backupText, parseBackup } from '../js/store.js'

const memory = (data = {}) => ({ data, getItem: k => data[k] ?? null, setItem(k, v) { data[k] = v }, removeItem(k) { delete data[k] } })
function full() {
  const s = newState()
  s.exercises = [{ id: 'e1', name: 'Bankdrukken', start: { kg: 60, reps: 8 } }, { id: 'e2', name: 'Pull-up', start: null }]
  s.days = [{ id: 'd1', name: 'Push', items: [{ exerciseId: 'e1', sets: 3 }] }]
  s.workouts = [{ id: 'w1', dayName: 'Push', startedAt: '2026-01-01T18:00:00.000Z', finishedAt: '2026-01-01T19:00:00.000Z', entries: [{ exerciseId: 'e1', sets: [{ kg: 62.5, reps: 8 }] }] }]
  startWorkout(s, 'd1', '2026-01-03T18:00:00.000Z')
  return s
}

test('an empty phone starts with a new state', () => {
  assert.deepEqual(load(memory()), { state: newState(), broken: null, locked: false })
})
test('what is saved is loaded again', () => {
  const m = memory()
  assert.equal(save(m, full()), true)
  assert.deepEqual(load(m).state.workouts, full().workouts)
})
test('unreadable data is reported and kept', () => {
  const m = memory({ 'gym-app': '{kapot' })
  assert.deepEqual(load(m), { state: newState(), broken: '{kapot', locked: false })
  assert.equal(m.data['gym-app-kapot'], '{kapot')
  save(m, newState())
  assert.equal(load(m).broken, '{kapot')
  dismissBroken(m)
  assert.equal(load(m).broken, null)
})
test('saving is locked when unreadable data could not be copied', () => {
  const m = memory({ 'gym-app': '{kapot' })
  m.setItem = () => { throw new Error('vol') }
  assert.deepEqual(load(m), { state: newState(), broken: '{kapot', locked: true })
})
test('a failing save reports false', () => {
  assert.equal(save({ setItem() { throw new Error('vol') } }, newState()), false)
})
test('a backup restores the same state', () => {
  const s = full()
  assert.deepEqual(parseBackup(backupText(s)), s)
})
test('warm-ups, notes and body weight survive a backup', () => {
  const s = full()
  s.exercises[0].note = 'Hoogte 3'
  Object.assign(s.days[0], { note: 'Rustig' }).items[0].warmups = 0
  Object.assign(s.workouts[0], { bodyWeight: 80.5, note: 'Moe' }).entries[0].sets[0] = { kg: 40, reps: 1, warmup: true, note: 'Licht' }
  Object.assign(s.active, { bodyWeight: '80,', note: '' }).entries[0].sets[0].warmup = true
  assert.deepEqual(parseBackup(backupText(s)), s)
})
test('a broken or foreign backup is refused', () => {
  const broken = change => { const s = full(); change(s); return JSON.stringify(s) }
  const cases = ['{kapot', '{}', 'null', '[]',
    broken(s => { s.version = 2 }),
    broken(s => { s.workouts[0].entries[0].sets[0].kg = 'x' }),
    broken(s => { s.workouts[0].entries[0].exerciseId = 'weg' }),
    broken(s => { s.workouts[0].startedAt = 'gisteren' }),
    broken(s => { s.days[0].items[0].sets = 0 }),
    broken(s => { s.exercises[0].name = 5 }),
    broken(s => { s.active.entries[0].sets[0].kg = 60 }),
    broken(s => { s.restSeconds = 'lang' }),
    broken(s => { s.days[0].items[0].warmups = -1 }),
    broken(s => { s.exercises[0].note = 5 }),
    broken(s => { s.workouts[0].bodyWeight = '80' }),
    broken(s => { s.workouts[0].entries[0].sets[0].warmup = 'ja' }),
    broken(s => { s.active.entries[0].sets[0].note = {} })]
  for (const text of cases) assert.throws(() => parseBackup(text), /reservekopie/, text.slice(0, 60))
})

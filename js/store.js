import { newState } from './logic.js'

const KEY = 'gym-app'

const text = v => typeof v === 'string'
const date = v => text(v) && !Number.isNaN(Date.parse(v))
const count = v => Number.isInteger(v) && v > 0
const number = v => Number.isFinite(v) && v >= 0
const list = (v, check) => Array.isArray(v) && v.every(x => x && check(x))
const orNull = (v, check) => v === null || check(v)

function isValid(s) {
  if (!s || s.version !== 1 || !list(s.exercises, e => text(e.id) && text(e.name) && orNull(e.start, lifted))) return false
  const known = new Set(s.exercises.map(e => e.id))
  const entries = (v, check) => list(v, e => known.has(e.exerciseId) && list(e.sets, check))
  return list(s.days, d => text(d.id) && text(d.name) && list(d.items, i => known.has(i.exerciseId) && count(i.sets)))
    && list(s.workouts, w => text(w.id) && text(w.dayName) && date(w.startedAt) && date(w.finishedAt) && entries(w.entries, lifted))
    && orNull(s.active, a => a && text(a.id) && text(a.dayName) && date(a.startedAt)
      && entries(a.entries, x => text(x.kg) && text(x.reps) && typeof x.done === 'boolean'))
    && orNull(s.lastBackupAt, date) && orNull(s.timerEndsAt, date) && count(s.restSeconds)
}
const lifted = s => !!s && number(s.kg) && count(s.reps)

function parse(raw) {
  try {
    const state = JSON.parse(raw)
    return isValid(state) ? state : null
  } catch {
    return null
  }
}

export function load(storage) {
  const raw = storage.getItem(KEY)
  if (raw === null) return { state: newState(), error: null }
  const state = parse(raw)
  if (state) return { state, error: null }
  try { storage.setItem(KEY + '-kapot', raw) } catch { /* the original stays under KEY until the next save */ }
  return { state: newState(), error: 'Je gegevens konden niet gelezen worden. Laad je laatste reservekopie in bij Instellingen.' }
}

export function save(storage, state) {
  try {
    storage.setItem(KEY, JSON.stringify(state))
    return true
  } catch {
    return false
  }
}

export const backupText = state => JSON.stringify(state)

export function parseBackup(raw) {
  const state = parse(raw)
  if (!state) throw new Error('Dit is geen geldige reservekopie. Er is niets veranderd.')
  return state
}

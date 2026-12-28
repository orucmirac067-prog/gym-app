export function newState() {
  return { version: 1, exercises: [], days: [], workouts: [], active: null, lastBackupAt: null, restSeconds: 180, timerEndsAt: null }
}

export function parseKg(text) {
  const t = String(text).trim()
  if (!/^\d{1,4}([.,]\d{1,2})?$/.test(t)) return null
  const n = Number(t.replace(',', '.'))
  return n <= 1000 ? n : null
}
export function parseReps(text) {
  const t = String(text).trim()
  return /^\d{1,3}$/.test(t) && Number(t) > 0 ? Number(t) : null
}
export const formatKg = n => String(n).replace('.', ',')

const byDate = workouts => workouts.toSorted((a, b) => a.startedAt.localeCompare(b.startedAt))
const setsOf = (workout, exerciseId) => workout.entries.filter(e => e.exerciseId === exerciseId).flatMap(e => e.sets)
// Warm-up sets never count for records, the chart or "last time".
const workingSets = (workout, exerciseId) => setsOf(workout, exerciseId).filter(s => !s.warmup)

export function lastSets(state, exerciseId) {
  const workout = byDate(state.workouts).findLast(w => workingSets(w, exerciseId).length)
  if (workout) return { date: workout.startedAt, sets: setsOf(workout, exerciseId) }
  const start = state.exercises.find(e => e.id === exerciseId)?.start
  return start ? { date: null, sets: [{ kg: start.kg, reps: start.reps }] } : null
}

export function prefilledSets(state, exerciseId, count, warmups = 0) {
  const last = lastSets(state, exerciseId)?.sets ?? []
  const fill = (n, warmup) => {
    const before = last.filter(s => !!s.warmup === warmup)
    return Array.from({ length: n }, (_, i) => {
      const set = before[i] ?? before.at(-1)
      return { kg: set ? formatKg(set.kg) : '', reps: set ? String(set.reps) : '', done: false, ...(warmup && { warmup }) }
    })
  }
  return [...fill(warmups, true), ...fill(count, false)]
}

export function startWorkout(state, dayId, now) {
  const day = state.days.find(d => d.id === dayId)
  state.active = {
    id: crypto.randomUUID(), dayName: day.name, startedAt: now,
    entries: day.items.map(i => ({ exerciseId: i.exerciseId, sets: prefilledSets(state, i.exerciseId, i.sets, i.warmups) })),
  }
}

const toNumbers = set => ({ kg: parseKg(set.kg), reps: parseReps(set.reps) })
const beats = (a, b) => a.kg > b.kg || (a.kg === b.kg && a.reps > b.reps)

// Best set of all finished workouts and the start weight.
export function record(state, exerciseId) {
  const start = state.exercises.find(e => e.id === exerciseId)?.start
  const sets = state.workouts.flatMap(w => workingSets(w, exerciseId))
  if (start) sets.push(start)
  return sets.reduce((best, s) => (!best || beats(s, best) ? s : best), null)
}

export function isNewRecord(state, exerciseId, set) {
  const best = record(state, exerciseId)
  if (!best || set.warmup) return false
  const others = workingSets(state.active, exerciseId).filter(s => s.done && s !== set).map(toNumbers)
  return [best, ...others].every(other => beats(toNumbers(set), other))
}

export function chartPoints(state, exerciseId) {
  const workouts = byDate(state.workouts).filter(w => workingSets(w, exerciseId).length)
  const unit = workouts.some(w => workingSets(w, exerciseId).some(s => s.kg > 0)) ? 'kg' : 'reps'
  return { unit, points: workouts.map(w => ({ date: w.startedAt, value: Math.max(...workingSets(w, exerciseId).map(s => s[unit])) })) }
}

// Every finished workout with this exercise, newest first.
export const exerciseLog = (state, exerciseId) => byDate(state.workouts).toReversed()
  .map(w => ({ date: w.startedAt, sets: setsOf(w, exerciseId) })).filter(w => w.sets.length)

export const minutes = workout => Math.max(0, Math.round((Date.parse(workout.finishedAt) - Date.parse(workout.startedAt)) / 60000))

const noteOf = ({ note }) => (note?.trim() ? { note: note.trim() } : {})

export function finishWorkout(state, now) {
  const entries = state.active.entries
    .map(e => ({ exerciseId: e.exerciseId, sets: e.sets.filter(s => s.done).map(s => ({ ...toNumbers(s), ...(s.warmup && { warmup: true }), ...noteOf(s) })) }))
    .filter(e => e.sets.length)
  if (!entries.length) return false
  const { id, dayName, startedAt } = state.active
  const bodyWeight = parseKg(state.active.bodyWeight ?? '')
  state.workouts.push({ id, dayName, startedAt, finishedAt: now, entries, ...(bodyWeight && { bodyWeight }), ...noteOf(state.active) })
  state.active = null
  return true
}

const BACKUP_DAYS = 14
export function backupDue(state, now) {
  const unsaved = state.workouts.filter(w => !state.lastBackupAt || w.finishedAt > state.lastBackupAt)
  if (!unsaved.length) return false
  const since = state.lastBackupAt ?? unsaved.map(w => w.finishedAt).sort()[0]
  return Date.parse(now) - Date.parse(since) > BACKUP_DAYS * 864e5
}

export function parseDuration(minutes, seconds) {
  const parts = [minutes, seconds].map(v => String(v).trim() || '0')
  if (!parts.every(p => /^\d{1,2}$/.test(p))) return null
  return Number(parts[0]) * 60 + Number(parts[1]) || null
}
export const remainingSeconds = (timerEndsAt, now) => Math.max(0, Math.ceil((Date.parse(timerEndsAt) - Date.parse(now)) / 1000))

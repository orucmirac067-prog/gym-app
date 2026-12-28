import test from 'node:test'
import assert from 'node:assert/strict'
import { newState, parseKg, parseReps, formatKg, startWorkout, lastSets, isNewRecord, chartPoints, finishWorkout, backupDue, parseDuration, remainingSeconds, minutes, exerciseLog } from '../js/logic.js'

const eq = assert.deepEqual
const day = n => new Date(Date.UTC(2026, 0, n, 18)).toISOString()
const sets = (...pairs) => pairs.map(([kg, reps]) => ({ kg, reps }))
const workout = (n, exerciseId, s) => ({ id: 'w' + n, dayName: 'Push', startedAt: day(n), finishedAt: day(n), entries: [{ exerciseId, sets: s }] })

function stateWith(workouts, start = null) {
  const s = newState()
  s.exercises = [{ id: 'e1', name: 'Bankdrukken', start }]
  s.days = [{ id: 'd1', name: 'Push', items: [{ exerciseId: 'e1', sets: 3 }] }]
  s.workouts = workouts
  return s
}
const tick = (s, i, kg, reps) => Object.assign(s.active.entries[0].sets[i], { kg, reps, done: true })

test('parseKg accepts comma and dot, refuses anything odd', () => {
  eq(['62,5', '62.5', '0', ' 60 ', '1000'].map(parseKg), [62.5, 62.5, 0, 60, 1000])
  eq(['', '-5', '1e3', '1001', '62,555', '6 0', 'x', ','].map(parseKg), Array(8).fill(null))
})
test('parseReps accepts whole numbers from 1 to 999', () => {
  eq(['8', '999', '8,5', '0', '', '1000'].map(parseReps), [8, 999, null, null, null, null])
})
test('formatKg uses a comma', () => eq([62.5, 60, 0].map(formatKg), ['62,5', '60', '0']))

test('lastSets returns the newest workout by date, not by array position', () => {
  const s = stateWith([workout(5, 'e1', sets([65, 5])), workout(2, 'e1', sets([60, 8]))])
  eq(lastSets(s, 'e1'), { date: day(5), sets: sets([65, 5]) })
})
test('lastSets joins an exercise that occurs twice in one workout', () => {
  const w = workout(1, 'e1', sets([60, 8]))
  w.entries.push({ exerciseId: 'e1', sets: sets([50, 12]) })
  eq(lastSets(stateWith([w]), 'e1').sets, sets([60, 8], [50, 12]))
})
test('lastSets falls back to the start weight, then to null', () => {
  eq(lastSets(stateWith([], { kg: 60, reps: 8 }), 'e1'), { date: null, sets: sets([60, 8]) })
  eq(lastSets(stateWith([]), 'e1'), null)
})

test('startWorkout prefills from last time and repeats the last set for extra sets', () => {
  const s = stateWith([workout(1, 'e1', sets([62.5, 8], [60, 7]))])
  startWorkout(s, 'd1', day(3))
  eq(s.active.dayName, 'Push')
  eq(s.active.entries, [{ exerciseId: 'e1', sets: [
    { kg: '62,5', reps: '8', done: false }, { kg: '60', reps: '7', done: false }, { kg: '60', reps: '7', done: false }] }])
})
test('startWorkout leaves fields empty without history', () => {
  const s = stateWith([])
  startWorkout(s, 'd1', day(3))
  eq(s.active.entries[0].sets[0], { kg: '', reps: '', done: false })
})

test('a record is more weight, or more reps at the top weight', () => {
  for (const [kg, reps, expected] of [['62,5', '1', true], ['60', '9', true], ['60', '8', false], ['57,5', '12', false]]) {
    const s = stateWith([workout(1, 'e1', sets([60, 8]))])
    startWorkout(s, 'd1', day(3))
    tick(s, 0, kg, reps)
    eq([kg, reps, isNewRecord(s, 'e1', s.active.entries[0].sets[0])], [kg, reps, expected])
  }
})
test('the first workout gives no record without a start weight, and does with one', () => {
  for (const [start, expected] of [[null, false], [{ kg: 60, reps: 8 }, true]]) {
    const s = stateWith([], start)
    startWorkout(s, 'd1', day(3))
    tick(s, 0, '40', '5'); tick(s, 1, '62,5', '5')
    eq(isNewRecord(s, 'e1', s.active.entries[0].sets[1]), expected)
  }
})
test('equalling a set from the same workout is no record', () => {
  const s = stateWith([workout(1, 'e1', sets([60, 8]))])
  startWorkout(s, 'd1', day(3))
  tick(s, 0, '62,5', '8'); tick(s, 1, '62,5', '8')
  eq(isNewRecord(s, 'e1', s.active.entries[0].sets[1]), false)
})

test('chartPoints gives the heaviest set per workout, oldest first, without the start weight', () => {
  const s = stateWith([workout(5, 'e1', sets([60, 8], [65, 3])), workout(2, 'e1', sets([60, 8]))], { kg: 100, reps: 1 })
  eq(chartPoints(s, 'e1'), { unit: 'kg', points: [{ date: day(2), value: 60 }, { date: day(5), value: 65 }] })
})
test('chartPoints shows reps while every weight is 0, kilos after that', () => {
  const s = stateWith([workout(1, 'e1', sets([0, 8], [0, 10]))])
  eq(chartPoints(s, 'e1'), { unit: 'reps', points: [{ date: day(1), value: 10 }] })
  s.workouts.push(workout(2, 'e1', sets([5, 6])))
  eq(chartPoints(s, 'e1'), { unit: 'kg', points: [{ date: day(1), value: 0 }, { date: day(2), value: 5 }] })
})

test('finishWorkout stores ticked sets as numbers and clears the active workout', () => {
  const s = stateWith([])
  startWorkout(s, 'd1', day(3))
  tick(s, 0, '62,5', '8'); tick(s, 2, '60', '7')
  s.active.entries.push({ exerciseId: 'e1', sets: [{ kg: '1', reps: '1', done: false }] })
  eq(finishWorkout(s, day(4)), true)
  eq(s.active, null)
  eq(s.workouts[0].entries, [{ exerciseId: 'e1', sets: sets([62.5, 8], [60, 7]) }])
  eq(s.workouts[0].finishedAt, day(4))
})
test('finishWorkout refuses when nothing is ticked', () => {
  const s = stateWith([])
  startWorkout(s, 'd1', day(3))
  eq(finishWorkout(s, day(4)), false)
  eq([s.workouts.length, s.active.dayName], [0, 'Push'])
})

test('backupDue after 14 days with workouts that are not in a backup', () => {
  eq(backupDue(stateWith([]), day(30)), false)
  const s = stateWith([workout(1, 'e1', sets([60, 8]))])
  eq([backupDue(s, day(14)), backupDue(s, day(16))], [false, true])
  s.lastBackupAt = day(2)
  eq(backupDue(s, day(20)), false)
  s.workouts.push(workout(3, 'e1', sets([60, 8])))
  eq([backupDue(s, day(15)), backupDue(s, day(17))], [false, true])
})

test('parseDuration accepts any time from 1 second to 99:59', () => {
  eq([['1', '30'], ['3', ''], ['', '45'], ['0', '90']].map(a => parseDuration(...a)), [90, 180, 45, 90])
  eq([['0', '0'], ['', ''], ['x', '1'], ['-1', '0'], ['100', '0'], ['1,5', '0']].map(a => parseDuration(...a)), Array(6).fill(null))
})
test('remainingSeconds rounds up and stops at 0', () => {
  eq([day(1), '2026-01-01T17:58:30.500Z', day(2)].map(now => remainingSeconds(day(1), now)), [0, 90, 0])
})

test('warm-up sets are prefilled from warm-ups and never count as record, chart point or last time', () => {
  const s = stateWith([workout(1, 'e1', [{ kg: 70, reps: 1, warmup: true }, { kg: 90, reps: 7, note: 'Plus 1' }]), workout(2, 'e1', [{ kg: 200, reps: 1, warmup: true }])])
  s.days[0].items[0] = { exerciseId: 'e1', sets: 1, warmups: 1 }
  startWorkout(s, 'd1', day(3))
  const [warmup, working] = s.active.entries[0].sets
  eq([warmup, working], [{ kg: '70', reps: '1', done: false, warmup: true }, { kg: '90', reps: '7', done: false }])
  eq(chartPoints(s, 'e1').points.map(p => p.value), [90])
  Object.assign(warmup, { kg: '100', done: true })
  Object.assign(working, { kg: '95', done: true })
  eq([isNewRecord(s, 'e1', warmup), isNewRecord(s, 'e1', working)], [false, true])
})
test('finishWorkout keeps warm-ups, notes and body weight, and leaves empty ones out', () => {
  const s = stateWith([])
  startWorkout(s, 'd1', day(3))
  tick(s, 0, '40', '1').warmup = true
  tick(s, 1, '60', '8').note = ' Zwaar '
  tick(s, 2, '60', '7').note = ' '
  Object.assign(s.active, { bodyWeight: '80,5', note: 'Moe' })
  finishWorkout(s, new Date(Date.parse(day(3)) + 71 * 60000).toISOString())
  const [w] = s.workouts
  eq(w.entries[0].sets, [{ kg: 40, reps: 1, warmup: true }, { kg: 60, reps: 8, note: 'Zwaar' }, { kg: 60, reps: 7 }])
  eq([w.bodyWeight, w.note, minutes(w)], [80.5, 'Moe', 71])
  eq(exerciseLog(s, 'e1').map(e => e.sets.length), [3])
})

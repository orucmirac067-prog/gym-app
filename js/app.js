import { parseKg, parseReps, formatKg, startWorkout, prefilledSets, lastSets, record, isNewRecord, chartPoints, finishWorkout, backupDue } from './logic.js'
import { load, save, dismissBroken, backupText, parseBackup } from './store.js'
import { h, ask, formatDate } from './dom.js'
import { chart } from './chart.js'
import { createTimer } from './timer.js'

const main = document.querySelector('main')
const nav = document.querySelector('nav')
const alertBar = document.querySelector('#alert')
const installed = navigator.standalone || matchMedia('(display-mode: standalone)').matches
const now = () => new Date().toISOString()

let { state, broken, locked } = load(localStorage)
let view = { screen: 'train' }
const renderTimer = createTimer(document.querySelector('#timer'), () => state, commit)

function commit() {
  const saved = !locked && save(localStorage, state)
  alertBar.textContent = saved ? '' : 'Opslaan is mislukt. Maak nu een reservekopie bij Instellingen.'
}
function go(screen, id) {
  view = { screen, id }
  render()
  main.scrollTop = 0
  if (screen === 'train' && state.active) scrollToNextSet()
}
function scrollToNextSet() {
  const rows = [...main.querySelectorAll('.set:not(.head)')]
  const last = rows.findLastIndex(r => r.classList.contains('done'))
  if (last >= 0) (rows[last + 1] ?? rows[last]).scrollIntoView({ block: 'center' })
}
function render() {
  const tabs = { train: 'Trainen', progress: 'Progressie', settings: 'Instellingen' }
  const current = { exerciseChart: 'progress', history: 'progress', workout: 'progress', progress: 'progress', settings: 'settings' }[view.screen] ?? 'train'
  nav.replaceChildren(...Object.entries(tabs).map(([screen, label]) =>
    h('button', { 'aria-current': screen === current && 'page', onclick: () => go(screen) }, label)))
  main.replaceChildren(...screens[view.screen](view.id).flat().filter(Boolean))
  renderTimer()
}

const byId = (list, id) => list.find(x => x.id === id)
const exerciseName = id => byId(state.exercises, id).name
const findExercise = name => state.exercises.find(e => e.name.toLowerCase() === name.trim().toLowerCase())
const showSet = s => `${formatKg(s.kg)} kg x ${s.reps}`
const title = (text, back) => h('header', {}, back && h('button', { onclick: back }, 'Terug'), h('h1', {}, text))
const labelled = (label, props = {}) => h('label', {}, label, h('input', { autocomplete: 'off', ...props }))
const exerciseOptions = () => h('datalist', { id: 'exercises' }, state.exercises.map(e => h('option', { value: e.name })))

function addExercise(name) {
  const exercise = { id: crypto.randomUUID(), name: name.trim(), start: null }
  state.exercises.push(exercise)
  return exercise
}
// Returns { start } or { error }. Both fields empty means no start weight.
function readStart(kgText, repsText) {
  if (!kgText.trim() && !repsText.trim()) return { start: null }
  const kg = parseKg(kgText), reps = parseReps(repsText)
  return kg === null || reps === null ? { error: 'Vul bij het startgewicht zowel kilo als herhalingen in, bijvoorbeeld 62,5 en 8.' } : { start: { kg, reps } }
}
const startFields = start => [
  labelled('Startgewicht in kilo', { name: 'kg', inputmode: 'decimal', value: start && formatKg(start.kg) }),
  labelled('Herhalingen bij startgewicht', { name: 'reps', inputmode: 'numeric', value: start && start.reps })]

const brokenNotice = () => broken && h('section', { class: 'notice' },
  h('p', { class: 'error' }, 'Je gegevens konden niet gelezen worden. Laad je laatste reservekopie in bij Instellingen.'),
  h('button', { onclick: () => shareFile(broken, 'gym-app-onleesbaar.json').catch(() => {}) }, 'Onleesbare gegevens bewaren'),
  h('button', { onclick: async () => {
    if (!await ask('Deze melding en de onleesbare gegevens verwijderen?', 'Verwijderen')) return
    dismissBroken(localStorage)
    broken = null
    locked = false
    commit()
    render()
  } }, 'Melding verwijderen'))

const screens = {
  train: () => (state.active ? trainingScreen() : screens.schedule()),

  schedule: () => [
    title('Mijn schema'),
    brokenNotice(),
    !installed && h('p', { class: 'notice' }, 'Open deze pagina in Safari, tik op Deel en kies "Zet op beginscherm". Vul je gegevens pas daarna in: Safari en de app op je beginscherm bewaren apart.'),
    backupDue(state, now()) && h('p', { class: 'notice' }, 'Tijd voor een reservekopie. Je nieuwste trainingen staan alleen op deze telefoon. ',
      h('button', { onclick: () => go('settings') }, 'Naar reservekopie')),
    state.active && h('button', { class: 'primary wide', onclick: () => go('train') }, `Verder met ${state.active.dayName}`),
    ...state.days.map(day => h('section', { class: 'card' },
      h('h2', {}, day.name),
      h('p', { class: 'muted' }, day.items.map(i => exerciseName(i.exerciseId)).join(', ') || 'Nog geen oefeningen'),
      h('div', { class: 'row' },
        h('button', { 'aria-label': `${day.name} bewerken`, onclick: () => go('day', day.id) }, 'Bewerken'),
        !state.active && h('button', { class: 'primary', 'aria-label': `${day.name} starten`, disabled: !day.items.length, onclick: () => {
          startWorkout(state, day.id, now())
          commit()
          go('train')
        } }, 'Start')))),
    h('form', { class: 'card', onsubmit: event => {
      event.preventDefault()
      const name = event.target.elements.name.value.trim()
      if (!name) return
      const day = { id: crypto.randomUUID(), name, items: [] }
      state.days.push(day)
      commit()
      go('day', day.id)
    } }, labelled('Nieuwe trainingsdag', { name: 'name', placeholder: 'Bijvoorbeeld Push' }), h('button', {}, 'Dag toevoegen')),
  ],

  day: id => {
    const day = byId(state.days, id)
    const error = h('p', { class: 'error', role: 'alert' })
    const change = (action, keepForm = true) => {
      const form = main.querySelector('form')
      action()
      commit()
      render()
      if (keepForm) main.querySelector('form').replaceWith(form)
    }
    const swap = (i, j) => change(() => { [day.items[i], day.items[j]] = [day.items[j], day.items[i]] })
    return [
      title(day.name, () => go('schedule')),
      labelled('Naam van de dag', { value: day.name, onchange: event => {
        const name = event.target.value.trim()
        if (name) day.name = name
        event.target.value = day.name
        main.querySelector('h1').textContent = day.name
        commit()
      } }),
      ...day.items.map((item, i) => {
        const name = exerciseName(item.exerciseId)
        const act = (label, text, onclick, disabled) => h('button', { 'aria-label': `${name} ${label}`, onclick, disabled }, text)
        return h('section', { class: 'card item' },
          h('div', { class: 'row' }, h('strong', { class: 'name' }, name), act('aanpassen', 'Aanpassen', () => go('exercise', { id: item.exerciseId, back: () => go('day', id) }))),
          h('div', { class: 'row' },
            act('minder sets', '−', () => change(() => { item.sets-- }), item.sets === 1),
            h('span', {}, item.sets === 1 ? '1 set' : `${item.sets} sets`),
            act('meer sets', '+', () => change(() => { item.sets++ }), item.sets === 20),
            h('span', { class: 'space' }),
            act('omhoog', '↑', () => swap(i, i - 1), i === 0),
            act('omlaag', '↓', () => swap(i, i + 1), i === day.items.length - 1),
            act('verwijderen', '✕', async () => {
              if (await ask(`${name} uit ${day.name} halen? Je geschiedenis blijft staan.`, 'Verwijderen')) change(() => { day.items.splice(i, 1) })
            })))
      }),
      h('form', { class: 'card', onsubmit: event => {
        event.preventDefault()
        const { name, sets, kg, reps } = event.target.elements
        const count = parseReps(sets.value), start = readStart(kg.value, reps.value)
        if (!name.value.trim()) error.textContent = 'Vul een naam in.'
        else if (!count || count > 20) error.textContent = 'Kies 1 tot 20 sets.'
        else if (start.error) error.textContent = start.error
        else change(() => {
          const exercise = findExercise(name.value) ?? addExercise(name.value)
          exercise.start ??= start.start
          day.items.push({ exerciseId: exercise.id, sets: count })
        }, false)
      } },
        h('h2', {}, 'Oefening toevoegen'),
        exerciseOptions(),
        labelled('Oefening', { name: 'name', list: 'exercises' }),
        labelled('Sets', { name: 'sets', inputmode: 'numeric', value: 3 }),
        h('p', { class: 'muted' }, 'Je laatste gewicht uit RepCount (mag leeg blijven):'),
        startFields(null), error,
        h('button', { class: 'primary' }, 'Oefening toevoegen')),
      h('button', { class: 'danger wide', onclick: async () => {
        if (!await ask(`${day.name} verwijderen? Je geschiedenis blijft staan.`, 'Verwijderen')) return
        state.days = state.days.filter(d => d !== day)
        commit()
        go('schedule')
      } }, 'Dag verwijderen'),
    ]
  },

  exercise: ({ id, back }) => {
    const exercise = byId(state.exercises, id)
    const error = h('p', { class: 'error', role: 'alert' })
    return [
      title(exercise.name, back),
      h('form', { class: 'card', onsubmit: event => {
        event.preventDefault()
        const { name, kg, reps } = event.target.elements
        const start = readStart(kg.value, reps.value), taken = findExercise(name.value)
        if (!name.value.trim()) error.textContent = 'Vul een naam in.'
        else if (taken && taken !== exercise) error.textContent = 'Deze oefening bestaat al.'
        else if (start.error) error.textContent = start.error
        else {
          Object.assign(exercise, { name: name.value.trim(), start: start.start })
          commit()
          back()
        }
      } }, labelled('Naam', { name: 'name', value: exercise.name }), startFields(exercise.start), error,
        h('button', { class: 'primary' }, 'Opslaan')),
    ]
  },

  progress: () => [
    title('Progressie'),
    h('button', { class: 'wide', onclick: () => go('history') }, 'Geschiedenis'),
    !state.exercises.length && h('p', { class: 'muted' }, 'Voeg eerst oefeningen toe aan je schema.'),
    ...state.exercises.toSorted((a, b) => a.name.localeCompare(b.name)).map(e => {
      const best = record(state, e.id)
      return h('button', { class: 'card link', onclick: () => go('exerciseChart', e.id) },
        h('strong', {}, e.name), h('span', { class: 'muted' }, best ? `Record ${showSet(best)}` : 'Nog geen record'))
    }),
  ],

  exerciseChart: id => {
    const data = chartPoints(state, id), best = record(state, id)
    return [
      title(exerciseName(id), () => go('progress')),
      h('div', { class: 'row' }, h('p', { class: 'name' }, best ? ['Record: ', h('strong', {}, showSet(best))] : ''),
        h('button', { onclick: () => go('exercise', { id, back: () => go('exerciseChart', id) }) }, 'Aanpassen')),
      ...(data.points.length ? [
        h('section', { class: 'card' },
          h('h2', {}, data.unit === 'kg' ? 'Zwaarste set per training' : 'Meeste herhalingen per training'), chart(data)),
        h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Training'), h('th', {}, data.unit === 'kg' ? 'Kilo' : 'Herhalingen'))),
          h('tbody', {}, data.points.toReversed().map(p => h('tr', {}, h('td', {}, formatDate(p.date)), h('td', {}, formatKg(p.value)))))),
      ] : [h('p', { class: 'muted' }, 'Nog geen trainingen met deze oefening.')]),
    ]
  },

  history: () => [
    title('Geschiedenis', () => go('progress')),
    !state.workouts.length && h('p', { class: 'muted' }, 'Nog geen trainingen.'),
    ...state.workouts.toSorted((a, b) => b.startedAt.localeCompare(a.startedAt)).map(w =>
      h('button', { class: 'card link workout', onclick: () => go('workout', w.id) },
        h('strong', {}, w.dayName), h('span', { class: 'muted' }, formatDate(w.startedAt)))),
  ],

  workout: id => {
    const workout = byId(state.workouts, id)
    const error = h('p', { class: 'error', role: 'alert' })
    const remove = async () => {
      if (!await ask('Deze training verwijderen? Dat kan niet ongedaan gemaakt worden.', 'Verwijderen')) return
      state.workouts = state.workouts.filter(w => w !== workout)
      commit()
      go('history')
    }
    const input = (set, key, label, parse, show) => h('input', { 'aria-label': label, value: show(set[key]), inputmode: key === 'kg' ? 'decimal' : 'numeric', oninput: event => {
      const value = parse(event.target.value)
      if (value === null) return
      set[key] = value
      commit()
    }, onchange: event => {
      const value = parse(event.target.value)
      error.textContent = value === null ? 'Dat is geen geldig getal. De oude waarde blijft staan.' : ''
      event.target.value = show(set[key])
    } })
    const addError = h('p', { class: 'error', role: 'alert' })
    return [
      title(`${workout.dayName}, ${formatDate(workout.startedAt)}`, () => go('history')), error,
      ...workout.entries.map(entry => {
        const name = exerciseName(entry.exerciseId)
        return h('section', { class: 'card' }, h('h2', {}, name), entry.sets.map((set, i) => h('div', { class: 'row' },
          h('span', { class: 'nr' }, i + 1),
          input(set, 'kg', `Kilo's set ${i + 1} ${name}`, parseKg, formatKg), 'kg',
          input(set, 'reps', `Herhalingen set ${i + 1} ${name}`, parseReps, String), 'reps',
          h('button', { 'aria-label': `Set ${i + 1} ${name} verwijderen`, onclick: async () => {
            if (workout.entries.length === 1 && entry.sets.length === 1) return remove()
            if (!await ask(`Set ${i + 1} van ${name} verwijderen?`, 'Verwijderen')) return
            entry.sets.splice(i, 1)
            workout.entries = workout.entries.filter(e => e.sets.length)
            commit()
            render()
          } }, '✕'))),
          h('button', { 'aria-label': `Set toevoegen bij ${name}`, onclick: () => { entry.sets.push({ ...entry.sets.at(-1) }); commit(); render() } }, '+ Set'))
      }),
      h('form', { class: 'card', onsubmit: event => {
        event.preventDefault()
        const fields = event.target.elements
        const kg = parseKg(fields.kg.value), reps = parseReps(fields.reps.value)
        if (!fields.name.value.trim() || kg === null || reps === null) { addError.textContent = 'Vul kilo, herhalingen en een naam in.'; return }
        const { id: exerciseId } = findExercise(fields.name.value) ?? addExercise(fields.name.value)
        workout.entries.push({ exerciseId, sets: [{ kg, reps }] })
        commit()
        render()
      } }, exerciseOptions(), labelled('Vergeten oefening', { name: 'name', list: 'exercises' }),
        labelled('Kilo', { name: 'kg', inputmode: 'decimal' }), labelled('Herhalingen', { name: 'reps', inputmode: 'numeric' }), addError,
        h('button', {}, 'Vergeten oefening toevoegen')),
      h('button', { class: 'danger wide', onclick: remove }, 'Training verwijderen'),
    ]
  },

  settings: message => [
    title('Instellingen'),
    brokenNotice(),
    h('section', { class: 'card' },
      h('h2', {}, 'Reservekopie'),
      h('p', {}, 'Je gegevens staan alleen op deze telefoon. Verwijder je de app, dan zijn ze weg. Bewaar daarom af en toe een kopie, bijvoorbeeld in Bestanden.'),
      h('p', { class: 'muted' }, state.lastBackupAt ? `Laatste kopie: ${formatDate(state.lastBackupAt)}` : 'Je hebt nog geen kopie bewaard.'),
      h('p', { role: 'status' }, message),
      h('button', { class: 'primary wide', onclick: exportBackup }, 'Reservekopie bewaren'),
      labelled('Reservekopie inladen', { type: 'file', accept: '.json,application/json', onchange: importBackup })),
  ],
}

// Rejects when the person closes the share sheet.
async function shareFile(text, name) {
  const file = new File([text], name, { type: 'application/json' })
  if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file] })
  const link = h('a', { href: URL.createObjectURL(file), download: name })
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60000)
}

async function exportBackup() {
  const lastBackupAt = now()
  const today = new Date()
  const name = `gym-app-${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}.json`
  try {
    await shareFile(backupText({ ...state, lastBackupAt }), name)
  } catch {
    return go('settings', 'De reservekopie is niet bewaard.')
  }
  state.lastBackupAt = lastBackupAt
  commit()
  go('settings', 'De reservekopie is gemaakt.')
}

async function importBackup(event) {
  let restored
  try {
    restored = parseBackup(await event.target.files[0].text())
  } catch (error) {
    return go('settings', error.message)
  }
  if (!await ask(`Alles op deze telefoon vervangen door deze kopie met ${restored.workouts.length} trainingen?`, 'Vervangen')) return go('settings')
  state = restored
  locked = false
  commit()
  go('settings', 'De reservekopie is ingeladen.')
}

function trainingScreen() {
  const { active } = state
  const extra = h('p', { class: 'error', role: 'alert' })
  async function discard(question) {
    if (!await ask(question, 'Weggooien')) return
    Object.assign(state, { active: null, timerEndsAt: null })
    commit()
    go('train')
  }
  async function finish() {
    const open = active.entries.flatMap(e => e.sets).filter(s => !s.done).length
    if (open === active.entries.flatMap(e => e.sets).length) return discard('Je hebt nog geen set afgevinkt. Deze training weggooien?')
    if (open && !await ask(`${open === 1 ? '1 set is' : `${open} sets zijn`} niet afgevinkt en ${open === 1 ? 'telt' : 'tellen'} niet mee. Training afronden?`, 'Afronden')) return
    finishWorkout(state, now())
    state.timerEndsAt = null
    commit()
    go('train')
  }
  return [
    h('header', {}, h('button', { onclick: () => go('schedule') }, 'Schema'), h('h1', {}, active.dayName), h('button', { class: 'primary', onclick: finish }, 'Klaar')),
    ...active.entries.map(exerciseSection),
    h('form', { class: 'card', onsubmit: event => {
      event.preventDefault()
      const name = event.target.elements.name.value
      if (!name.trim()) { extra.textContent = 'Vul een naam in.'; return }
      const { id } = findExercise(name) ?? addExercise(name)
      active.entries.push({ exerciseId: id, sets: prefilledSets(state, id, 3) })
      commit()
      render()
    } }, exerciseOptions(), labelled('Extra oefening', { name: 'name', list: 'exercises' }), extra, h('button', {}, 'Extra oefening toevoegen')),
    h('button', { class: 'danger wide', onclick: () => discard('Deze training weggooien? Dat kan niet ongedaan gemaakt worden.') }, 'Training weggooien'),
  ]
}

function exerciseSection(entry) {
  const name = exerciseName(entry.exerciseId)
  const last = lastSets(state, entry.exerciseId)
  const message = h('p', { role: 'status' })
  const redraw = () => { commit(); section.replaceWith(exerciseSection(entry)) }

  const rows = entry.sets.map((set, i) => {
    const input = (key, label, inputmode) => h('input', { 'aria-label': `${label} set ${i + 1} ${name}`, inputmode, value: set[key], onfocus: e => e.target.select(), oninput: event => {
      set[key] = event.target.value
      set.done = false
      message.textContent = ''
      show()
      commit()
    } })
    const kg = input('kg', "Kilo's", 'decimal'), reps = input('reps', 'Herhalingen', 'numeric')
    const tick = h('button', { class: 'tick', 'aria-label': `Set ${i + 1} ${name} afvinken`, onclick: () => {
      const wrong = parseKg(set.kg) === null ? kg : parseReps(set.reps) === null ? reps : null
      message.className = wrong ? 'error' : 'record'
      message.textContent = wrong ? 'Vul geldige kilo\'s en herhalingen in, bijvoorbeeld 62,5 en 8.' : ''
      if (wrong) return wrong.focus()
      set.done = !set.done
      if (set.done && isNewRecord(state, entry.exerciseId, set)) message.textContent = `Nieuw record: ${showSet({ kg: parseKg(set.kg), reps: parseReps(set.reps) })}`
      show()
      commit()
    } }, '✓')
    const previous = last?.sets[i]
    const row = h('div', { class: 'set' }, h('span', { class: 'nr' }, i + 1), h('span', { class: 'muted' }, previous ? `${formatKg(previous.kg)} x ${previous.reps}` : '–'), kg, reps, tick)
    function show() {
      tick.setAttribute('aria-pressed', set.done)
      row.classList.toggle('done', set.done)
    }
    show()
    return row
  })

  const section = h('section', { class: 'card' },
    h('h2', {}, name),
    h('p', { class: 'muted' }, !last ? 'Eerste keer' : last.date ? `Vorige keer: ${formatDate(last.date)}` : 'Startgewicht'),
    h('div', { class: 'set head', 'aria-hidden': 'true' }, h('span', {}, 'Set'), h('span', {}, 'Vorige'), h('span', {}, 'Kg'), h('span', {}, 'Reps'), h('span', {})),
    rows, message,
    h('div', { class: 'row' },
      h('button', { 'aria-label': `Set toevoegen bij ${name}`, onclick: () => {
        const { kg = '', reps = '' } = entry.sets.at(-1) ?? {}
        entry.sets.push({ kg, reps, done: false })
        redraw()
      } }, '+ Set'),
      entry.sets.length > 1 && !entry.sets.at(-1).done && h('button', { 'aria-label': `Laatste set weghalen bij ${name}`, onclick: () => { entry.sets.pop(); redraw() } }, '− Set')))
  return section
}

navigator.storage?.persist?.()
navigator.serviceWorker?.register('sw.js', { updateViaCache: 'none' })
go('train')

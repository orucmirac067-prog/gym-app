import { parseKg, parseReps, formatKg, startWorkout, prefilledSets, lastSets, record, isNewRecord, chartPoints, exerciseLog, minutes, finishWorkout, backupDue } from './logic.js'
import { load, save, dismissBroken, backupText, parseBackup } from './store.js'
import { h, icon, ask, askForm, menu, formatDate } from './dom.js'
import { chart } from './chart.js'
import { createTimer } from './timer.js'

const main = document.querySelector('main')
const nav = document.querySelector('nav')
const alertBar = document.querySelector('#alert')
const resumeBar = document.querySelector('#resume')
const installed = navigator.standalone || matchMedia('(display-mode: standalone)').matches
const now = () => new Date().toISOString()

let { state, broken, locked } = load(localStorage)
let view = { screen: 'routines' }
const timer = createTimer(document.querySelector('#timer'), () => state, commit)

function commit() {
  const saved = !locked && save(localStorage, state)
  alertBar.textContent = saved ? '' : 'Opslaan is mislukt. Maak nu een reservekopie bij Profiel.'
}
function go(screen, id) {
  view = { screen, id }
  render()
  main.scrollTop = 0
  if (screen === 'training') scrollToNextSet()
}
function scrollToNextSet() {
  const rows = [...main.querySelectorAll('.set')]
  const last = rows.findLastIndex(r => r.classList.contains('done'))
  if (last >= 0) (rows[last + 1] ?? rows[last]).scrollIntoView({ block: 'center' })
}
function render() {
  const tabs = { log: 'Logboek', routines: 'Routines', stats: 'Statistieken', profile: 'Profiel' }
  const current = { workout: 'log', exerciseChart: 'stats', routine: 'routines', exercise: 'routines', pick: 'routines' }[view.screen] ?? view.screen
  const training = view.screen === 'training'
  nav.hidden = training
  nav.replaceChildren(...Object.entries(tabs).map(([screen, label]) =>
    h('button', { 'aria-current': screen === current && 'page', onclick: () => go(screen) }, icon(screen), label)))
  resumeBar.hidden = training || !state.active
  resumeBar.replaceChildren(h('button', { class: 'primary', onclick: () => go('training') }, `Verder met ${state.active?.dayName}`))
  main.replaceChildren(...screens[view.screen](view.id).flat().filter(Boolean))
  timer.render(training)
}

const byId = (list, id) => list.find(x => x.id === id)
const exerciseName = id => byId(state.exercises, id).name
const findExercise = name => state.exercises.find(e => e.name.toLowerCase() === name.trim().toLowerCase())
const sortedExercises = () => state.exercises.toSorted((a, b) => a.name.localeCompare(b.name))
const showSet = s => `${formatKg(s.kg)} kg x ${s.reps}`
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`
const formatMoment = iso => new Date(iso).toLocaleString('nl-BE', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

const bar = (left, text, ...right) => h('header', {}, h('div', {}, left), h('strong', {}, text), h('div', {}, right))
const back = onclick => h('button', { class: 'round', 'aria-label': 'Terug', onclick }, icon('back'))
const iconButton = (label, name, onclick) => h('button', { class: 'round', 'aria-label': label, onclick }, icon(name))
const moreButton = (label, onclick) => h('button', { class: 'more-button', 'aria-label': label, onclick }, icon('more'))
const labelled = (label, props = {}) => h('label', {}, label, h('input', { autocomplete: 'off', ...props }))
const line = (label, value) => h('div', { class: 'line' }, label, h('span', { class: 'muted' }, value))
const column = (label, input) => h('label', { class: 'column' }, label, input)
const exerciseOptions = () => h('datalist', { id: 'exercises' }, state.exercises.map(e => h('option', { value: e.name })))
// Notes are optional: an empty one is not stored.
const noteInput = (owner, label, placeholder, tag = 'input') => {
  const props = { 'aria-label': label, placeholder, autocomplete: 'off', oninput: event => {
    if (event.target.value.trim()) owner.note = event.target.value
    else delete owner.note
    commit()
  } }
  return tag === 'input' ? h('input', { ...props, value: owner.note }) : h('textarea', { ...props, rows: 2 }, owner.note)
}
const notes = (label, owner) => noteInput(owner, label, label, 'textarea')
const bodyWeightField = (value, oninput) => h('label', { class: 'line' }, 'Lichaamsgewicht (kg)',
  h('input', { inputmode: 'decimal', autocomplete: 'off', placeholder: '-', value, oninput: event => oninput(event.target.value) }))

// Warm-up sets have no number, like the empty circle on screen.
const setPosition = (sets, i) => sets.slice(0, i + 1).filter(s => !s.warmup === !sets[i].warmup).length
const setNumber = (sets, i) => (sets[i].warmup ? '' : setPosition(sets, i))
const setLabel = (sets, i) => `${sets[i].warmup ? 'Opwarmingsset' : 'Set'} ${setPosition(sets, i)}`
const toggleWarmup = set => { if (set.warmup) delete set.warmup; else set.warmup = true }

function addExercise(name) {
  const exercise = { id: crypto.randomUUID(), name: name.trim(), start: null }
  state.exercises.push(exercise)
  return exercise
}
const askName = (question, value, okLabel, submit) => askForm(question, labelled('Naam', { name: 'name', value }), okLabel, fields => {
  const name = fields.name.value.trim()
  return name ? submit(name) : 'Vul een naam in.'
})
// Rows for changing the order of a list or taking something out.
const editRows = (list, nameOf, remove) => list.map((x, i) => {
  const name = nameOf(x)
  const act = (label, text, onclick, disabled) => h('button', { class: 'round', 'aria-label': `${name} ${label}`, onclick, disabled }, text)
  const swap = j => { [list[i], list[j]] = [list[j], list[i]]; commit(); render() }
  return h('div', { class: 'line' }, h('strong', { class: 'name' }, name),
    act('omhoog', '↑', () => swap(i - 1), i === 0), act('omlaag', '↓', () => swap(i + 1), i === list.length - 1),
    act('verwijderen', icon('close'), () => remove(x, i)))
})
const setEditing = editing => { view.editing = editing; render() }
function removeRoutine(day) {
  return ask(`${day.name} verwijderen? Je logboek blijft staan.`, 'Verwijderen').then(yes => {
    if (!yes) return
    state.days = state.days.filter(d => d !== day)
    commit()
    if (view.screen === 'routine') go('routines')
    else render()
  })
}

const brokenNotice = () => broken && h('section', { class: 'notice' },
  h('p', { class: 'error' }, 'Je gegevens konden niet gelezen worden. Laad je laatste reservekopie in bij Profiel.'),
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
  training: () => trainingScreen(),

  routines: () => [
    bar(state.days.length > 0 && h('button', { onclick: () => setEditing(!view.editing) }, view.editing ? 'Gereed' : 'Wijzig'), '',
      iconButton('Routine toevoegen', 'plus', () => askName('Nieuwe routine', '', 'Toevoegen', name => {
        const day = { id: crypto.randomUUID(), name, items: [] }
        state.days.push(day)
        commit()
        go('routine', day.id)
      }))),
    h('h1', {}, 'Routines'),
    brokenNotice(),
    !installed && h('p', { class: 'notice' }, 'Open deze pagina in Safari, tik op Deel en kies "Zet op beginscherm". Vul je gegevens pas daarna in: Safari en de app op je beginscherm bewaren apart.'),
    backupDue(state, now()) && h('p', { class: 'notice' }, 'Tijd voor een reservekopie. Je nieuwste trainingen staan alleen op deze telefoon. ',
      h('button', { onclick: () => go('profile') }, 'Naar reservekopie')),
    state.days.length ? h('section', { class: 'card' }, view.editing ? editRows(state.days, d => d.name, removeRoutine)
      : state.days.map(day => h('button', { class: 'line link', onclick: () => go('routine', day.id) }, day.name)))
      : h('p', { class: 'muted' }, 'Nog geen routines. Tik op + om er een te maken.'),
  ],

  routine: id => {
    const day = byId(state.days, id)
    const summary = i => [i.warmups > 0 && plural(i.warmups, 'opwarmingsset', 'opwarmingssets'), plural(i.sets, 'set', 'sets')].filter(Boolean).join(', ')
    const add = () => go('pick', { title: 'Oefening toevoegen', back: () => go('routine', id), onpick: exerciseId => {
      day.items.push({ exerciseId, sets: 3 })
      commit()
      go('exercise', { id: exerciseId, item: day.items.at(-1), day, back: () => go('routine', id) })
    } })
    return [
      view.editing ? bar(h('button', { onclick: () => setEditing(false) }, 'Gereed'), '')
        : bar(back(() => go('routines')), '', iconButton('Routine opties', 'more', () => menu(day.name, [
          ['Naam wijzigen', () => askName('Naam van de routine', day.name, 'Opslaan', name => { day.name = name; commit(); render() })],
          ['Volgorde wijzigen', () => setEditing(true)],
          ['Routine verwijderen', () => removeRoutine(day), true]]))),
      h('h1', {}, day.name),
      !state.active && day.items.length > 0 && !view.editing && h('button', { class: 'card text', onclick: () => {
        startWorkout(state, day.id, now())
        commit()
        go('training')
      } }, 'Training starten'),
      h('section', { class: 'card' }, notes('Notities', day)),
      day.items.length > 0 && h('section', { class: 'card' }, view.editing
        ? editRows(day.items, i => exerciseName(i.exerciseId), async (item, i) => {
          if (!await ask(`${exerciseName(item.exerciseId)} uit ${day.name} halen? Je logboek blijft staan.`, 'Verwijderen')) return
          day.items.splice(i, 1)
          commit()
          render()
        })
        : day.items.map(item => h('button', { class: 'line link', onclick: () => go('exercise', { id: item.exerciseId, item, day, back: () => go('routine', id) }) },
          h('span', {}, h('strong', { class: 'name' }, exerciseName(item.exerciseId)), h('small', {}, summary(item)),
            byId(state.exercises, item.exerciseId).note && h('small', { class: 'muted' }, byId(state.exercises, item.exerciseId).note))))),
      h('button', { class: 'card text', onclick: add }, 'Oefening toevoegen'),
    ]
  },

  pick: ({ title, back: goBack, onpick }) => {
    const results = h('section', { class: 'card' })
    const show = text => {
      const wanted = text.trim().toLowerCase()
      const found = sortedExercises().filter(e => e.name.toLowerCase().includes(wanted))
      results.replaceChildren(
        ...(wanted && !findExercise(text) ? [h('button', { class: 'line text', onclick: () => onpick(addExercise(text).id) }, `"${text.trim()}" toevoegen`)] : []),
        ...found.map(e => h('button', { class: 'line link', onclick: () => onpick(e.id) }, e.name)))
      results.hidden = !results.children.length
    }
    show('')
    return [bar(back(goBack), title),
      h('input', { class: 'search', 'aria-label': 'Oefening zoeken of nieuwe naam', placeholder: 'Zoek of typ een nieuwe naam', autocomplete: 'off', oninput: event => show(event.target.value) }),
      results]
  },

  // item and day are only given when the exercise is opened from a routine.
  exercise: ({ id, back: goBack, item, day }) => {
    const exercise = byId(state.exercises, id)
    const error = h('p', { class: 'error', role: 'alert' })
    const stepper = (label, key, min) => h('div', { class: 'line' }, label, h('span', { class: 'stepper' },
      h('button', { class: 'round', 'aria-label': `${label} minder`, disabled: (item[key] ?? 0) <= min, onclick: () => { item[key]--; commit(); render() } }, '−'),
      h('output', { 'aria-label': label }, item[key] ?? 0),
      h('button', { class: 'round', 'aria-label': `${label} meer`, disabled: item[key] >= 20, onclick: () => { item[key] = (item[key] ?? 0) + 1; commit(); render() } }, '+')))
    const kg = h('input', { 'aria-label': 'Startgewicht in kilo', placeholder: 'Kg', inputmode: 'decimal', value: exercise.start && formatKg(exercise.start.kg) })
    const reps = h('input', { 'aria-label': 'Herhalingen bij startgewicht', placeholder: 'Herh.', inputmode: 'numeric', value: exercise.start?.reps })
    const saveStart = () => {
      const start = { kg: parseKg(kg.value), reps: parseReps(reps.value) }
      const empty = !kg.value.trim() && !reps.value.trim()
      const valid = empty || (start.kg !== null && start.reps !== null)
      error.textContent = valid ? '' : 'Vul bij het startgewicht zowel kilo als herhalingen in, bijvoorbeeld 62,5 en 8.'
      if (!valid) return
      exercise.start = empty ? null : start
      commit()
    }
    kg.addEventListener('input', saveStart)
    reps.addEventListener('input', saveStart)
    return [
      bar(back(goBack), exercise.name),
      item && h('section', { class: 'card' }, stepper('Opwarmingssets', 'warmups', 0), stepper('Sets', 'sets', 1)),
      h('h3', {}, 'Notitie bij deze oefening'),
      h('section', { class: 'card' }, notes('Notitie toevoegen', exercise)),
      h('h3', {}, 'Startgewicht'),
      h('section', { class: 'card' }, h('div', { class: 'line pair' }, kg, 'x', reps), error,
        h('p', { class: 'muted' }, 'Je laatste gewicht uit een andere app. Mag leeg blijven.')),
      h('section', { class: 'card' },
        h('button', { class: 'line text', onclick: () => askName('Naam van de oefening', exercise.name, 'Opslaan', name => {
          if ((findExercise(name) ?? exercise) !== exercise) return 'Deze oefening bestaat al.'
          exercise.name = name
          commit()
          render()
        }) }, 'Naam wijzigen'),
        item && h('button', { class: 'line text', onclick: () => go('pick', { title: 'Vervangen door', back: () => go('exercise', { id, back: goBack, item, day }), onpick: exerciseId => {
          item.exerciseId = exerciseId
          commit()
          go('exercise', { id: exerciseId, back: goBack, item, day })
        } }) }, 'Vervangen')),
      item && h('button', { class: 'card danger', onclick: async () => {
        if (!await ask(`${exercise.name} uit ${day.name} halen? Je logboek blijft staan.`, 'Verwijderen')) return
        day.items.splice(day.items.indexOf(item), 1)
        commit()
        goBack()
      } }, 'Verwijderen'),
    ]
  },

  stats: () => [
    h('h1', {}, 'Statistieken'),
    state.exercises.length ? h('section', { class: 'card' }, sortedExercises().map(e => {
      const best = record(state, e.id)
      return h('button', { class: 'line link', onclick: () => go('exerciseChart', { id: e.id, back: () => go('stats') }) },
        h('span', {}, h('strong', { class: 'name' }, e.name), h('small', { class: 'muted' }, best ? `Record ${showSet(best)}` : 'Nog geen record')))
    })) : h('p', { class: 'muted' }, 'Voeg eerst oefeningen toe aan een routine.'),
  ],

  exerciseChart: ({ id, back: goBack }) => {
    const data = chartPoints(state, id), best = record(state, id), log = exerciseLog(state, id)
    return [
      bar(back(goBack), exerciseName(id), iconButton('Aanpassen', 'more', () => go('exercise', { id, back: () => go('exerciseChart', { id, back: goBack }) }))),
      best && h('section', { class: 'card' }, line('Record', showSet(best))),
      data.points.length > 0 && h('section', { class: 'card' },
        h('h2', {}, data.unit === 'kg' ? 'Zwaarste set per training' : 'Meeste herhalingen per training'), chart(data)),
      log.length ? h('section', { class: 'card' }, log.map(w => h('div', { class: 'line' }, h('span', {}, h('strong', {}, formatDate(w.date)),
        w.sets.map(s => h('small', { class: s.warmup && 'muted' }, [showSet(s), s.warmup && 'opwarming', s.note].filter(Boolean).join(', ')))))))
        : h('p', { class: 'muted' }, 'Nog geen trainingen met deze oefening.'),
    ]
  },

  log: () => {
    const months = Map.groupBy(state.workouts.toSorted((a, b) => b.startedAt.localeCompare(a.startedAt)),
      w => new Date(w.startedAt).toLocaleDateString('nl-BE', { month: 'long', year: 'numeric' }))
    return [
      h('h1', {}, 'Logboek'),
      !months.size && h('p', { class: 'muted' }, 'Nog geen trainingen.'),
      ...[...months].flatMap(([month, workouts]) => [
        h('h3', { class: 'month' }, h('span', {}, month), h('span', {}, plural(workouts.length, 'training', 'trainingen'))),
        h('section', { class: 'card' }, workouts.map(w => {
          const date = new Date(w.startedAt)
          return h('button', { class: 'line workout', onclick: () => go('workout', w.id) },
            h('span', { class: 'date' }, h('span', {}, date.toLocaleDateString('nl-BE', { weekday: 'short' })), h('strong', {}, date.getDate())),
            h('span', { class: 'summary' }, h('strong', {}, w.dayName), w.entries.map(e => {
              const count = e.sets.filter(s => !s.warmup).length
              return h('small', {}, count ? `${count}x ${exerciseName(e.exerciseId)}` : `${exerciseName(e.exerciseId)} (opwarming)`)
            })),
            h('span', { class: 'muted' }, `${minutes(w)} min`))
        }))]),
    ]
  },

  workout: id => {
    const workout = byId(state.workouts, id)
    const error = h('p', { class: 'error', role: 'alert' })
    const remove = async () => {
      if (!await ask('Deze training verwijderen? Dat kan niet ongedaan gemaakt worden.', 'Verwijderen')) return
      state.workouts = state.workouts.filter(w => w !== workout)
      commit()
      go('log')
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
      bar(back(() => go('log')), formatDate(workout.startedAt)), h('h1', {}, workout.dayName),
      h('section', { class: 'card' },
        line('Starttijd', formatMoment(workout.startedAt)), line('Eindtijd', formatMoment(workout.finishedAt)), line('Duur', `${minutes(workout)} min`),
        bodyWeightField(workout.bodyWeight ? formatKg(workout.bodyWeight) : '', text => {
          const kg = parseKg(text)
          if (text.trim() && kg === null) return
          if (kg) workout.bodyWeight = kg
          else delete workout.bodyWeight
          commit()
        }),
        notes('Notities', workout)),
      error,
      ...workout.entries.map(entry => {
        const name = exerciseName(entry.exerciseId)
        return h('section', { class: 'card' }, h('h2', {}, name), entry.sets.map((set, i) => {
          const label = setLabel(entry.sets, i)
          return h('div', { class: 'set done' },
            h('span', { class: 'tick' }, h('span', {}, setNumber(entry.sets, i))),
            column('Kg', input(set, 'kg', `Kilo's ${label} ${name}`, parseKg, formatKg)),
            column('Herh.', input(set, 'reps', `Herhalingen ${label} ${name}`, parseReps, String)),
            column('Notities', noteInput(set, `Notitie ${label} ${name}`)),
            moreButton(`${label} ${name} opties`, () => menu(`${label} ${name}`, [
              [set.warmup ? 'Maak er een gewone set van' : 'Maak er een opwarmingsset van', () => { toggleWarmup(set); commit(); render() }],
              ['Set verwijderen', async () => {
                if (workout.entries.length === 1 && entry.sets.length === 1) return remove()
                if (!await ask(`${label} van ${name} verwijderen?`, 'Verwijderen')) return
                entry.sets.splice(i, 1)
                workout.entries = workout.entries.filter(e => e.sets.length)
                commit()
                render()
              }, true]])))
        }),
          h('button', { class: 'text', 'aria-label': `Set toevoegen bij ${name}`, onclick: () => {
            const { kg, reps } = entry.sets.at(-1)
            entry.sets.push({ kg, reps })
            commit()
            render()
          } }, icon('plus'), 'Set toevoegen'))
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
        h('button', { class: 'text' }, icon('plus'), 'Vergeten oefening toevoegen')),
      h('button', { class: 'card danger', onclick: remove }, 'Training verwijderen'),
    ]
  },

  profile: message => [
    h('h1', {}, 'Profiel'),
    brokenNotice(),
    h('h3', {}, 'Reservekopie'),
    h('section', { class: 'card' },
      h('p', {}, 'Je gegevens staan alleen op deze telefoon. Verwijder je de app, dan zijn ze weg. Bewaar daarom af en toe een kopie, bijvoorbeeld in Bestanden.'),
      h('p', { class: 'muted' }, state.lastBackupAt ? `Laatste kopie: ${formatDate(state.lastBackupAt)}` : 'Je hebt nog geen kopie bewaard.'),
      h('p', { role: 'status' }, message),
      h('button', { class: 'primary', onclick: exportBackup }, 'Reservekopie bewaren'),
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
    return go('profile', 'De reservekopie is niet bewaard.')
  }
  state.lastBackupAt = lastBackupAt
  commit()
  go('profile', 'De reservekopie is gemaakt.')
}

async function importBackup(event) {
  let restored
  try {
    restored = parseBackup(await event.target.files[0].text())
  } catch (error) {
    return go('profile', error.message)
  }
  if (!await ask(`Alles op deze telefoon vervangen door deze kopie met ${restored.workouts.length} trainingen?`, 'Vervangen')) return go('profile')
  state = restored
  locked = false
  commit()
  go('profile', 'De reservekopie is ingeladen.')
}

function trainingScreen() {
  const { active } = state
  const error = h('p', { class: 'error', role: 'alert' })
  async function discard(question) {
    if (!await ask(question, 'Weggooien')) return
    Object.assign(state, { active: null, timerEndsAt: null })
    commit()
    go('routines')
  }
  async function finish() {
    const sets = active.entries.flatMap(e => e.sets), open = sets.filter(s => !s.done).length
    if (open === sets.length) return discard('Je hebt nog geen set afgevinkt. Deze training weggooien?')
    if (active.bodyWeight?.trim() && parseKg(active.bodyWeight) === null) {
      error.textContent = 'Vul een geldig lichaamsgewicht in, bijvoorbeeld 80,5, of laat het leeg.'
      return error.scrollIntoView({ block: 'center' })
    }
    if (open && !await ask(`${open === 1 ? '1 set is' : `${open} sets zijn`} niet afgevinkt en ${open === 1 ? 'telt' : 'tellen'} niet mee. Training eindigen?`, 'Eindigen')) return
    finishWorkout(state, now())
    state.timerEndsAt = null
    commit()
    go('log')
  }
  return [
    h('header', { class: 'training' },
      h('div', {}, iconButton('Training verkleinen', 'down', () => go('routines')), h('button', { class: 'primary', onclick: finish }, 'Eindigen')),
      h('div', {}, iconButton('Timer tonen of verbergen', 'clock', timer.toggle),
        iconButton('Training opties', 'more', () => menu(active.dayName, [
          ['Training weggooien', () => discard('Deze training weggooien? Dat kan niet ongedaan gemaakt worden.'), true]])))),
    h('section', { class: 'card' },
      h('h1', {}, active.dayName),
      line('Starttijd', formatMoment(active.startedAt)),
      bodyWeightField(active.bodyWeight, text => { active.bodyWeight = text; error.textContent = ''; commit() }), error,
      notes('Notities', active)),
    ...active.entries.map(exerciseSection),
    h('button', { class: 'card text', onclick: () => go('pick', { title: 'Extra oefening', back: () => go('training'), onpick: id => {
      active.entries.push({ exerciseId: id, sets: prefilledSets(state, id, 3) })
      commit()
      go('training')
    } }) }, 'Extra oefening toevoegen'),
  ]
}

function exerciseSection(entry) {
  const { active } = state
  const name = exerciseName(entry.exerciseId)
  const last = lastSets(state, entry.exerciseId)
  const message = h('p', { role: 'status' })
  const redraw = () => { commit(); section.replaceWith(exerciseSection(entry)) }

  const rows = entry.sets.map((set, i) => {
    const label = setLabel(entry.sets, i)
    const input = (key, what, inputmode) => h('input', { 'aria-label': `${what} ${label} ${name}`, inputmode, value: set[key], onfocus: e => e.target.select(), oninput: event => {
      set[key] = event.target.value
      set.done = false
      message.textContent = ''
      show()
      commit()
    } })
    const kg = input('kg', "Kilo's", 'decimal'), reps = input('reps', 'Herhalingen', 'numeric')
    const mark = h('span', {})
    const tick = h('button', { class: 'tick', 'aria-label': `${label} ${name} afvinken`, onclick: () => {
      const wrong = parseKg(set.kg) === null ? kg : parseReps(set.reps) === null ? reps : null
      message.className = wrong ? 'error' : 'record'
      message.textContent = wrong ? 'Vul geldige kilo\'s en herhalingen in, bijvoorbeeld 62,5 en 8.' : ''
      if (wrong) return wrong.focus()
      set.done = !set.done
      if (set.done && isNewRecord(state, entry.exerciseId, set)) message.textContent = `Nieuw record: ${showSet({ kg: parseKg(set.kg), reps: parseReps(set.reps) })}`
      show()
      commit()
    } }, mark)
    const before = last?.sets.filter(s => !s.warmup === !set.warmup)[setPosition(entry.sets, i) - 1]
    const row = h('div', { class: 'set' }, tick, column('Kg', kg), column('Herh.', reps),
      column('Notities', noteInput(set, `Notitie ${label} ${name}`, before?.note)),
      moreButton(`${label} ${name} opties`, () => menu(`${label} ${name}`, [
        [set.warmup ? 'Maak er een gewone set van' : 'Maak er een opwarmingsset van', () => { toggleWarmup(set); redraw() }],
        ...(entry.sets.length > 1 ? [['Set verwijderen', () => { entry.sets.splice(i, 1); redraw() }, true]] : [])])))
    function show() {
      tick.setAttribute('aria-pressed', set.done)
      row.classList.toggle('done', set.done)
      mark.replaceChildren(set.done ? icon('check') : String(setNumber(entry.sets, i)))
    }
    show()
    return row
  })

  const { note } = byId(state.exercises, entry.exerciseId)
  const section = h('section', { class: 'card' },
    h('div', { class: 'line title' }, h('span', {}, h('h2', {}, name), note && h('small', { class: 'muted' }, note),
      last && h('small', { class: 'muted' }, `${last.date ? `Vorige keer, ${formatDate(last.date)}` : 'Startgewicht'}: ${last.sets.filter(s => !s.warmup).map(s => `${formatKg(s.kg)} x ${s.reps}`).join(', ')}`)),
      moreButton(`${name} opties`, () => menu(name, [
        ['Notitie en startgewicht', () => go('exercise', { id: entry.exerciseId, back: () => go('training') })],
        ['Uit deze training halen', async () => {
          if (!await ask(`${name} uit deze training halen?`, 'Verwijderen')) return
          active.entries.splice(active.entries.indexOf(entry), 1)
          commit()
          render()
        }, true]]))),
    rows, message,
    h('div', { class: 'line' },
      h('button', { class: 'text', 'aria-label': `Set toevoegen bij ${name}`, onclick: () => {
        const { kg = '', reps = '' } = entry.sets.at(-1) ?? {}
        entry.sets.push({ kg, reps, done: false })
        redraw()
      } }, icon('plus'), 'Set toevoegen'),
      h('button', { class: 'more-button', 'aria-label': `Grafiek en records van ${name}`, onclick: () => go('exerciseChart', { id: entry.exerciseId, back: () => go('training') }) }, icon('stats'))))
  return section
}

navigator.storage?.persist?.()
navigator.serviceWorker?.register('sw.js', { updateViaCache: 'none' })
go(state.active ? 'training' : 'routines')

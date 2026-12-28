import { parseDuration, remainingSeconds } from './logic.js'
import { h } from './dom.js'

const now = () => new Date().toISOString()
const clock = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
let audio, lock, setup = false

function beep() {
  if (!audio) return
  for (const at of [0, 0.3, 0.6]) {
    const tone = audio.createOscillator(), volume = audio.createGain()
    tone.frequency.value = 880
    volume.gain.value = 0.4
    tone.connect(volume).connect(audio.destination)
    tone.start(audio.currentTime + at)
    tone.stop(audio.currentTime + at + 0.18)
  }
}
async function keepAwake(on) {
  try {
    if (!on) { await lock?.release(); lock = null }
    else if (!lock || lock.released) lock = await navigator.wakeLock.request('screen')
  } catch { /* not allowed or not supported: the timer still works */ }
}

// getState and commit come from app.js; the timer only touches restSeconds and timerEndsAt.
export function createTimer(bar, getState, commit) {
  let ticking

  function start(seconds) {
    const state = getState()
    state.restSeconds = seconds
    state.timerEndsAt = new Date(Date.now() + seconds * 1000).toISOString()
    setup = false
    commit()
    render()
  }
  function stop() {
    getState().timerEndsAt = null
    commit()
    render()
  }

  function setupForm() {
    const { restSeconds } = getState()
    const input = (label, value) => h('input', { 'aria-label': label, inputmode: 'numeric', maxlength: 2, value, onfocus: e => e.target.select() })
    const minutes = input('Minuten', Math.floor(restSeconds / 60)), seconds = input('Seconden', String(restSeconds % 60).padStart(2, '0'))
    const error = h('p', { class: 'error', role: 'alert' })
    return h('form', { onsubmit: event => {
      event.preventDefault()
      const total = parseDuration(minutes.value, seconds.value)
      if (total) start(total)
      else error.textContent = 'Kies een tijd van 1 seconde tot 99 minuten.'
    } }, h('div', { class: 'row' }, minutes, 'min', seconds, 'sec', h('button', { class: 'primary' }, 'Start timer'),
      h('button', { type: 'button', 'aria-label': 'Sluiten', onclick: () => { setup = false; render() } }, '✕')), error)
  }

  function render() {
    clearInterval(ticking)
    const { active, timerEndsAt, restSeconds } = getState()
    bar.hidden = !active
    const running = !!active && !!timerEndsAt && remainingSeconds(timerEndsAt, now()) > 0
    keepAwake(running)
    if (!active) return
    if (running) {
      const left = h('strong', { class: 'clock' }, clock(remainingSeconds(timerEndsAt, now())))
      bar.replaceChildren(h('div', { class: 'row' }, left, h('button', { onclick: stop }, 'Stop timer')))
      ticking = setInterval(() => {
        const seconds = remainingSeconds(timerEndsAt, now())
        left.textContent = clock(seconds)
        if (seconds) return
        // Coming back long after the end needs no sound any more.
        if (Date.now() - Date.parse(timerEndsAt) < 3000) beep()
        render()
      }, 250)
    } else if (timerEndsAt) {
      bar.replaceChildren(h('div', { class: 'row done', role: 'status' }, h('strong', {}, 'Rust voorbij'),
        h('button', { onclick: () => start(restSeconds) }, 'Opnieuw'), h('button', { onclick: stop }, 'Sluiten')))
    } else if (setup) bar.replaceChildren(setupForm())
    else bar.replaceChildren(h('button', { class: 'wide', onclick: () => { setup = true; render() } }, 'Timer'))
  }

  // iOS only allows sound after a tap, and again after a reload or a visit to another app.
  document.addEventListener('click', () => {
    if (!getState().timerEndsAt || !window.AudioContext) return
    audio ??= new AudioContext()
    if (audio.state !== 'running') audio.resume()
  })
  document.addEventListener('visibilitychange', () => { if (!document.hidden && getState().timerEndsAt) render() })
  return render
}

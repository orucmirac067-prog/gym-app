import { parseDuration, remainingSeconds } from './logic.js'
import { h, icon, askForm } from './dom.js'

const now = () => new Date().toISOString()
const clock = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
let audio, lock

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
  let ticking, inTraining = false, open = true

  function start(seconds) {
    const state = getState()
    state.restSeconds = seconds
    state.timerEndsAt = new Date(Date.now() + seconds * 1000).toISOString()
    commit()
    render()
  }
  function stop() {
    getState().timerEndsAt = null
    commit()
    render()
  }
  function toggle() {
    open = !open
    render()
  }

  function setup() {
    const { restSeconds } = getState()
    const input = (label, value) => h('input', { 'aria-label': label, inputmode: 'numeric', maxlength: 2, value, onfocus: e => e.target.select() })
    const minutes = input('Minuten', Math.floor(restSeconds / 60)), seconds = input('Seconden', String(restSeconds % 60).padStart(2, '0'))
    askForm('Rusttijd', h('div', { class: 'row time' }, minutes, 'min', seconds, 'sec'), 'Start timer', () => {
      const total = parseDuration(minutes.value, seconds.value)
      if (!total) return 'Kies een tijd van 1 seconde tot 99 minuten.'
      start(total)
    })
  }

  function render() {
    clearInterval(ticking)
    const { active, timerEndsAt, restSeconds } = getState()
    bar.hidden = !active || !(timerEndsAt || (inTraining && open))
    const running = !!active && !!timerEndsAt && remainingSeconds(timerEndsAt, now()) > 0
    keepAwake(running)
    if (bar.hidden) return
    const round = (label, name, onclick, kind) => h('button', { class: `round ${kind}`, 'aria-label': label, onclick }, icon(name))
    if (running) {
      const left = h('strong', { class: 'clock' }, clock(remainingSeconds(timerEndsAt, now())))
      bar.replaceChildren(round('Stop timer', 'stop', stop, 'primary'), left, h('span', { class: 'round' }))
      ticking = setInterval(() => {
        const seconds = remainingSeconds(timerEndsAt, now())
        left.textContent = clock(seconds)
        if (seconds) return
        // Coming back long after the end needs no sound any more.
        if (Date.now() - Date.parse(timerEndsAt) < 3000) beep()
        render()
      }, 250)
    } else if (timerEndsAt) {
      bar.replaceChildren(round('Opnieuw', 'play', () => start(restSeconds), 'primary'), h('strong', { class: 'over', role: 'status' }, 'Rust voorbij'), round('Sluiten', 'close', stop, 'light'))
    } else {
      bar.replaceChildren(round('Timer starten', 'play', () => start(restSeconds), 'primary'),
        h('button', { class: 'clock', 'aria-label': `Rusttijd ${clock(restSeconds)} wijzigen`, onclick: setup }, clock(restSeconds)),
        round('Timer verbergen', 'close', toggle, 'light'))
    }
  }

  // iOS only allows sound after a tap, and again after a reload or a visit to another app.
  document.addEventListener('click', () => {
    if (!getState().timerEndsAt || !window.AudioContext) return
    audio ??= new AudioContext()
    if (audio.state !== 'running') audio.resume()
  })
  document.addEventListener('visibilitychange', () => { if (!document.hidden && getState().timerEndsAt) render() })
  return { toggle, render: training => { inTraining = training; render() } }
}

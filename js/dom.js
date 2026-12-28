// h('button', { class: 'x', onclick: fn }, 'text', node). Text always becomes a text node, never HTML.
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag)
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value)
    else if (value === true) el.setAttribute(key, '')
    else if (value !== false && value != null) el.setAttribute(key, value)
  }
  el.append(...children.flat().filter(c => c != null && c !== false))
  return el
}

const SHAPES = {
  log: '<path fill="currentColor" stroke="none" d="M6 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M20.5 6v13"/><path class="cut" d="M7.5 8h7M7.5 12h7M7.5 16h4"/>',
  routines: '<rect x="4" y="9" width="16" height="13" rx="2.5" fill="currentColor" stroke="none"/><path d="M6 6h12M8 3h8"/>',
  stats: '<g fill="currentColor" stroke="none"><rect x="2" y="12" width="5.5" height="9" rx="1.5"/><rect x="9.25" y="8" width="5.5" height="13" rx="1.5"/><rect x="16.5" y="4" width="5.5" height="17" rx="1.5"/></g>',
  profile: '<g fill="currentColor" stroke="none"><circle cx="12" cy="7.5" r="4.5"/><path d="M3 21c0-5 4-7 9-7s9 2 9 7z"/></g>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  down: '<path d="M5 9l7 7 7-7"/>',
  more: '<g fill="currentColor" stroke="none"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></g>',
  clock: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4h-3M3 6l3-3M21 6l-3-3"/>',
  play: '<path fill="currentColor" d="M8 6l10 6-10 6z"/>',
  stop: '<rect x="7" y="7" width="10" height="10" fill="currentColor"/>',
  close: '<path d="M7 7l10 10M17 7L7 17"/>',
  check: '<path d="M5 12.5l5 5 9-11"/>',
}
export function icon(name) {
  const el = h('span', { class: `icon ${name}`, 'aria-hidden': 'true' })
  el.innerHTML = `<svg viewBox="0 0 24 24">${SHAPES[name]}</svg>`
  return el
}

const dialog = document.querySelector('dialog')
// Resolves with the value of the button that closed the dialog, or '' when it was dismissed.
function open(kind, ...content) {
  return new Promise(resolve => {
    dialog.className = kind
    dialog.replaceChildren(...content)
    dialog.returnValue = ''
    dialog.addEventListener('close', () => resolve(dialog.returnValue), { once: true })
    dialog.showModal()
  })
}
const cancel = () => h('button', { type: 'button', onclick: () => dialog.close('') }, 'Annuleren')

export const ask = async (question, okLabel) => await open('', h('form', { method: 'dialog' },
  h('p', {}, question),
  h('div', { class: 'row' }, cancel(), h('button', { value: 'ok', class: 'primary' }, okLabel)))) === 'ok'

// submit gets the form fields and returns an error text, or nothing when it is done.
export function askForm(question, fields, okLabel, submit) {
  const error = h('p', { class: 'error', role: 'alert' })
  return open('', h('form', { onsubmit: event => {
    event.preventDefault()
    const problem = submit(event.target.elements)
    if (problem) error.textContent = problem
    else dialog.close('ok')
  } }, h('h2', {}, question), fields, error, h('div', { class: 'row' }, cancel(), h('button', { class: 'primary' }, okLabel))))
}

// options: [label, action, isDanger]
export async function menu(label, options) {
  const chosen = await open('menu', h('form', { method: 'dialog', 'aria-label': label },
    options.map(([text, , danger], i) => h('button', { value: i, class: danger && 'danger' }, text)), cancel()))
  if (chosen !== '') options[chosen][1]()
}

export const formatDate = iso => new Date(iso).toLocaleDateString('nl-BE', { day: 'numeric', month: 'short', year: 'numeric' })

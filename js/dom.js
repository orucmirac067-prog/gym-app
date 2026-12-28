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

const dialog = document.querySelector('dialog')
export function ask(question, okLabel) {
  return new Promise(resolve => {
    dialog.replaceChildren(h('form', { method: 'dialog' },
      h('p', {}, question),
      h('div', { class: 'row' },
        h('button', { value: '' }, 'Annuleren'),
        h('button', { value: 'ok', class: 'primary' }, okLabel))))
    dialog.returnValue = ''
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'ok'), { once: true })
    dialog.showModal()
  })
}

export const formatDate = iso => new Date(iso).toLocaleDateString('nl-BE', { day: 'numeric', month: 'short', year: 'numeric' })

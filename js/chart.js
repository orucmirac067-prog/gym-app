import { formatKg } from './logic.js'
import { h, formatDate } from './dom.js'

const W = 360, H = 200, LEFT = 44, RIGHT = 14, TOP = 14, BOTTOM = 28

function svg(tag, props, ...children) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag)
  for (const [key, value] of Object.entries(props)) el.setAttribute(key, value)
  el.append(...children)
  return el
}

export function chart({ unit, points }) {
  const show = p => `${formatKg(p.value)} ${unit}`
  const values = points.map(p => p.value), times = points.map(p => Date.parse(p.date))
  const min = Math.min(...values), max = Math.max(...values)
  const from = times[0], span = times.at(-1) - from
  const x = t => (span ? LEFT + (t - from) / span * (W - LEFT - RIGHT) : (LEFT + W - RIGHT) / 2)
  const y = v => (max > min ? TOP + (max - v) / (max - min) * (H - TOP - BOTTOM) : (TOP + H - BOTTOM) / 2)
  const spots = points.map((p, i) => ({ ...p, x: x(times[i]), y: y(p.value) }))
  const label = (tx, ty, anchor, content) => svg('text', { x: tx, y: ty, 'text-anchor': anchor }, content)

  const cursor = svg('circle', { r: 7, class: 'cursor', cx: spots.at(-1).x, cy: spots.at(-1).y })
  const readout = h('p', { class: 'readout' })
  function select(spot) {
    cursor.setAttribute('cx', spot.x)
    cursor.setAttribute('cy', spot.y)
    readout.replaceChildren(h('strong', {}, show(spot)), ` op ${formatDate(spot.date)}`)
  }
  select(spots.at(-1))

  const plot = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img',
    'aria-label': `Van ${show(points[0])} op ${formatDate(points[0].date)} naar ${show(points.at(-1))} op ${formatDate(points.at(-1).date)}` },
    ...(max > min ? [max, min] : [max]).flatMap(v => [
      svg('line', { x1: LEFT, x2: W - RIGHT, y1: y(v), y2: y(v), class: 'grid' }),
      label(LEFT - 8, y(v) + 4, 'end', formatKg(v))]),
    ...(span ? [label(LEFT, H - 6, 'start', formatDate(points[0].date)), label(W - RIGHT, H - 6, 'end', formatDate(points.at(-1).date))]
      : [label(x(from), H - 6, 'middle', formatDate(points[0].date))]),
    svg('polyline', { points: spots.map(s => `${s.x},${s.y}`).join(' '), class: 'line' }),
    ...spots.map(s => svg('circle', { cx: s.x, cy: s.y, r: spots.length > 30 ? 2 : 4, class: 'point' })),
    cursor)
  const nearest = event => {
    const box = plot.getBoundingClientRect(), px = (event.clientX - box.left) / box.width * W
    select(spots.reduce((a, b) => (Math.abs(b.x - px) < Math.abs(a.x - px) ? b : a)))
  }
  plot.addEventListener('pointerdown', nearest)
  plot.addEventListener('pointermove', nearest)
  return h('div', { class: 'chart' }, readout, plot)
}

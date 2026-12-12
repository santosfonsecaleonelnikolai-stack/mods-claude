// Los dibujos del panel: las tarjetas, Clawd con su ropita, y quién es quién.
// Sin nada del motor, así también sirven para hacer las imágenes del README (docs/generar.mjs).
import type { Card } from '../types'

export const HUES = ['#d97757', '#b5d334', '#9b8cff', '#5b9cff', '#ff79c6', '#2dd4bf', '#f5c542', '#ff8c42']
export const FAILED = '#ff5555'
export const RUNNING_EDGE = '#d97757'
export const DONE_EDGE = '#4ade80'
export const CLAWD = '#d97757'
export const EMPTY = '#3b3f51'
export const DIM = '#6272a4'

// The drawings, in CSS pixels: as wide as the pane's body, within these bounds.
const MIN_W = 240
const MAX_W = 460
const PX_PER_COLUMN = 7.5
const CARD_H = 64
const GAP = 8
const PAD = 10
const HEAD = 30
const FONT = `font-family="system-ui,-apple-system,'Segoe UI',sans-serif"`
const STYLE =
  '<style>.t{fill:#f2f2f2}.d{fill:#9a9a9a}.c{fill:rgba(255,255,255,.035);stroke:rgba(255,255,255,.08)}.k{fill:rgba(255,255,255,.1)}' +
  '@media (prefers-color-scheme: light){.t{fill:#1a1a1a}.d{fill:#6b6b6b}.c{fill:rgba(0,0,0,.03);stroke:rgba(0,0,0,.1)}.k{fill:rgba(0,0,0,.1)}}</style>'

export function stepsOf(c: Card) {
  const plan = c.plan ?? []
  if (plan.length === 0) return null
  return { done: plan.filter(s => s.status === 'completed').length, total: plan.length, now: plan.find(s => s.status === 'in_progress')?.text ?? '' }
}

export function progressText(c: Card) {
  const s = stepsOf(c)
  if (c.status === 'done') return `${s ? `${s.total}/${s.total} · ` : ''}Hecho`
  if (c.status === 'failed') return `${s ? `${s.done}/${s.total} · ` : ''}Falló`
  return s ? `${s.done}/${s.total} · ${s.now || c.last}` : c.last
}

export function meta(c: Card) {
  return [c.type, prettyModel(c.model), `${c.tools} herramientas`, c.tokens > 0 ? short(c.tokens) : '', characterFor(c).name].filter(Boolean).join(' · ')
}

export function describe(c: Card) {
  return `${c.name} (${characterFor(c).name}): ${c.type}, ${prettyModel(c.model)}, ${progressText(c)}`
}

export function hueOf(c: Card) {
  return c.status === 'failed' ? FAILED : HUES[c.hue % HUES.length]!
}

// The bar's runs as shares of its length: filled then empty for a known share, a sweep for an
// agent with no task list.
export function barShares(c: Card, t: number): { from: number; to: number }[] {
  if (c.status !== 'running') return [{ from: 0, to: 1 }]
  const s = stepsOf(c)
  if (s) return s.done > 0 ? [{ from: 0, to: s.done / s.total }] : []
  const run = 0.25
  const head = ((((t - c.startedAt) / 1000) % 5) / 5) * (1 + run)
  return [{ from: Math.max(0, head - run), to: Math.min(1, head) }]
}
// The two figures on top, each in a box of its own.
// The pane's body in CSS pixels, from its width in cells.
export function drawnWidth(columns: number) {
  return Math.round(Math.min(MAX_W, Math.max(MIN_W, columns * PX_PER_COLUMN)))
}

export function statsSvg(cost: string, tokens: string, W: number) {
  const half = W / 2 - 4
  const box = (x: number, label: string, value: string) =>
    `<rect x="${x + 0.5}" y="0.5" width="${half}" height="45" rx="8" class="c"/>` +
    `<text x="${x + 12}" y="17" font-size="11" class="d">${esc(label)}</text>` +
    `<text x="${x + 12}" y="37" font-size="16" font-weight="600" class="t">${esc(value)}</text>`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="46" viewBox="0 0 ${W} 46" ${FONT}>${STYLE}${box(0, 'Costo', cost)}${box(W / 2 + 3, 'Tokens', tokens)}</svg>`
}

// A framed group of cards under its title; just the title when it holds none.
export function sectionSvg(title: string, edge: string, list: Card[], t: number, W: number) {
  const h = list.length === 0 ? HEAD + 2 : HEAD + list.length * (CARD_H + GAP) - GAP + PAD
  const body = list.map((c, i) => cardSvg(c, PAD, HEAD + i * (CARD_H + GAP), W - 2 * PAD, t)).join('')
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${h}" viewBox="0 0 ${W} ${h}" ${FONT}>${STYLE}` +
    `<rect x="1" y="1" width="${W - 2}" height="${h - 2}" rx="10" fill="none" stroke="${edge}" stroke-width="1.5"/>` +
    `<text x="14" y="20" font-size="12" font-weight="600" class="t">${esc(title)}</text>${body}</svg>`
  )
}

function cardSvg(c: Card, x: number, y: number, w: number, t: number) {
  const hue = hueOf(c)
  const who = characterFor(c)
  const left = 54
  const room = w - left - 10 // the text's width, up to the card's right padding
  const barW = room
  const time = elapsed(c, t)
  // Each line clipped to its room, at about 7.4 px a character in 13 px bold, 6 in 11 px, 5.3 in 10 px.
  const nameChars = Math.max(6, Math.floor((room - time.length * 6 - 8) / 7.4))
  const metaChars = Math.max(10, Math.floor(room / 6))
  const typeText = clip(c.type, Math.min(18, Math.floor(metaChars / 2)))
  const rest = clip([prettyModel(c.model), `${c.tools} herr.`, c.tokens > 0 ? short(c.tokens) : ''].filter(Boolean).join(' · '), metaChars - typeText.length - 1)
  const role = clip(who.name, Math.max(6, Math.floor(room / 2 / 5.3)))
  const progressChars = Math.max(6, Math.floor((room - role.length * 5.3 - 8) / 6))
  const fills = barShares(c, t)
    .filter(s => s.to > s.from)
    .map(s => `<rect x="${left + s.from * barW}" y="54" width="${(s.to - s.from) * barW}" height="4" rx="2" fill="${hue}"/>`)
    .join('')
  return (
    `<g transform="translate(${x},${y})">` +
    `<rect x="0.5" y="0.5" width="${w - 1}" height="${CARD_H - 1}" rx="8" class="c"/>` +
    `<g transform="translate(6,11) scale(1.1)">${clawd(who.index, hue)}</g>` +
    `<text x="${left}" y="19" font-size="13" font-weight="600" class="t">${esc(clip(c.name, nameChars))}</text>` +
    `<text x="${w - 10}" y="19" font-size="11" text-anchor="end" class="d">${esc(time)}</text>` +
    `<text x="${left}" y="34" font-size="11"><tspan fill="${hue}">${esc(typeText)}</tspan><tspan class="d"> ${esc(rest)}</tspan></text>` +
    `<text x="${left}" y="48" font-size="11" class="d">${esc(clip(progressText(c), progressChars))}</text>` +
    `<text x="${w - 10}" y="48" font-size="10" font-style="italic" text-anchor="end" fill="${hue}">${esc(role)}</text>` +
    `<rect x="${left}" y="54" width="${barW}" height="4" rx="2" class="k"/>${fills}</g>`
  )
}

// Clawd in pixels, 40 × 36, in outfit `n`: what it wears behind (a cape), the body as Claude
// Code's banner draws it, then what it wears in front.
export function clawd(n: number, hue: string) {
  const o = OUTFITS[n % OUTFITS.length]!
  // Whole blocks rather than rows, so no seam shows between them; the eyes go on top.
  const body =
    px(8, 14, 24, 16.5, CLAWD) +
    px(4, 22, 32, 4, CLAWD) +
    px(10, 29.5, 2, 4.5, CLAWD) + px(14, 29.5, 2, 4.5, CLAWD) + px(24, 29.5, 2, 4.5, CLAWD) + px(28, 29.5, 2, 4.5, CLAWD) +
    px(12, 18, 2, 4, '#1b1b1b') + px(26, 18, 2, 4, '#1b1b1b')
  return `${o.back?.(hue) ?? ''}<g shape-rendering="crispEdges">${body}</g>${o.front(hue)}`
}

type Outfit = { name: string; back?: (hue: string) => string; front: (hue: string) => string }

const px = (x: number, y: number, w: number, h: number, fill: string, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"${extra}/>`
const dot = (cx: number, cy: number, r: number, fill: string, extra = '') => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"${extra}/>`
const poly = (points: string, fill: string, extra = '') => `<polygon points="${points}" fill="${fill}"${extra}/>`
const line = (d: string, stroke: string, width: number) => `<path d="${d}" stroke="${stroke}" stroke-width="${width}" fill="none" stroke-linecap="round"/>`
// A five-pointed star of radius r around (cx, cy).
const star = (cx: number, cy: number, r: number, fill: string) =>
  poly(
    Array.from({ length: 10 }, (_, i) => {
      const a = -Math.PI / 2 + (i * Math.PI) / 5
      const d = i % 2 === 0 ? r : r * 0.45
      return `${(cx + d * Math.cos(a)).toFixed(1)},${(cy + d * Math.sin(a)).toFixed(1)}`
    }).join(' '),
    fill,
  )
// A cape behind the body, from the shoulders to the ground.
const cape = (fill: string) => `<path d="M10 16 L30 16 L35.5 35 Q30.5 33 25.5 35 Q20 33 14.5 35 Q9.5 33 4.5 35 Z" fill="${fill}"/>`
// A mask over the eyes that keeps them showing.
const mask = (fill: string) => px(8.5, 16.5, 23, 6, fill, ' rx="2"') + px(11, 17.5, 4, 3, '#ffffff') + px(25, 17.5, 4, 3, '#ffffff') + px(12.2, 18, 1.8, 2.4, '#111111') + px(26.2, 18, 1.8, 2.4, '#111111')

// In turns: an everyday outfit, a trade, a hero, so agents spawned together look different.
const OUTFITS: Outfit[] = [
  { name: 'corona', front: () => poly('10,14 10,5 15,9 20,2 25,9 30,5 30,14', '#f5c542') + dot(20, 10, 1.6, '#ff5555') + dot(14, 11, 1.2, '#5b9cff') + dot(26, 11, 1.2, '#5b9cff') },
  {
    name: 'chef',
    front: () => px(10, 8, 20, 6.5, '#ffffff', ' rx="1"') + dot(13, 6, 4, '#ffffff') + dot(20, 4, 5, '#ffffff') + dot(27, 6, 4, '#ffffff') + px(10, 11.5, 20, 1, '#dcdcdc') + px(16, 26, 8, 3, '#e74c3c', ' rx="1"'),
  },
  {
    name: 'superhéroe',
    back: () => cape('#e74c3c'),
    front: () => mask('#1f3a93') + star(20, 25.5, 3.6, '#f5c542'),
  },
  { name: 'gorra', front: hue => px(9, 7, 22, 8, hue, ' rx="4"') + px(26, 12, 12, 3, hue, ' rx="1" opacity=".75"') + dot(20, 7.5, 1.5, '#ffffff') },
  {
    name: 'doctor',
    front: () =>
      px(8, 11, 24, 2.2, '#e8e8e8') + dot(20, 10.5, 3.6, '#cfd8dc', ' stroke="#90a4ae" stroke-width="1"') + dot(20, 10.5, 1.2, '#90a4ae') +
      line('M14 26 Q14 33 20 33 Q26 33 26 26', '#2c3e50', 1.3) + dot(20, 33.5, 1.8, '#95a5a6'),
  },
  {
    name: 'héroe nocturno',
    back: () => cape('#2c2c3a'),
    front: () =>
      px(8, 11, 24, 10, '#2c2c3a', ' rx="2"') + poly('9,12 11,4 14,12', '#2c2c3a') + poly('26,12 29,4 31,12', '#2c2c3a') +
      px(11, 17, 4, 2.6, '#ffffff') + px(25, 17, 4, 2.6, '#ffffff') + `<ellipse cx="20" cy="25" rx="4.5" ry="2.2" fill="#f5c542"/>`,
  },
  { name: 'sombrero de copa', front: () => px(5, 11, 30, 3, '#5b5f7a') + px(11, 1, 18, 11, '#5b5f7a') + px(11, 1, 18, 1.5, '#7d82a3') + px(11, 8, 18, 2.5, '#c0392b') },
  {
    name: 'bombero',
    front: () => px(9, 5, 22, 10, '#e74c3c', ' rx="6"') + px(4, 12, 32, 3, '#c0392b', ' rx="1"') + px(19, 4, 2, 9, '#c0392b') + dot(20, 9.5, 2.4, '#f5c542'),
  },
  {
    name: 'héroe del rayo',
    back: () => cape('#c0392b'),
    front: () => mask('#c0392b') + poly('22,21 16.5,26 20,26 17.5,31 24,25 20.5,25 23,21', '#f5c542'),
  },
  { name: 'gorro de lana', front: hue => px(9, 5, 22, 10, hue, ' rx="5"') + px(8, 11, 24, 4, '#ffffff', ' rx="1" opacity=".4"') + dot(20, 4, 3, '#ffffff') },
  {
    name: 'policía',
    front: () => px(9, 6, 22, 8, '#1f3a93', ' rx="2"') + px(7, 12, 26, 3, '#111111', ' rx="1"') + dot(20, 9.5, 2.2, '#f5c542') + star(20, 25.5, 2.6, '#f5c542'),
  },
  {
    name: 'héroe de armadura',
    front: () =>
      px(7, 11, 26, 13, '#c0392b', ' rx="3"') + px(10, 14.5, 20, 8, '#f5c542', ' rx="2"') +
      px(11.5, 17, 5, 1.6, '#9be7ff') + px(23.5, 17, 5, 1.6, '#9be7ff') + dot(20, 27, 2.2, '#9be7ff', ' stroke="#ffffff" stroke-width=".6"'),
  },
  { name: 'gorro de mago', front: () => poly('7,15 20,0 33,15', '#6d5bd0') + px(6, 13, 28, 2, '#5546b0') + dot(17, 8, 1.2, '#f5c542') + dot(23, 11, 1, '#f5c542') },
  {
    name: 'astronauta',
    front: () =>
      dot(20, 21, 17, 'rgba(170,215,255,.22)', ' stroke="#e8e8e8" stroke-width="2"') + px(19, 0, 2, 4, '#cfcfcf') + dot(20, 0.8, 1.6, '#ff5555') +
      `<path d="M9 13 Q12 8 17 8" stroke="#ffffff" stroke-width="1.4" fill="none" opacity=".8"/>`,
  },
  {
    name: 'capitana',
    back: () => cape('#1f3a93'),
    front: () => poly('9,14 20,9 31,14 31,15.5 9,15.5', '#f5c542') + star(20, 12.5, 2.4, '#e74c3c') + px(8, 23, 4, 3, '#f5c542') + px(28, 23, 4, 3, '#f5c542') + px(8, 26, 24, 2.2, '#f5c542'),
  },
  { name: 'moño', front: () => poly('28,9 22,4 22,14', '#ff79c6') + poly('28,9 34,4 34,14', '#ff79c6') + px(26.5, 7.5, 3, 3, '#e0559f') },
  {
    name: 'pirata',
    front: () =>
      poly('3,14 8,5 20,9 32,5 37,14', '#3b2a1a') + dot(20, 10, 2, '#ffffff') + px(18.8, 11.5, 2.4, 1, '#ffffff') +
      px(8, 16, 24, 1.1, '#111111') + px(24.5, 17, 5, 5, '#111111', ' rx="1"'),
  },
  {
    name: 'héroe verde',
    back: () => cape('#27ae60'),
    front: () => mask('#1e8449') + dot(20, 25.5, 3.8, '#f5c542') + star(20, 25.5, 2.6, '#1e8449'),
  },
  { name: 'casco de obra', front: () => px(9, 5, 22, 10, '#f5c542', ' rx="6"') + px(6, 12, 28, 3, '#e0b030', ' rx="1"') + px(19, 4, 2, 9, '#e0b030') },
  {
    name: 'detective',
    front: () =>
      px(6, 12, 28, 2.6, '#7a5230', ' rx="1"') + px(11, 4, 18, 9, '#8b5e34', ' rx="3"') + px(11, 9.5, 18, 2, '#3b2614') +
      dot(36, 25, 3.4, 'rgba(200,230,255,.45)', ' stroke="#555555" stroke-width="1.3"') + line('M33.6 27.4 L30.5 31', '#555555', 1.6),
  },
  {
    name: 'héroe veloz',
    front: () =>
      px(8, 10, 24, 12, '#e74c3c', ' rx="3"') + poly('8,14 2,10 8,18', '#f5c542') + poly('32,14 38,10 32,18', '#f5c542') +
      px(11, 17, 4, 2.6, '#ffffff') + px(25, 17, 4, 2.6, '#ffffff') + px(12.2, 17.3, 1.8, 2, '#111111') + px(26.2, 17.3, 1.8, 2, '#111111') +
      poly('21,21 17.5,25.5 20,25.5 18.5,29.5 23,24.5 20.5,24.5 22,21', '#f5c542') + line('M36 29 L39 29 M35 32 L39 32', '#f5c542', 1),
  },
  { name: 'audífonos', front: hue => line('M8 18 Q8 4 20 4 Q32 4 32 18', '#3a3a3a', 2.5) + px(3, 15, 6, 9, hue, ' rx="2"') + px(31, 15, 6, 9, hue, ' rx="2"') },
  {
    name: 'repartidor de agua',
    front: () =>
      px(9, 7, 22, 8, '#2980b9', ' rx="4"') + px(26, 12, 12, 3, '#1f6391', ' rx="1"') + dot(20, 9.5, 1.6, '#ffffff') +
      px(31, 17, 8, 14, '#5bb6ff', ' rx="2" opacity=".9"') + px(33.5, 14, 3, 3.5, '#3a8fd6') + px(31, 21, 8, 1.2, '#ffffff', ' opacity=".6"'),
  },
  {
    name: 'héroe del escudo',
    front: () =>
      px(9, 6, 22, 9, '#1f3a93', ' rx="4"') + poly('9,9 6,5 9,12', '#ffffff') + poly('31,9 34,5 31,12', '#ffffff') + star(20, 10, 2.2, '#ffffff') +
      dot(34, 26, 6.2, '#e74c3c') + dot(34, 26, 4.5, '#ffffff') + dot(34, 26, 3, '#1f3a93') + star(34, 26, 2.2, '#ffffff'),
  },
  { name: 'lentes', front: () => px(10, 17, 6, 6, 'rgba(255,255,255,.25)', ' stroke="#1b1b1b" stroke-width="1.2"') + px(24, 17, 6, 6, 'rgba(255,255,255,.25)', ' stroke="#1b1b1b" stroke-width="1.2"') + px(16, 19, 8, 1.2, '#1b1b1b') },
  {
    name: 'científico',
    front: () =>
      px(8, 11.5, 24, 1.6, '#333333') + px(10, 9.5, 8, 5, '#5b9cff', ' rx="2" opacity=".9"') + px(22, 9.5, 8, 5, '#5b9cff', ' rx="2" opacity=".9"') +
      poly('8,26 15,26 11.5,31', '#ffffff') + poly('25,26 32,26 28.5,31', '#ffffff') + poly('35,18 37.5,18 39.5,26 33,26', '#2dd4bf') + px(35, 16.5, 2.5, 1.5, '#cfcfcf'),
  },
  {
    name: 'ninja',
    front: () =>
      px(7, 8, 26, 9, '#23232e', ' rx="3"') + px(7, 21, 26, 4, '#23232e') + px(7, 16.5, 26, 1, '#23232e') +
      px(10.5, 17.5, 5, 3.5, '#f2d0b8') + px(24.5, 17.5, 5, 3.5, '#f2d0b8') + px(12, 18, 2, 2.6, '#111111') + px(26, 18, 2, 2.6, '#111111') +
      px(7, 11, 26, 2, '#c0392b') + poly('33,11 39,8 38,13', '#c0392b'),
  },
  { name: 'bufanda', front: hue => px(7, 25, 26, 4, hue, ' rx="1"') + px(25, 27, 5, 8, hue) + px(25, 31, 5, 1.2, '#ffffff', ' opacity=".5"') },
  {
    name: 'vaquero',
    front: () =>
      `<path d="M2 12 Q20 17 38 12 L38 14.5 Q20 19.5 2 14.5 Z" fill="#a0703c"/>` + px(12, 3, 16, 10, '#b07d45', ' rx="3"') + px(19, 3, 2, 3, '#8a5f30') +
      px(12, 10, 16, 2, '#5a3a1a') + poly('12,25 28,25 20,31', '#e74c3c'),
  },
  {
    name: 'héroe místico',
    back: () => cape('#6d5bd0'),
    front: () => mask('#6d5bd0') + dot(20, 25.5, 3.4, '#f5c542') + dot(20, 25.5, 1.6, '#6d5bd0') + dot(20, 12.5, 1.6, '#2dd4bf'),
  },
  { name: 'corbata', front: () => poly('18,22 22,22 21,25 19,25', '#c0392b') + poly('19,25 21,25 23,31 20,34 17,31', '#c0392b') },
  {
    name: 'graduado',
    front: () =>
      px(12, 9, 16, 5, '#2c3e50') + poly('3,8 20,2 37,8 20,13', '#34495e', ' stroke="#5d6d7e" stroke-width=".6"') +
      dot(20, 7.5, 1, '#f5c542') + line('M20 7.5 L33 9.5 L33 15', '#f5c542', 0.9) + dot(33, 16, 1.4, '#f5c542'),
  },
  {
    name: 'pintor',
    front: () =>
      `<ellipse cx="19" cy="11.5" rx="12" ry="4" fill="#c0392b"/>` + px(18.5, 6, 2, 2.5, '#c0392b') +
      dot(14, 27, 1.3, '#5b9cff') + dot(25, 25, 1.3, '#f5c542') + dot(21, 28.5, 1.1, '#2dd4bf') + line('M35 30 L38.5 19', '#a0703c', 1.4) + dot(38.6, 18.6, 1.4, '#ff79c6'),
  },
  {
    name: 'granjero',
    front: () => `<ellipse cx="20" cy="12.5" rx="16" ry="3" fill="#e5c07b"/>` + px(13, 5, 14, 8, '#e5c07b', ' rx="3"') + px(13, 10, 14, 2, '#c0392b') + line('M28 24 L35 21', '#e5c07b', 1),
  },
  { name: 'diadema de flores', front: () => px(8, 12, 24, 2, '#2dd4bf') + dot(12, 12, 2.2, '#ff79c6') + dot(20, 11, 2.4, '#f5c542') + dot(28, 12, 2.2, '#9b8cff') },
  {
    name: 'químico de laboratorio',
    front: () =>
      px(8, 22, 24, 8.5, '#f1c40f') + px(4, 22, 4, 4, '#f1c40f') + px(32, 22, 4, 4, '#f1c40f') + px(7, 9, 26, 13, '#f1c40f', ' rx="5"') +
      px(10, 14.5, 20, 7, 'rgba(170,225,255,.55)', ' rx="1.5" stroke="#2d3436" stroke-width="1"') + px(12, 16.5, 2, 3.5, '#1b1b1b') + px(26, 16.5, 2, 3.5, '#1b1b1b') +
      px(15, 21, 10, 5, '#2d3436', ' rx="2"') + dot(13.5, 24, 2.6, '#636e72') + dot(26.5, 24, 2.6, '#636e72') + px(19.7, 26, 0.6, 4.5, '#c9a20c'),
  },
  {
    name: 'el profe de química',
    front: () =>
      px(6, 11.5, 28, 2.5, '#151515', ' rx="1" stroke="#4a4a4a" stroke-width=".6"') + px(11, 5, 18, 7.5, '#1d1d1d', ' rx="1" stroke="#4a4a4a" stroke-width=".6"') +
      px(11, 9.8, 18, 1.6, '#3a3a3a') + px(9.5, 16.5, 8, 4.5, '#111111', ' rx="1.5"') + px(22.5, 16.5, 8, 4.5, '#111111', ' rx="1.5"') +
      px(17.5, 17.5, 5, 1, '#111111') + px(11, 17.2, 2, 0.8, '#8a8a8a') + px(24, 17.2, 2, 0.8, '#8a8a8a') +
      px(15.5, 23.3, 9, 1.4, '#5a3a1a') + px(17, 24.5, 6, 3.5, '#5a3a1a', ' rx="1"'),
  },
  {
    name: 'jugador de battle royale',
    front: () =>
      px(8.5, 7, 23, 8.5, '#3498db', ' rx="4"') + px(11, 9, 18, 3, '#ff8c42', ' rx="1"') + dot(9, 13, 2, '#2c3e50') + dot(31, 13, 2, '#2c3e50') +
      line('M9 22 L30 30', '#2c3e50', 1.4) + line('M35 33 L37.5 19', '#8b5e34', 1.6) + `<path d="M32.5 21 Q36.5 16 39.5 20.5" stroke="#9b59b6" stroke-width="2.4" fill="none" stroke-linecap="round"/>`,
  },
  {
    name: 'llama de botín',
    front: () =>
      poly('10,10 12,0.5 15.5,9', '#9b59b6') + poly('24.5,9 28,0.5 30,10', '#9b59b6') + px(8, 6.5, 24, 9, '#9b59b6', ' rx="4"') +
      px(8, 10.5, 24, 1.5, '#f1c40f') + px(8, 13, 24, 1.5, '#2dd4bf') + px(11, 24, 18, 3, '#ff79c6', ' rx="1"') + dot(13, 27.5, 1, '#f1c40f') + dot(20, 27.5, 1, '#2dd4bf') + dot(27, 27.5, 1, '#f1c40f'),
  },
  {
    name: 'estilo codex',
    front: () =>
      dot(13, 11, 5, '#f5f5f5') + dot(20, 7.5, 6.5, '#f5f5f5') + dot(27, 11, 5, '#f5f5f5') + px(8, 10, 24, 5, '#f5f5f5', ' rx="2"') +
      px(12.5, 21.5, 15, 8, '#111111', ' rx="1.5" stroke="#f5f5f5" stroke-width=".8"') +
      `<text x="14.5" y="27.8" font-size="5.6" font-family="ui-monospace,Consolas,monospace" font-weight="700" fill="#f5f5f5">&gt;_</text>`,
  },
]

// Who works on what: the first rule whose words the agent's task names picks the cast, then
// its type's, then its model's. Within a cast the agents take turns, so two alike differ.
const RULES: [RegExp, string[]][] = [
  [/quimic|laborator|formula|heisenberg|breaking/, ['químico de laboratorio', 'el profe de química']],
  [/juego|game|fortnite|jugador|partida|battle|royale/, ['jugador de battle royale', 'llama de botín']],
  [/codex|terminal|consola|comando|script|bash|powershell|\bcli\b/, ['estilo codex', 'ninja']],
  [/revis|review|audit|segur|security|verific|valida|inspecc/, ['policía', 'héroe del escudo', 'héroe nocturno']],
  [/test|prueba|\bqa\b|experiment|benchmark|medir/, ['científico', 'químico de laboratorio', 'lentes']],
  [/arregl|\bfix|bug|error|debug|reparar|reparacion|falla|corrig/, ['bombero', 'casco de obra']],
  [/explor|busca|search|find|investig|rastre|localiz|encontr/, ['detective', 'astronauta']],
  [/plan|arquitect|estrateg|propuesta|roadmap|idea/, ['graduado', 'gorro de mago', 'sombrero de copa']],
  [/disen|design|\bui\b|\bux\b|html|css|web|visual|maquet|prototip|imagen/, ['pintor', 'moño', 'diadema de flores']],
  [/texto|redact|escrib|\bdocs?\b|copy|contenido|traduc|resum/, ['lentes', 'gorro de lana', 'bufanda']],
  [/dato|data|sql|excel|report|analiz|analisis|estadist|metric|csv|json/, ['científico', 'graduado']],
  [/deploy|despleg|servidor|server|hosting|subir|publica|nube|cloud/, ['astronauta', 'estilo codex']],
  [/ruta|entreg|agua|garraf|logist|chofer|reparto|flota|camion|cliente|pedido/, ['repartidor de agua', 'vaquero', 'granjero']],
  [/implement|codigo|\bcode|program|build|constru|refactor|feature|funcion/, ['estilo codex', 'héroe de armadura', 'ninja']],
  [/receta|comida|menu|cocina/, ['chef']],
  [/salud|medic|doctor|clinic|paciente/, ['doctor']],
  [/pago|factura|cobro|finanz|contab|precio|costo/, ['corbata', 'sombrero de copa']],
]
const BY_MODEL: [RegExp, string[]][] = [
  [/opus/, ['corona', 'capitana', 'héroe de armadura', 'superhéroe']],
  [/sonnet/, ['héroe del escudo', 'héroe del rayo', 'gorra', 'audífonos']],
  [/haiku/, ['héroe veloz', 'héroe verde', 'gorro de lana', 'bufanda']],
  [/fable/, ['gorro de mago', 'héroe místico', 'diadema de flores']],
]

// The character an agent gets, by its task, type or model; any of them in turn otherwise.
export function characterFor(c: Pick<Card, 'name' | 'type' | 'model' | 'hue'>) {
  const cast = castFor(c)
  const name = cast ? cast[c.hue % cast.length]! : OUTFITS[c.hue % OUTFITS.length]!.name
  return { index: Math.max(0, OUTFITS.findIndex(o => o.name === name)), name }
}

function castFor(c: Pick<Card, 'name' | 'type' | 'model'>) {
  for (const text of [c.name, c.type]) {
    const plain = fold(text)
    for (const [words, cast] of RULES) if (words.test(plain)) return cast
  }
  for (const [words, cast] of BY_MODEL) if (words.test(c.model)) return cast
  return null
}

// Lower case without accents, so 'Diseño' meets /disen/.
function fold(s: string) {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
}

export const CHARACTERS = OUTFITS.map(o => o.name)
export const CASTS = [...RULES, ...BY_MODEL].flatMap(([, cast]) => cast)

function esc(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function clip(s: string, n: number) {
  const chars = [...s]
  return chars.length > n ? `${chars.slice(0, n - 1).join('')}…` : s
}

// 'claude-opus-5-5' → 'Opus 5.5'; anything else as it came.
export function prettyModel(id: string) {
  const m = /claude-([a-z]+)-(\d+)(?:-(\d+))?/.exec(id)
  if (!m) return id
  const name = m[1]!.charAt(0).toUpperCase() + m[1]!.slice(1)
  return m[3] ? `${name} ${m[2]}.${m[3]}` : `${name} ${m[2]}`
}

export function elapsed(c: Card, t: number) {
  const s = Math.max(0, Math.round(((c.endedAt ?? t) - c.startedAt) / 1000))
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m${String(s % 60).padStart(2, '0')}s`
}

export function short(n: number) {
  if (n >= 1_000_000) return `${+(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${Math.round(n / 1_000)}k`
  return String(n)
}

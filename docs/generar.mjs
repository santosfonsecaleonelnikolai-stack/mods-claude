// Hace las imágenes del README con los mismos dibujos que usan los mods.
// Uso (Node 23.6 o más nuevo, que lee TypeScript):  node docs/generar.mjs
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { clawdSvg } from '../linea-uso/hooks/clawd.ts'
import { sectionSvg, statsSvg, DONE_EDGE, RUNNING_EDGE } from '../panel-agentes/hooks/dibujos.ts'

const here = dirname(fileURLToPath(import.meta.url))
const save = (name, svg) => (writeFileSync(join(here, name), svg), console.log('docs/' + name))
const BG = '#262624' // el fondo oscuro de la app
const FONT = `font-family="system-ui,-apple-system,'Segoe UI',sans-serif"`
// Las imágenes van sobre fondo oscuro siempre: sin la regla del tema claro.
const dark = svg => svg.replace(/@media \(prefers-color-scheme: light\)\{.*?\}\}/g, '')
const inner = svg => dark(svg).replace(/^<svg /, '<svg ')
const big = (svg, w, h) => svg.replace(/width="\d+" height="\d+"/, `width="${w}" height="${h}"`)

// 1. Clawd en sus tres ánimos.
for (const mood of ['trabajando', 'despierto', 'durmiendo']) save(`clawd-${mood}.svg`, big(clawdSvg(mood), 180, 120))

// 2. La línea de uso, como se ve sobre el prompt: textos y barras puestos uno tras otro.
const RAMP = ['#50fa7b', '#a6e22e', '#e6db74', '#ffb86c', '#ff8c42', '#ff5555']
const EMPTY = '#4b5068'
const SEP = '#6272a4'
const CH = 8.6 // ancho de una letra de 15 px en letra monoespaciada, más o menos
let x = 84
const bits = []
const text = (s, fill, bold = false) => {
  bits.push(`<text x="${x.toFixed(1)}" y="33" fill="${fill}"${bold ? ' font-weight="700"' : ''} xml:space="preserve">${s}</text>`)
  x += [...s].length * CH
}
const bar = pct => {
  const filled = Math.max(1, Math.round((pct / 100) * 6))
  for (let i = 0; i < 6; i++) bits.push(`<rect x="${(x + i * 9).toFixed(1)}" y="23" width="7" height="11" rx="2" fill="${i < filled ? RAMP[i] : EMPTY}"/>`)
  x += 6 * 9 + CH * 0.6
}
const part = (label, hue, pct, note) => {
  text(label + ' ', hue)
  bar(pct)
  text(`${pct}%`, pct >= 75 ? '#ffb86c' : hue, true)
  if (note) text(' ' + note, SEP)
}
const dot = () => text('  ·  ', SEP)
part('5h', '#ff79c6', 52, '↻2h10'); dot(); part('7d', '#bd93f9', 20); dot(); part('ctx', '#8be9fd', 31); dot()
text('$1.31', '#f1fa8c', true); dot(); text('caché 4:32', '#7aa2f7', true)
const W = Math.ceil(x + 20)
save(
  'linea-uso.svg',
  `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="56" viewBox="0 0 ${W} 56">` +
    `<rect width="${W}" height="56" rx="10" fill="${BG}"/>` +
    `<svg x="12" y="6" width="66" height="44" viewBox="0 0 60 40">${clawdSvg('trabajando').replace(/^<svg[^>]*>|<\/svg>$/g, '')}</svg>` +
    `<g font-size="15" font-family="ui-monospace,'Cascadia Mono',Consolas,'DejaVu Sans Mono',monospace">${bits.join('')}</g></svg>`,
)

// 3. El panel de agentes con unos agentes de ejemplo.
const t = 100_000
const card = (o, i) => ({ id: `a${i}`, tools: 0, tokens: 0, plan: null, last: 'Leyendo', status: 'running', startedAt: t - 40_000, hue: i, ...o })
const steps = (done, total, now) =>
  Array.from({ length: total }, (_, i) => ({ text: i === done ? now : `paso ${i + 1}`, status: i < done ? 'completed' : i === done ? 'in_progress' : 'pending' }))
const running = [
  card({ name: 'Revisión de seguridad del login', type: 'general-purpose', model: 'claude-opus-5-5', tools: 14, tokens: 48_000, plan: steps(2, 4, 'Revisando las sesiones') }, 0),
  card({ name: 'Buscar archivos de mapas', type: 'Explore', model: 'claude-haiku-5-5', tools: 9, tokens: 21_000, startedAt: t - 12_000 }, 1),
  card({ name: 'Diseño de la portada', type: 'general-purpose', model: 'claude-sonnet-5-5', tools: 6, tokens: 15_000, plan: steps(1, 3, 'Dibujando el boceto') }, 2),
]
const done = [
  card({ name: 'Arreglar el error del inventario', type: 'general-purpose', model: 'claude-sonnet-5-5', tools: 22, tokens: 67_000, status: 'done', endedAt: t - 5_000, startedAt: t - 95_000 }, 3),
  card({ name: 'Plan de la nueva tienda', type: 'Plan', model: 'claude-opus-5-5', tools: 4, tokens: 9_000, status: 'done', endedAt: t - 20_000, startedAt: t - 70_000 }, 4),
]
const PW = 440
const pieces = [
  statsSvg('≈$2.47', '160k', PW),
  sectionSvg(`▾ Trabajando · ${running.length}`, RUNNING_EDGE, running, t, PW),
  sectionSvg(`▾ Terminados · ${done.length}`, DONE_EDGE, done, t, PW),
]
let y = 16
const placed = pieces
  .map(svg => {
    const h = Number(/height="(\d+(?:\.\d+)?)"/.exec(svg)[1])
    const out = inner(svg).replace(/^<svg /, `<svg x="16" y="${y}" `)
    y += h + 12
    return out
  })
  .join('')
const PH = y + 4
save(
  'panel-agentes.svg',
  `<svg xmlns="http://www.w3.org/2000/svg" width="${PW + 32}" height="${PH}" viewBox="0 0 ${PW + 32} ${PH}" ${FONT}>` +
    `<rect width="${PW + 32}" height="${PH}" rx="12" fill="${BG}"/>${placed}</svg>`,
)

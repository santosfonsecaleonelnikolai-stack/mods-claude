// Clawd, al inicio de la línea de uso, con tres ánimos:
//   trabajando: mientras Claude responde, salta, mueve patas y brazos, mira a los lados y le sale una chispa.
//   despierto:  un rato después de la última respuesta, quieto, parpadeando.
//   durmiendo:  el resto del tiempo, agachado, con los ojos cerrados, respirando, y unas "z" que suben.
// En el escritorio es un dibujo SVG animado con CSS; en la terminal, unos bloques de texto.

export type Mood = 'trabajando' | 'despierto' | 'durmiendo'

// Cuánto sigue despierto después de que Claude termina, antes de dormirse.
export const AWAKE_MS = 2 * 60_000

// El dibujo en píxeles CSS y lo que ocupa en columnas de la línea (con su margen).
export const SPRITE_W = 36
export const SPRITE_H = 24
export const SPRITE_COLS = 7
// En la terminal: los bloques, un espacio y las "z".
export const TEXT_SPRITE_COLS = 9

export const CLAWD = '#d97757'
const EYE = '#1b1b1b'
const Z = '#8b93c9'
const SPARK = '#ffd27a'

export const ALT: Record<Mood, string> = {
  trabajando: 'Clawd está trabajando',
  despierto: 'Clawd está despierto',
  durmiendo: 'Clawd está durmiendo',
}

// Trabajando mientras corre un turno; despierto hasta AWAKE_MS después de la última respuesta; si no, dormido.
export function moodOf(isWorking: boolean, lastActiveAt: number | null, now: number): Mood {
  if (isWorking) return 'trabajando'
  if (lastActiveAt !== null && now - lastActiveAt < AWAKE_MS) return 'despierto'
  return 'durmiendo'
}

const px = (x: number, y: number, w: number, h: number, fill: string) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`
const leg = (x: number, y = 27, h = 7) => px(x, y, 2, h, CLAWD)
const body = px(8, 14, 24, 16.5, CLAWD)
const openEyes = px(12, 18, 2, 4, EYE) + px(26, 18, 2, 4, EYE)
const closedEyes = px(11, 20.5, 4, 1.4, EYE) + px(25, 20.5, 4, 1.4, EYE)
// Una chispa de cuatro puntas, como la de Claude, de radio r en (cx, cy).
const spark = (cx: number, cy: number, r: number, cls: string) => {
  const k = r * 0.28
  return `<path class="${cls}" fill="${SPARK}" d="M${cx} ${cy - r}L${cx + k} ${cy - k}L${cx + r} ${cy}L${cx + k} ${cy + k}L${cx} ${cy + r}L${cx - k} ${cy + k}L${cx - r} ${cy}L${cx - k} ${cy - k}Z"/>`
}

const COMMON =
  '.p{shape-rendering:crispEdges}' +
  '.o{transform-box:fill-box;transform-origin:center}' +
  // Sin regla de prefers-reduced-motion a propósito: Clawd se mueve aunque Windows tenga las animaciones reducidas.
  '@keyframes blink{0%,93%,100%{transform:scaleY(1)}96%{transform:scaleY(.15)}}'

const STYLE: Record<Mood, string> = {
  trabajando:
    COMMON +
    // Dos tiempos: en uno suben un par de patas y un brazo, en el otro los demás y el cuerpo.
    '@keyframes up{0%,49.9%{transform:translateY(-1.5px)}50%,100%{transform:translateY(0)}}' +
    '@keyframes down{0%,49.9%{transform:translateY(0)}50%,100%{transform:translateY(-1.5px)}}' +
    '@keyframes look{0%,30%{transform:translateX(0)}35%,60%{transform:translateX(1.5px)}65%,85%{transform:translateX(-1.5px)}90%,100%{transform:translateX(0)}}' +
    '@keyframes spark{0%,100%{transform:scale(.35) rotate(0deg);opacity:.25}50%{transform:scale(1) rotate(45deg);opacity:1}}' +
    '.a{animation:up .44s linear infinite}.b{animation:down .44s linear infinite}' +
    '.look{animation:look 3.2s linear infinite}.blink{animation:blink 3.7s linear infinite}' +
    '.s1{animation:spark 1.1s ease-in-out infinite}.s2{animation:spark 1.1s ease-in-out -.55s infinite}',
  despierto:
    COMMON +
    '@keyframes look{0%,70%{transform:translateX(0)}74%,84%{transform:translateX(1.5px)}88%,100%{transform:translateX(0)}}' +
    '.look{animation:look 7s linear infinite}.blink{animation:blink 4.2s linear infinite}',
  durmiendo:
    COMMON +
    '@keyframes breathe{0%,100%{transform:scaleY(1)}50%{transform:scaleY(1.05)}}' +
    '@keyframes z{0%{transform:translate(0,0);opacity:0}15%{opacity:1}75%{opacity:.85}100%{transform:translate(9px,-15px);opacity:0}}' +
    '.breathe{animation:breathe 3.4s ease-in-out infinite;transform-box:fill-box;transform-origin:50% 100%}' +
    `.z{animation:z 3.3s linear infinite;fill:${Z};font-family:system-ui,'Segoe UI',sans-serif;font-weight:700}` +
    '.z1{font-size:7px}.z2{font-size:9px;animation-delay:-1.1s}.z3{font-size:11px;animation-delay:-2.2s}',
}

const POSE: Record<Mood, string> = {
  // Las patas van detrás del cuerpo, más largas, para que al levantarse no se vea un hueco.
  trabajando:
    `<g transform="translate(2,4)" class="p">` +
    `<g class="a">${leg(10)}${leg(24)}</g><g class="b">${leg(14)}${leg(28)}</g>` +
    `<g class="b">${body}<g class="a">${px(4, 22, 4, 4, CLAWD)}</g><g class="b">${px(32, 22, 4, 4, CLAWD)}</g>` +
    `<g class="look"><g class="blink o">${openEyes}</g></g></g></g>` +
    spark(50, 9, 6, 's1 o') +
    spark(56, 20, 3, 's2 o'),
  despierto:
    `<g transform="translate(2,4)" class="p">` +
    `${leg(10)}${leg(14)}${leg(24)}${leg(28)}${body}${px(4, 22, 32, 4, CLAWD)}` +
    `<g class="look"><g class="blink o">${openEyes}</g></g></g>`,
  // Agachado: el cuerpo más abajo, las patas recogidas y los brazos caídos.
  durmiendo:
    `<g transform="translate(2,7)" class="p"><g class="breathe">` +
    `${leg(10, 29, 3)}${leg(14, 29, 3)}${leg(24, 29, 3)}${leg(28, 29, 3)}${body}` +
    `${px(4, 25, 4, 3, CLAWD)}${px(32, 25, 4, 3, CLAWD)}${closedEyes}</g></g>` +
    `<text class="z z1" x="40" y="22">z</text><text class="z z2" x="40" y="22">z</text><text class="z z3" x="40" y="22">Z</text>`,
}

// El dibujo de un ánimo: el mismo texto siempre para el mismo ánimo, así la animación no se reinicia al redibujar.
export function clawdSvg(mood: Mood) {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${SPRITE_W}" height="${SPRITE_H}" viewBox="0 0 60 40">` +
    `<title>${ALT[mood]}</title><style>${STYLE[mood]}</style>${POSE[mood]}</svg>`
  )
}

// Para la terminal, que no dibuja SVG.
export function clawdText(mood: Mood): { text: string; color: string; dim?: boolean }[] {
  if (mood === 'durmiendo') return [{ text: '▐▄█▄▌', color: CLAWD, dim: true }, { text: ' zᶻ', color: Z }]
  if (mood === 'trabajando') return [{ text: '▐▛█▜▌', color: CLAWD }, { text: ' ✦', color: SPARK }]
  return [{ text: '▐▛█▜▌', color: CLAWD }]
}

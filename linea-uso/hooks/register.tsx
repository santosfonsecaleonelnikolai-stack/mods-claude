// Línea de uso: una sola línea minimalista sobre el prompt, con Clawd al inicio.
//   (Clawd)  5h ▰▰▰▱▱▱ 52% ↻2h10  ·  7d ▰▱▱▱▱▱ 5%  ·  ctx ▰▱▱▱▱▱ 12%  ·  $1.31  ·  caché 4:32
// Clawd trabaja mientras Claude responde, sigue despierto un rato después y luego se duerme (hooks/clawd.ts).
// Each figure turns yellow at 75% and red at 90%. From 50% a window says when it resets (↻).
// When the line runs out of room, the reset times go first, then the cache, the cost and 7d.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionContextUsage, SessionRateLimit, Timer } from 'claude-code'

import type { CacheTtl, Reading } from '../types'
import { ALT, SPRITE_COLS, SPRITE_H, SPRITE_W, TEXT_SPRITE_COLS, clawdSvg, clawdText, moodOf } from './clawd'
import type { Mood } from './clawd'

const CELLS = 6
const SEP = '  ·  '
// Each figure has a hue of its own; a bar's filled cells run green to red by position.
const RAMP = ['#50fa7b', '#a6e22e', '#e6db74', '#ffb86c', '#ff8c42', '#ff5555']
const EMPTY = '#4b5068'
const SEP_COLOR = '#6272a4'
const HUE = { '5h': '#ff79c6', '7d': '#bd93f9', ctx: '#8be9fd', cost: '#f1fa8c', cache: '#7aa2f7', cold: '#ff5555' } as const
const TTL_MS = { '5m': 5 * 60_000, '1h': 60 * 60_000 } as const
const STEP_MS = 15_000 // above two minutes the cache countdown moves in 15 s steps
const TAIL_BYTES = 512 * 1024
const RESET_FROM = 50 // a window says when it resets from this share used

// Held by the host, so they survive a hot reload of this file.
const reading = atom({ plugin: 'linea-uso', key: 'reading' } as const, null as Reading | null)
const lastRequestAt = atom({ plugin: 'linea-uso', key: 'lastRequestAt' } as const, null as number | null)
const ttl = atom({ plugin: 'linea-uso', key: 'ttl' } as const, null as CacheTtl | null)
const lastActiveAt = atom({ plugin: 'linea-uso', key: 'lastActiveAt' } as const, null as number | null)

type Part = { key: string; label: string; value: string; percent?: number; color?: string; note?: string }

export const register: Register = on => {
  let timer: Timer | undefined
  let shown = '' // the cache text and reset times last drawn, so the timer redraws only when they change
  let working = false // whether a turn was running at the last draw
  let shownMood: Mood | undefined // Clawd's mood last drawn, so the timer redraws when he falls asleep

  on('session.start', async ($, e, next) => {
    const r = await next(e)
    const known = await $.store.get('ttl').catch(() => undefined)
    if ((await read($, ttl)) === null && (known === '5m' || known === '1h')) await update($, ttl, () => known)
    const usage = await $.session.usage().catch(() => null)
    if (usage) await take($, usage.context, usage.rateLimits, usage.cost?.usd)
    timer?.cancel()
    timer = $.clock.every(1000, () => {
      void (async () => {
        const text = await moving($)
        const mood = await moodNow($, working)
        if (text !== shown || mood !== shownMood) $.ui.invalidate('ui.render')
      })().catch(() => {})
    })
    return r
  })

  on('session.measure', async ($, e, next) => {
    const r = await next(e)
    await take($, e.context, e.rateLimits, e.cost?.usd).catch(() => {})
    return r
  })

  on('session.end', async ($, e, next) => {
    if (e.reason === 'clear' || e.reason === 'resume') await update($, lastRequestAt, () => null) // the old cache stays behind
    return next(e)
  })

  // Clawd wakes up as soon as a turn of the main thread starts, and keeps awake from its end.
  on('turn.start', async ($, e, next) => {
    const r = await next(e)
    if (!e.agentId && !working) {
      working = true
      $.ui.invalidate('ui.render')
    }
    return r
  })

  // The cache's clock restarts when each main-thread request finishes.
  on('turn.step', async function* ($, e, next) {
    const r = yield* next(e)
    if (!e.agentId && r.stopReason !== null) {
      const now = await $.clock.now()
      await update($, lastRequestAt, () => now)
    }
    return r
  })

  on('turn.complete', async ($, e, next) => {
    const r = await next(e)
    if (!e.agentId) {
      const now = await $.clock.now()
      await update($, lastActiveAt, () => now)
      working = false
      $.ui.invalidate('ui.render')
      const found = ttlFromTranscript(await readTail($))
      if (found !== null && found !== (await read($, ttl))) {
        await update($, ttl, () => found)
        await $.store.set('ttl', found).catch(() => {})
      }
    }
    return r
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const rest = await next(e) // what other mods and Claude Code draw here stays
    if (e.props.hasSurvey) return rest

    working = e.props.isWorking
    const mood = await moodNow($, working)
    shownMood = mood
    const r = await read($, reading)
    const cache = await cacheText($)
    const now = await $.clock.now()
    shown = await moving($)

    const els = $.ui.resolve(e)
    const { Box, Text } = els
    const drawn = e.surface !== 'terminal' && 'Svg' in els
    const room = e.props.bodyColumns - 2 - (drawn ? SPRITE_COLS : TEXT_SPRITE_COLS)
    if (room < 0) return rest
    const parts = r ? fit(build(r, cache, now), room) : []

    const clawd =
      e.surface !== 'terminal' && 'Svg' in els ? (
        <Box key="clawd" marginRight={1} flexShrink={0}>
          <els.Svg source={clawdSvg(mood)} alt={ALT[mood]} width={SPRITE_W} height={SPRITE_H} isInteractive />
        </Box>
      ) : (
        <Text key="clawd" wrap="truncate">
          {clawdText(mood).map((c, j) => (
            <Text key={String(j)} color={c.color} dimColor={c.dim}>
              {c.text}
            </Text>
          ))}
          {'  '}
        </Text>
      )

    const mine = (
      <Box key="linea-uso" flexDirection="row" alignItems="center" paddingX={1}>
        {clawd}
        {parts.map((p, i) => (
          <Text key={p.key} wrap="truncate">
            {i > 0 && <Text color={SEP_COLOR}>{SEP}</Text>}
            {p.label !== '' && <Text color={p.color}>{p.label}</Text>}
            {p.percent !== undefined && <Text>{cellsFor(p.percent).map((c, j) => <Text key={String(j)} color={c.color}>{c.text}</Text>)}{' '}</Text>}
            <Text bold color={p.percent !== undefined ? valueColor(p.percent, p.color) : p.color}>{p.value}</Text>
            {p.note && <Text color={SEP_COLOR}>{` ${p.note}`}</Text>}
          </Text>
        ))}
      </Box>
    )
    if (!rest) return mine
    return (
      <Box flexDirection="column">
        {rest}
        {mine}
      </Box>
    )
  })
}

async function take($: EngineInterface, context: SessionContextUsage, rateLimits: readonly SessionRateLimit[], costUsd: number | undefined) {
  const pct = (kind: string) => {
    const w = rateLimits.find(x => x.kind === kind)
    return w && Number.isFinite(w.percentUsed) ? w.percentUsed : null
  }
  const resets = (kind: string) => {
    const at = Date.parse(rateLimits.find(x => x.kind === kind)?.resetsAt ?? '')
    return Number.isFinite(at) ? at : null
  }
  const ctx = context.percent ?? (context.tokens !== undefined && context.window > 0 ? (context.tokens / context.window) * 100 : null)
  await update($, reading, () => ({
    fiveHour: pct('five_hour'),
    sevenDay: pct('seven_day'),
    fiveHourResetsAt: resets('five_hour'),
    sevenDayResetsAt: resets('seven_day'),
    context: ctx,
    costUsd: costUsd ?? null,
  }))
}

// Clawd's mood now: working while a turn runs, awake for a while after the last one ended, asleep after that.
async function moodNow($: EngineInterface, isWorking: boolean) {
  return moodOf(isWorking, await read($, lastActiveAt), await $.clock.now())
}

// What changes on the line as time passes, so the timer redraws only when it does.
async function moving($: EngineInterface) {
  const r = await read($, reading)
  const now = await $.clock.now()
  return `${await cacheText($)}|${r ? resetIn(r.fiveHour, r.fiveHourResetsAt, now) : ''}|${r ? resetIn(r.sevenDay, r.sevenDayResetsAt, now) : ''}`
}

// '↻2h10' when a window is at least half used and says when it resets; '' otherwise.
export function resetIn(percent: number | null, resetsAt: number | null | undefined, now: number) {
  if (percent === null || percent < RESET_FROM || resetsAt == null || resetsAt <= now) return ''
  const m = Math.ceil((resetsAt - now) / 60_000)
  if (m < 60) return `↻${m}m`
  const h = Math.floor(m / 60)
  if (h < 24) return `↻${h}h${String(m % 60).padStart(2, '0')}`
  return `↻${Math.floor(h / 24)}d${h % 24}h`
}

// 'caché 4:32', 'caché fría', or '' before the first request.
async function cacheText($: EngineInterface) {
  const since = await read($, lastRequestAt)
  if (since === null) return ''
  const left = since + TTL_MS[(await read($, ttl)) ?? '5m'] - (await $.clock.now())
  if (left <= 0) return 'caché fría'
  const ms = left > 2 * 60_000 ? Math.ceil(left / STEP_MS) * STEP_MS : left
  const s = Math.ceil(ms / 1000)
  return `caché ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export function build(r: Reading, cache: string, now = 0): Part[] {
  const parts: Part[] = []
  if (r.fiveHour !== null) parts.push({ key: '5h', label: '5h ', value: `${Math.round(r.fiveHour)}%`, percent: r.fiveHour, color: HUE['5h'], note: resetIn(r.fiveHour, r.fiveHourResetsAt, now) })
  if (r.sevenDay !== null) parts.push({ key: '7d', label: '7d ', value: `${Math.round(r.sevenDay)}%`, percent: r.sevenDay, color: HUE['7d'], note: resetIn(r.sevenDay, r.sevenDayResetsAt, now) })
  if (r.context !== null) parts.push({ key: 'ctx', label: 'ctx ', value: `${Math.round(r.context)}%`, percent: r.context, color: HUE.ctx })
  if (r.costUsd !== null && r.costUsd > 0) parts.push({ key: 'cost', label: '', value: `$${r.costUsd.toFixed(2)}`, color: HUE.cost })
  if (cache) parts.push({ key: 'cache', label: '', value: cache, color: cache === 'caché fría' ? HUE.cold : HUE.cache })
  return parts
}

// Drops the reset times, then the cache, the cost and 7d, until the line fits.
export function fit(parts: Part[], columns: number): Part[] {
  let kept = width(parts) <= columns ? [...parts] : parts.map(p => ({ ...p, note: '' }))
  for (const key of ['cache', 'cost', '7d', '5h']) {
    if (width(kept) <= columns) break
    kept = kept.filter(p => p.key !== key)
  }
  return width(kept) <= columns ? kept : []
}

function width(parts: Part[]) {
  return parts.reduce((n, p, i) => n + (i > 0 ? SEP.length : 0) + p.label.length + (p.percent !== undefined ? CELLS + 1 : 0) + p.value.length + (p.note ? p.note.length + 1 : 0), 0)
}

export function bar(percent: number) {
  const filled = Math.min(CELLS, Math.max(percent > 0 ? 1 : 0, Math.round((Math.min(percent, 100) / 100) * CELLS)))
  return '▰'.repeat(filled) + '▱'.repeat(CELLS - filled)
}

// The bar cell by cell: filled ones take the ramp's color for their place, empty ones a quiet grey.
export function cellsFor(percent: number) {
  return [...bar(percent)].map((text, i) => ({ text, color: text === '▰' ? RAMP[i]! : EMPTY }))
}

// The figure keeps its own hue until it runs high.
export function valueColor(percent: number, hue: string | undefined) {
  if (percent >= 90) return '#ff5555'
  if (percent >= 75) return '#ffb86c'
  return hue
}

// The end of this session's transcript, where the last response is; '' when unreadable.
async function readTail($: EngineInterface) {
  try {
    const home = (await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE'))
    const configDir = (await $.env.get('CLAUDE_CONFIG_DIR')) ?? (home ? `${home}/.claude` : undefined)
    if (!configDir) return ''
    const project = (await $.session.root()).replace(/[^a-zA-Z0-9]/g, '-')
    const path = `${configDir}/projects/${project}/${await $.session.id()}.jsonl`
    const { size } = await $.fs.stat(path)
    if (size <= TAIL_BYTES) return await $.fs.read(path)
    // Only the end; an engine that reads no ranges hands the whole file, which is cut here.
    const text = await $.fs.read(path, { offset: size - TAIL_BYTES, length: TAIL_BYTES })
    return typeof text === 'string' ? text.slice(-TAIL_BYTES) : ''
  } catch {
    return ''
  }
}

// The lifetime the latest main-thread response wrote to the cache with; null when none says.
export function ttlFromTranscript(text: string): CacheTtl | null {
  const lines = text.split('\n')
  for (let i = lines.length - 1; i >= 0; i--) {
    let entry: any
    try {
      entry = JSON.parse(lines[i] ?? '')
    } catch {
      continue // blank, or cut by the tail
    }
    if (entry?.type !== 'assistant' || entry.isSidechain || !entry.message?.usage) continue
    const written = entry.message.usage.cache_creation
    if (Number(written?.ephemeral_1h_input_tokens) > 0) return '1h'
    if (Number(written?.ephemeral_5m_input_tokens) > 0) return '5m'
    return null
  }
  return null
}

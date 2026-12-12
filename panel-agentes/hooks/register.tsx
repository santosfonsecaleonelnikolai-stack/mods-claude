// Panel de agentes: one card per subagent, in a pane beside the chat, drawn like the desktop's own list.
//   On a surface with Svg (the desktop) each card is a drawing: Clawd in a different outfit per
//   agent, the name, type and model, progress, and a bar in the agent's color. In the terminal
//   the same card is drawn in text.
// Progress comes from the agent's own task list (update_plan or TodoWrite); without one, a sweep
// runs until it ends. The pane opens by itself with the first subagent; /agentes opens it again.
// The button above the prompt shows up once there is an agent; "Limpiar" clears the finished
// cards, and a toast says when the last agent of a batch is done.
// The drawings themselves are in dibujos.ts.
import { atom, read, update } from 'claude-code'
import type { Register, Timer } from 'claude-code'

import type { Card, Step } from '../types'
import { DIM, DONE_EDGE, EMPTY, RUNNING_EDGE, barShares, describe, drawnWidth, elapsed, hueOf, meta, progressText, sectionSvg, short, statsSvg } from './dibujos'

const PANE = 'panel-agentes'
const TITLE = 'Agentes'
const LIMIT = 30
const SHOWN_DONE = 12 // finished cards drawn at most
const CARD_ROWS = 6 // terminal: border, three lines, bar, border
const PLAN_TOOL = 'mcp__ccd_turn__update_plan'
const WRAP_TOOL = 'mcp__ccd_turn__wrap_up'
const VERBS: Record<string, string> = {
  Read: 'Leyendo',
  Edit: 'Editando',
  Write: 'Escribiendo',
  NotebookEdit: 'Editando',
  Bash: 'Ejecutando',
  PowerShell: 'Ejecutando',
  Grep: 'Buscando',
  Glob: 'Buscando',
  WebFetch: 'Investigando',
  WebSearch: 'Investigando',
  Agent: 'Delegando',
  [PLAN_TOOL]: 'Planeando',
  [WRAP_TOOL]: 'Cerrando',
}

// Held by the host, so the cards survive a hot reload of this file.
const cards = atom({ plugin: 'panel-agentes', key: 'cards' } as const, [] as Card[])
const now = atom({ plugin: 'panel-agentes', key: 'now' } as const, 0)
const hues = atom({ plugin: 'panel-agentes', key: 'hues' } as const, 0) // how many cards were made
const collapsed = atom({ plugin: 'panel-agentes', key: 'collapsed' } as const, false) // finished cards folded away

export const register: Register = on => {
  let timer: Timer | undefined
  let batch: string[] = [] // the agents spawned since none was running, for the toast at the end

  on('session.start', async ($, e, next) => {
    const r = await next(e)
    await $.command.register({ name: 'agentes', description: 'Abre el panel de agentes' }).catch(() => {})
    timer?.cancel()
    // Ticks only while an agent runs: the elapsed times and the sweep move on.
    timer = $.clock.every(1000, () => {
      void (async () => {
        if ((await read($, cards)).some(c => c.status === 'running')) await update($, now, () => Date.now())
      })().catch(() => {})
    })
    return r
  })

  on('agent.spawn', async ($, e, next) => {
    const r = await next(e)
    if (!r.agentId) return r
    const id = r.agentId
    try {
      const hue = (await update($, hues, n => n + 1)) - 1 // one write each, so agents spawned together differ
      if (!(await read($, cards)).some(c => c.status === 'running')) batch = []
      batch.push(id)
      const card: Card = {
        id,
        name: e.description || e.subagentType,
        type: e.subagentType,
        model: r.model,
        status: 'running',
        startedAt: Date.now(),
        tools: 0,
        tokens: 0,
        plan: null,
        last: 'Empezando',
        hue,
      }
      await update($, cards, list => [card, ...list.filter(c => c.id !== id)].slice(0, LIMIT))
      void $.ui.open({ id: PANE, title: TITLE }).catch(() => {})
    } catch {
      // a card missed must not hold up the agent
    }
    return r
  })

  on('tool.call', async ($, e, next) => {
    if (e.agentId) {
      const id = e.agentId
      const input = e as unknown as Record<string, unknown>
      const last = VERBS[e.tool] ?? e.tool.replace(/^mcp__[^_]+__/, '')
      await update($, cards, list =>
        list.map(c => {
          if (c.id !== id) return c
          const plan = planAfter(c.plan ?? null, e.tool, input)
          return { ...c, tools: c.tools + 1, last, plan: plan === undefined ? (c.plan ?? null) : plan }
        }),
      ).catch(() => {}) // a card missed must not hold up the call
    }
    return next(e)
  })

  // Each model request of an agent adds its tokens as it ends, so the count moves while it works.
  on('turn.step', async function* ($, e, next) {
    const r = yield* next(e)
    if (e.agentId && r.usage) {
      const id = e.agentId
      const tokens = tokensOf(r.usage)
      await update($, cards, list => list.map(c => (c.id === id ? { ...c, tokens: c.tokens + tokens } : c))).catch(() => {})
    }
    return r
  })

  on('turn.complete', async ($, e, next) => {
    const r = await next(e)
    if (e.agentId) {
      const id = e.agentId
      const status: Card['status'] = e.reason === 'error' || e.reason === 'aborted' ? 'failed' : 'done'
      const tokens = r.usage ? tokensOf(r.usage) : 0
      await update($, cards, list =>
        list.map(c =>
          // The turn's own figure only where no request's was counted: never twice.
          c.id === id ? { ...c, status, endedAt: Date.now(), tokens: c.tokens > 0 ? c.tokens : tokens, last: status === 'failed' ? 'Falló' : 'Hecho' } : c,
        ),
      ).catch(() => {})
      await update($, now, () => Date.now()).catch(() => {})
      // The last one of the batch: say so, in case the pane is closed.
      const list = await read($, cards).catch(() => [] as Card[])
      if (!list.some(c => c.status === 'running')) {
        const ids = batch.includes(id) ? batch : [id]
        batch = []
        const ended = list.filter(c => ids.includes(c.id))
        try {
          if (ended.length > 0) $.ui.toast(doneText(ended))
        } catch {
          // a toast missed is no matter
        }
      }
    }
    return r
  })

  // A button above the prompt that opens the pane, with how many agents are working.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const rest = await next(e) // what other mods and Claude Code draw here stays
    if (e.props.hasSurvey) return rest
    const { Box, Button } = $.ui.resolve(e)
    const list = await read($, cards)
    if (list.length === 0) return rest // no row of ours until there is an agent
    const running = list.filter(c => c.status === 'running').length
    const label = running > 0 ? `◆ Ver agentes · ${running} trabajando` : `◆ Ver agentes${list.length > 0 ? ` · ${list.length}` : ''}`
    const mine = (
      <Box key="panel-agentes-boton" flexDirection="row" paddingX={1}>
        <Button key="ver-agentes" label={label} variant={running > 0 ? 'primary' : 'secondary'} onPress={() => $.ui.open({ id: PANE, title: TITLE, focus: true })} />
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

  on('command.run', { command: 'agentes' }, async $ => {
    await $.ui.open({ id: PANE, title: TITLE, focus: true })
    const list = await read($, cards)
    const running = list.filter(c => c.status === 'running').length
    return { text: `${running} trabajando · ${list.length - running} terminados` }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const els = $.ui.resolve(e)
    const { Box, Text, Button } = els
    const t = (await read($, now)) || Date.now()
    const list = await read($, cards)
    const isFolded = await read($, collapsed)
    const running = list.filter(c => c.status === 'running')
    const finished = list.filter(c => c.status !== 'running')
    const cost = (await $.session.usage().catch(() => null))?.cost?.usd
    const costText = cost !== undefined ? `≈$${cost.toFixed(2)}` : '—'
    const tokensText = short(list.reduce((n, c) => n + c.tokens, 0))
    const fold = () => update($, collapsed, f => !f)
    const clear = () => update($, cards, l => l.filter(c => c.status === 'running'))

    if (e.surface !== 'terminal' && 'Svg' in els) {
      const { Svg } = els
      const doneShown = isFolded ? [] : finished.slice(0, SHOWN_DONE)
      const w = drawnWidth(e.props.bodyColumns)
      return (
        <Box flexDirection="column" gap={1}>
          <Svg key="stats" source={statsSvg(costText, tokensText, w)} alt={`Costo ${costText}, tokens ${tokensText}`} />
          {list.length === 0 && <Text dimColor>Todavía no hay agentes en esta sesión.</Text>}
          {running.length > 0 && (
            <Svg key="running" source={sectionSvg(`▾ Trabajando · ${running.length}`, RUNNING_EDGE, running, t, w)} alt={running.map(describe).join('; ')} />
          )}
          {finished.length > 0 && (
            <Box key="actions" flexDirection="row" gap={2}>
              <Button key="fold" plain label={isFolded ? 'Desplegar' : 'Plegar'} onPress={fold} />
              <Button key="clear" plain label="Limpiar terminados" onPress={clear} />
            </Box>
          )}
          {finished.length > 0 && (
            <Svg
              key="finished"
              source={sectionSvg(`${isFolded ? '▸' : '▾'} Terminados · ${finished.length}`, DONE_EDGE, doneShown, t, w)}
              alt={doneShown.map(describe).join('; ') || `${finished.length} terminados`}
            />
          )}
        </Box>
      )
    }

    // The terminal: the same cards in text.
    const width = Math.max(24, e.props.bodyColumns - 2)
    const room = Math.max(1, Math.floor(((e.viewport?.rows ?? 30) - 6) / CARD_ROWS))
    const card = (c: Card) => {
      const hue = hueOf(c)
      return (
        <Box key={`card-${c.id}`} flexDirection="column" borderStyle="round" borderColor={c.status === 'running' ? hue : DIM} paddingX={1}>
          <Box flexDirection="row" justifyContent="space-between">
            <Text wrap="truncate-end">
              <Text color={hue}>{c.status === 'failed' ? '✗ ' : c.status === 'done' ? '✓ ' : '◆ '}</Text>
              <Text bold>{c.name}</Text>
            </Text>
            <Text color={DIM}>{` ${elapsed(c, t)}`}</Text>
          </Box>
          <Text color={hue} wrap="truncate-end">{meta(c)}</Text>
          <Text wrap="truncate-end" dimColor={c.status !== 'running'}>{progressText(c)}</Text>
          <Text wrap="truncate">
            {barRuns(c, width - 6, t).map((s, i) => (
              <Text key={String(i)} color={s.empty ? EMPTY : hue}>{(s.empty ? '░' : '█').repeat(s.cells)}</Text>
            ))}
          </Text>
        </Box>
      )
    }
    const shownRunning = running.slice(0, room)
    const shownDone = isFolded ? [] : finished.slice(0, Math.max(0, room - shownRunning.length))
    return (
      <Box flexDirection="column">
        <Text>
          <Text color={DIM}>{'Costo '}</Text>
          <Text bold color="#f1fa8c">{costText}</Text>
          <Text color={DIM}>{'   Tokens '}</Text>
          <Text bold color="#8be9fd">{tokensText}</Text>
        </Text>
        {list.length === 0 && <Text color={DIM}>Todavía no hay agentes en esta sesión.</Text>}
        {running.length > 0 && <Text bold color="#50fa7b">{`▾ Trabajando · ${running.length}`}</Text>}
        {shownRunning.map(card)}
        {finished.length > 0 && (
          <Box key="actions" flexDirection="row" gap={2}>
            <Button key="fold" plain label={`${isFolded ? '▸' : '▾'} Terminados · ${finished.length}`} onPress={fold} />
            <Button key="clear" plain label="Limpiar" onPress={clear} />
          </Box>
        )}
        {shownDone.map(card)}
      </Box>
    )
  })
}

// The task list after a call: a TodoWrite or update_plan replaces or moves it, wrap_up
// checks it off. undefined: the call leaves it as it was.
export function planAfter(plan: Step[] | null, tool: string, input: Record<string, unknown>): Step[] | null | undefined {
  if (tool === 'TodoWrite') {
    const todos = Array.isArray(input.todos) ? input.todos : []
    return todos.map(item => {
      const o = obj(item)
      return { text: String(o.activeForm || o.content || ''), status: statusOf(o.status) }
    })
  }
  if (tool === WRAP_TOOL) return plan && plan.map(s => ({ ...s, status: 'completed' as const }))
  if (tool !== PLAN_TOOL) return undefined
  if (Array.isArray(input.items)) {
    return input.items.map(item => {
      const o = obj(item)
      return { text: String(o.content ?? ''), status: statusOf(o.status) }
    })
  }
  if (!plan) return undefined
  const next = plan.map(s => ({ ...s }))
  const at = (n: unknown) => (typeof n === 'number' ? next[n - 1] : undefined)
  if (input.advance === true) {
    const current = next.find(s => s.status === 'in_progress')
    if (current) current.status = 'completed'
    const pending = next.find(s => s.status === 'pending')
    if (pending) pending.status = 'in_progress'
  }
  if (Array.isArray(input.done)) for (const n of input.done) { const s = at(n); if (s) s.status = 'completed' }
  const started = at(input.start)
  if (started) started.status = 'in_progress'
  return next
}

// The toast when a batch ends: '✓ Terminó «Revisar textos»', '✓ Terminaron los 3 agentes · 1 falló'.
export function doneText(list: Card[]) {
  const failed = list.filter(c => c.status === 'failed').length
  const head = list.length === 1 ? `${failed ? '✗ Falló' : '✓ Terminó'} «${list[0]!.name}»` : `✓ Terminaron los ${list.length} agentes`
  return list.length > 1 && failed > 0 ? `${head} · ${failed} ${failed === 1 ? 'falló' : 'fallaron'}` : head
}

function tokensOf(u: { input_tokens: number; output_tokens: number; cache_read_input_tokens: number }) {
  return u.input_tokens + u.output_tokens + u.cache_read_input_tokens
}

function obj(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' ? (v as Record<string, unknown>) : {}
}

function statusOf(v: unknown): Step['status'] {
  return v === 'completed' || v === 'in_progress' ? v : 'pending'
}


// The same in whole cells, for the terminal.
function barRuns(c: Card, width: number, t: number): { cells: number; empty: boolean }[] {
  const runs: { cells: number; empty: boolean }[] = []
  let at = 0
  for (const s of barShares(c, t)) {
    const from = Math.round(s.from * width)
    const to = Math.round(s.to * width)
    if (from > at) runs.push({ cells: from - at, empty: true })
    if (to > from) runs.push({ cells: to - from, empty: false })
    at = Math.max(at, to)
  }
  if (width > at) runs.push({ cells: width - at, empty: true })
  return runs
}

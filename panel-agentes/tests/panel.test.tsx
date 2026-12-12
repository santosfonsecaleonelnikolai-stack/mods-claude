import { expect, test } from 'claude-code/testing'

import { CASTS, CHARACTERS, characterFor } from '../hooks/dibujos'
import { doneText } from '../hooks/register'

const PANE = {
  plugin: 'panel-agentes',
  component: 'Pane',
  requestId: 'panel-agentes',
  props: {
    title: 'Agentes',
    isFocused: false,
    bodyColumns: 50,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 },
    view: {},
  },
} as const

const spawn = (description: string, subagentType: string, tool_use_id: string) =>
  ({ tool_use_id, prompt: 'x', description, subagentType, provider: 'builtin', parentModel: 'claude-opus-5-5' }) as any

test('each subagent is a drawn card with its name, model, steps and its own color', async ($, on) => {
  let ids = 0
  on('command.register', () => ({ value: { command: 'agentes' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 1000 }, rateLimits: [], cost: { usd: 6.29 } } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('agent.spawn', () => ({ model: 'claude-opus-5-5', agentId: `a${++ids}` }))
  on('tool.call', () => ({ result: {} }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await Promise.all([$.agent.spawn(spawn('Revisión de conjunto', 'Explore', 't1')), $.agent.spawn(spawn('Textos de la web', 'general-purpose', 't2'))])
  await $.tool.call({
    tool: 'TodoWrite',
    agentId: 'a1',
    todos: [
      { content: 'a', activeForm: 'Leyendo', status: 'completed' },
      { content: 'b', activeForm: 'Redactando textos', status: 'in_progress' },
      { content: 'c', activeForm: 'c', status: 'pending' },
    ],
  } as any)
  await $.tool.call({ tool: 'mcp__ccd_turn__update_plan', agentId: 'a2', items: [{ content: 'Uno', status: 'in_progress' }, { content: 'Dos', status: 'pending' }] } as any)
  await $.tool.call({ tool: 'mcp__ccd_turn__update_plan', agentId: 'a2', advance: true } as any)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  // The drawings, in order: the figures on top, then the working group.
  const svgs = ((await ui.find({}))?.children ?? []).filter((c: any) => c?.type === 'Svg').map((c: any) => String(c.props.source))
  const [stats = '', source = ''] = svgs
  expect(source).toContain('Revisión de conjunto')
  expect(source).toContain('Opus 5.5')
  expect(source).toContain('1/3 · Redactando textos')
  expect(source).toContain('1/2 · Dos')
  expect(source).toContain('#d97757') // first card's color
  expect(source).toContain('#b5d334') // second card's, not the same
  expect(stats).toContain('≈$6.29')
  await ui.unmount()

  const term = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await term.find({ type: 'Text', text: /1\/3/ }))?.text).toBe('1/3 · Redactando textos')
  await term.unmount()
})

test('the button above the prompt shows up once there is an agent, and opens the pane', async ($, on) => {
  const opened: string[] = []
  on('command.register', () => ({ value: { command: 'agentes' } }))
  on('ui.open', (_, e) => (opened.push(e.id), { value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('agent.spawn', () => ({ model: 'claude-haiku-5-5', agentId: 'a1' }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text> // stands for what the engine draws above the prompt
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const band = { plugin: 'panel-agentes', component: 'AbovePrompt', surface: 'desktop', props: { bodyColumns: 80, hasSurvey: false } } as any

  // No agent yet: only what the engine draws.
  let ui = await $.ui.mount(band)
  expect(await ui.find({ type: 'Button' })).toBe(undefined)
  await ui.unmount()

  await $.agent.spawn(spawn('Buscar archivos', 'Explore', 't1'))
  opened.length = 0
  ui = await $.ui.mount(band)
  const button = await ui.find({ type: 'Button' })
  expect(String(button?.props.label)).toContain('Ver agentes · 1 trabajando')
  await ui.press({ key: button!.key! } as any)
  expect(opened).toContain('panel-agentes')
  await ui.unmount()
})

test('when the last agent ends a toast says so, and Limpiar clears the finished cards', async ($, on) => {
  let ids = 0
  const toasts: string[] = []
  on('command.register', () => ({ value: { command: 'agentes' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.toast', (_, e: any) => (toasts.push(String(e.text)), { value: undefined }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 1000 }, rateLimits: [], cost: { usd: 1 } } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: `a${++ids}` }))
  on('turn.complete', () => ({ text: 'listo' }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.agent.spawn(spawn('Uno', 'Explore', 't1'))
  await $.agent.spawn(spawn('Dos', 'Explore', 't2'))

  const end = (agentId: string, reason = 'answer') => $.turn.complete({ turnId: agentId, agentId, reason, answer: 'x', durationMs: 5, isAborted: reason === 'aborted' } as any)
  await end('a1')
  expect(toasts).toEqual([]) // one is still working
  await end('a2', 'error')
  expect(toasts).toEqual(['✓ Terminaron los 2 agentes · 1 falló'])

  for (const surface of ['desktop', 'terminal'] as const) {
    await $.agent.spawn(spawn(`Sigue ${surface}`, 'Explore', `t-${surface}`))
    const ui = await $.ui.mount({ ...PANE, surface })
    const clear = await ui.find({ type: 'Button', key: 'clear' } as any)
    expect(clear).not.toBe(undefined)
    await ui.press({ key: 'clear' } as any)
    await ui.unmount()
    const after = await $.ui.mount({ ...PANE, surface })
    expect(await after.find({ type: 'Button', key: 'clear' } as any)).toBe(undefined) // nothing finished left
    await after.unmount()
    await end(`a${ids}`)
  }
  expect(doneText([{ name: 'Revisar textos', status: 'done' } as any])).toBe('✓ Terminó «Revisar textos»')
})

test('each agent gets a character by its task, then its type, then its model', async () => {
  for (const name of CASTS) expect(CHARACTERS).toContain(name) // every cast names a drawn character
  const who = (name: string, type: string, model: string, hue = 0) => characterFor({ name, type, model, hue }).name
  expect(who('Revisión de seguridad', 'general-purpose', 'claude-opus-5-5')).toBe('policía')
  expect(who('Buscar clientes', 'Explore', 'claude-haiku-5-5')).toBe('detective')
  expect(who('Diseño de la portada', 'general-purpose', 'claude-sonnet-5-5')).toBe('pintor')
  expect(who('Rutas de reparto', 'general-purpose', 'claude-sonnet-5-5')).toBe('repartidor de agua')
  expect(who('Laboratorio de fórmulas', 'general-purpose', 'claude-opus-5-5')).toBe('químico de laboratorio')
  expect(who('Partida de Fortnite', 'general-purpose', 'claude-opus-5-5')).toBe('jugador de battle royale')
  expect(who('Script de la terminal', 'general-purpose', 'claude-opus-5-5')).toBe('estilo codex')
  expect(who('Tarea cualquiera', 'Plan', 'claude-opus-5-5')).toBe('graduado') // by its type
  expect(who('Tarea cualquiera', 'general-purpose', 'claude-opus-5-5')).toBe('corona') // by its model
  expect(who('Tarea cualquiera', 'general-purpose', 'claude-haiku-5-5', 1)).toBe('héroe verde') // turns within the cast
})

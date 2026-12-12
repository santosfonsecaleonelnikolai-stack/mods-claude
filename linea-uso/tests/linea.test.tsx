import { expect, test } from 'claude-code/testing'

import { build, fit, resetIn, ttlFromTranscript } from '../hooks/register'

const H = 3_600_000
const reading = { fiveHour: 52, sevenDay: 20, context: 12, costUsd: 1.31, fiveHourResetsAt: 2 * H + 10 * 60_000, sevenDayResetsAt: 80 * H }

test('desde la mitad, cada ventana dice cuándo se reinicia', () => {
  expect(resetIn(52, 2 * H + 10 * 60_000, 0)).toBe('↻2h10')
  expect(resetIn(90, 45 * 60_000, 0)).toBe('↻45m')
  expect(resetIn(75, 80 * H, 0)).toBe('↻3d8h')
  expect(resetIn(49, H, 0)).toBe('') // menos de la mitad: nada
  expect(resetIn(80, undefined, 0)).toBe('') // una lectura vieja, sin la hora
  expect(resetIn(80, 10, 20)).toBe('') // ya pasó
})

test('la línea se acorta: primero las horas de reinicio, luego la caché, el costo y 7d', () => {
  const parts = build(reading, 'caché 4:32', 0)
  expect(parts.map(p => p.key)).toEqual(['5h', '7d', 'ctx', 'cost', 'cache'])
  expect(parts[0]!.note).toBe('↻2h10')
  expect(parts[1]!.note).toBe('') // 7d va en 20%
  expect(fit(parts, 200)[0]!.note).toBe('↻2h10')
  const tight = fit(parts, 78) // 81 columnas con las horas, 75 sin ellas
  expect(tight[0]!.note).toBe('')
  expect(tight.map(p => p.key)).toContain('cache')
  expect(fit(parts, 40).map(p => p.key)).toEqual(['5h', 'ctx'])
})

test('la duración de la caché sale de la última respuesta del hilo principal', () => {
  const line = (o: object) => JSON.stringify(o)
  const text = [
    line({ type: 'assistant', message: { usage: { cache_creation: { ephemeral_5m_input_tokens: 10 } } } }),
    line({ type: 'assistant', isSidechain: true, message: { usage: { cache_creation: { ephemeral_5m_input_tokens: 10 } } } }),
    line({ type: 'assistant', message: { usage: { cache_creation: { ephemeral_1h_input_tokens: 99 } } } }),
    '{"cortado a la mit',
  ].join('\n')
  expect(ttlFromTranscript(text)).toBe('1h')
  expect(ttlFromTranscript('')).toBe(null)
})

test('la línea muestra el reinicio junto al 5h', async ($, on) => {
  on('clock.now', () => ({ value: 0 }))
  on('store.get', () => ({ value: undefined }))
  on('session.usage', () => ({
    value: { startedAt: 0, context: { window: 1000, tokens: 120 }, cost: { usd: 1.31 }, rateLimits: [{ kind: 'five_hour', percentUsed: 52, resetsAt: new Date(2 * H + 10 * 60_000).toISOString() }] },
  }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.render', ($, e) => {
    const { Box } = $.ui.resolve(e)
    return <Box key="engine" />
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount({
      plugin: 'linea-uso',
      component: 'AbovePrompt',
      surface,
      props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 120, scroll: { offset: 0, bodyRows: 10 }, view: {} },
    } as any)
    expect((await ui.find({ type: 'Text', text: /↻2h10/ }))?.text).toContain('52% ↻2h10')
    await ui.unmount()
  }
})

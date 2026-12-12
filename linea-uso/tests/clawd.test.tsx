import { expect, test } from 'claude-code/testing'

import { AWAKE_MS, clawdSvg, moodOf } from '../hooks/clawd'

const band = (isWorking: boolean, surface: 'desktop' | 'terminal' = 'desktop') =>
  ({
    plugin: 'linea-uso',
    component: 'AbovePrompt',
    surface,
    props: { hasSurvey: false, isCollapsed: false, isWorking, maxRows: 10, bodyColumns: 120, scroll: { offset: 0, bodyRows: 10 }, view: {} },
  }) as const

// Stands for what the engine draws in the band beneath the mod: an empty row.
const engineBand = ($: any, e: any) => {
  const { Box } = $.ui.resolve(e)
  return <Box key="engine" />
}

const turnEnd = { turnId: 't1', reason: 'answer', answer: 'listo', durationMs: 1000, isAborted: false } as any

test('el ánimo: trabajando mientras corre un turno, despierto un rato después, luego dormido', () => {
  expect(moodOf(true, null, 0)).toBe('trabajando')
  expect(moodOf(false, null, 0)).toBe('durmiendo')
  expect(moodOf(false, 1000, 1000 + AWAKE_MS - 1)).toBe('despierto')
  expect(moodOf(false, 1000, 1000 + AWAKE_MS)).toBe('durmiendo')
})

test('Clawd duerme, trabaja mientras corre un turno y sigue despierto al terminar', async ($, on) => {
  let now = 1_000_000
  on('clock.now', () => ({ value: now }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('ui.render', engineBand) // the engine's own part of the band

  // Sin ningún turno todavía: dormido.
  let ui = await $.ui.mount(band(false))
  let svg = await ui.find({ type: 'Svg' })
  expect(svg?.props.alt).toBe('Clawd está durmiendo')
  expect(String(svg?.props.source)).toContain('class="z z1"')
  await ui.unmount()

  // Mientras Claude responde: trabajando.
  ui = await $.ui.mount(band(true))
  expect((await ui.find({ type: 'Svg' }))?.props.alt).toBe('Clawd está trabajando')
  await ui.unmount()

  // Recién terminado: despierto.
  await $.turn.complete(turnEnd)
  ui = await $.ui.mount(band(false))
  expect((await ui.find({ type: 'Svg' }))?.props.alt).toBe('Clawd está despierto')
  await ui.unmount()

  // Pasado el rato: dormido otra vez.
  now += AWAKE_MS + 1
  ui = await $.ui.mount(band(false))
  expect((await ui.find({ type: 'Svg' }))?.props.alt).toBe('Clawd está durmiendo')
  await ui.unmount()
})

test('en la terminal Clawd es texto', async ($, on) => {
  on('clock.now', () => ({ value: 0 }))
  on('ui.render', engineBand)
  const ui = await $.ui.mount(band(true, 'terminal'))
  expect(await ui.find({ type: 'Svg' })).toBe(undefined)
  expect((await ui.find({ type: 'Text', text: /▐▛█▜▌/ }))?.text).toContain('▐▛█▜▌')
  await ui.unmount()
})

test('cada ánimo es siempre el mismo dibujo, así la animación no se reinicia', () => {
  for (const mood of ['trabajando', 'despierto', 'durmiendo'] as const) expect(clawdSvg(mood)).toBe(clawdSvg(mood))
  expect(clawdSvg('trabajando')).not.toBe(clawdSvg('durmiendo'))
})

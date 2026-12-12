import { expect, test } from 'claude-code/testing'

const turnEnd = { turnId: 't1', reason: 'answer', answer: 'listo', durationMs: 1000, isAborted: false } as any

// Hace de motor: guarda lo que suena, en orden, por el nombre del archivo.
function setup(on: any, os: 'windows' | 'otro') {
  const played: string[] = []
  const store = new Map<string, unknown>()
  let now = 1_000_000
  on('clock.now', () => ({ value: now }))
  on('env.get', (_: any, e: any) => ({ value: e.name === 'OS' && os === 'windows' ? 'Windows_NT' : undefined }))
  on('process.run', (_: any, e: any) => {
    const m = /sounds\/(\w+\.wav)/.exec(JSON.stringify(e))
    if (m) played.push(m[1]!)
    return { value: { exitCode: 0, stdout: '', stderr: '' } }
  })
  on('audio.play', (_: any, e: any) => (played.push(/(\w+\.wav)/.exec(JSON.stringify(e.clip))?.[1] ?? '?'), { value: undefined }))
  on('store.get', (_: any, e: any) => ({ value: store.get(e.key) }))
  on('store.set', (_: any, e: any) => (store.set(e.key, e.value), { value: undefined }))
  on('command.register', () => ({ value: { command: 'campanita' } }))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('turn.complete', (_: any, e: any) => ({ text: e.answer }))
  on('tool.call', () => ({ result: {} }))
  on('classic.PermissionRequest', () => ({}))
  return { played, store, later: (ms: number) => (now += ms) }
}

// Deja correr lo que la campanita tocó sin esperar (el sonido va aparte del turno).
const settle = async () => {
  for (let i = 0; i < 50; i++) await Promise.resolve()
}
const permission = { hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command: 'rm x' } } as any

for (const os of ['windows', 'otro'] as const) {
  test(`suena al terminar y dos toques cuando Claude te necesita (${os})`, async ($, on) => {
    const s = setup(on, os)
    await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

    await $.turn.complete(turnEnd)
    await settle()
    expect(s.played).toEqual(['campanita.wav'])

    // Un subagente o una interrupción no suenan.
    s.later(10_000)
    await $.turn.complete({ ...turnEnd, agentId: 'a1' })
    await $.turn.complete({ ...turnEnd, isAborted: true, reason: 'aborted' })
    await settle()
    expect(s.played).toEqual(['campanita.wav'])

    // Claude pide permiso: el aviso.
    await $.classic.PermissionRequest(permission)
    await settle()
    expect(s.played).toEqual(['campanita.wav', 'aviso.wav'])

    // Claude pregunta: el aviso; pero no dos veces seguidas.
    s.later(10_000)
    await $.tool.call({ tool: 'AskUserQuestion', questions: [] } as any)
    await $.tool.call({ tool: 'ExitPlanMode', plan: 'x' } as any)
    await settle()
    expect(s.played).toEqual(['campanita.wav', 'aviso.wav', 'aviso.wav'])

    // Lo demás no suena.
    s.later(10_000)
    await $.tool.call({ tool: 'Read', file_path: '/a' } as any)
    await $.tool.call({ tool: 'AskUserQuestion', questions: [], agentId: 'a1' } as any)
    await settle()
    expect(s.played).toEqual(['campanita.wav', 'aviso.wav', 'aviso.wav'])
  })
}

test('/campanita la apaga y la prende, y se recuerda', async ($, on) => {
  const s = setup(on, 'otro')
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const off = await $.command.run({ command: 'campanita', args: '' } as any)
  expect(String((off as any).text)).toContain('apagada')
  expect(s.store.get('apagada')).toBe(true)
  await $.turn.complete(turnEnd)
  s.later(10_000)
  await $.classic.PermissionRequest(permission)
  await settle()
  expect(s.played).toEqual([])

  const back = await $.command.run({ command: 'campanita', args: 'on' } as any)
  expect(String((back as any).text)).toContain('prendida')
  s.later(10_000)
  await $.turn.complete(turnEnd)
  await settle()
  expect(s.played).toEqual(['campanita.wav'])

  await $.command.run({ command: 'campanita', args: 'probar' } as any)
  expect(s.played).toEqual(['campanita.wav', 'campanita.wav'])
})

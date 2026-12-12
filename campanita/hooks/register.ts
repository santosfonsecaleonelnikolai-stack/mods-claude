// Campanita: suena una campanita cada vez que Claude termina de responder, y un aviso de dos
// toques cuando Claude te necesita: te pide permiso, te hace una pregunta o te enseña su plan.
//   /campanita          la apaga o la prende (se recuerda entre sesiones)
//   /campanita probar   la toca para oírla
// Solo la respuesta principal: ni los subagentes ni una interrupción tocan la campanita.
// En Windows la toca PowerShell, porque el motor no tiene reproductor ahí; en lo demás, $.audio.
import type { EngineInterface, Register } from 'claude-code'

const BELL = 'sounds/campanita.wav'
const CALL = 'sounds/aviso.wav'
const QUIET = 'apagada' // en $.store: true mientras está apagada
// Herramientas que se quedan esperando tu respuesta.
const ASKS = new Set(['AskUserQuestion', 'ExitPlanMode'])
const GAP_MS = 2000 // dos avisos tan seguidos suenan una sola vez

export const register: Register = on => {
  const gate = { lastAt: -Infinity } // cuándo sonó por última vez

  on('session.start', async ($, e, next) => {
    const r = await next(e)
    await $.command
      .register({ name: 'campanita', description: 'Prende o apaga la campanita', argumentHint: '[probar | on | off]' })
      .catch(() => {})
    return r
  })

  on('turn.complete', async ($, e, next) => {
    const r = await next(e)
    if (!e.agentId && !e.isAborted) await sound($, gate, BELL).catch(() => {})
    return r
  })

  // Claude te va a pedir permiso para algo.
  on('classic.PermissionRequest', async ($, e, next) => {
    await sound($, gate, CALL).catch(() => {})
    return next(e)
  })

  // Claude te hace una pregunta o te enseña su plan, y espera tu respuesta.
  on('tool.call', async ($, e, next) => {
    if (ASKS.has(e.tool) && !e.agentId) await sound($, gate, CALL).catch(() => {})
    return next(e)
  })

  on('command.run', { command: 'campanita' }, async ($, e) => {
    const arg = e.args.trim().toLowerCase()
    if (arg === 'probar' || arg === 'test') {
      await ring($, BELL)
      return { text: '🔔 Así suena al terminar. Cuando Claude te necesita suena dos veces.' }
    }
    const quiet = ['off', 'apagar', 'apagada'].includes(arg) ? true : ['on', 'prender', 'prendida'].includes(arg) ? false : !(await isQuiet($))
    await $.store.set(QUIET, quiet)
    return { text: quiet ? '🔕 Campanita apagada. Escribe /campanita para prenderla.' : '🔔 Campanita prendida.' }
  })
}

// Toca `asset` si está prendida y no acaba de sonar; nunca detiene a Claude.
async function sound($: EngineInterface, gate: { lastAt: number }, asset: string) {
  const now = await $.clock.now()
  if (now - gate.lastAt < GAP_MS || (await isQuiet($))) return
  gate.lastAt = now
  void ring($, asset).catch(() => {})
}

async function isQuiet($: EngineInterface) {
  return (await $.store.get(QUIET).catch(() => undefined)) === true
}

async function ring($: EngineInterface, asset: string) {
  if ((await $.env.get('OS')) === 'Windows_NT') {
    const file = `${$.plugin.root}/${asset}`.replace(/'/g, "''")
    await $.process.run(['powershell.exe', '-NoProfile', '-NonInteractive', '-Command', `(New-Object Media.SoundPlayer '${file}').PlaySync()`])
    return
  }
  await $.audio.play({ asset })
}

export type Step = { text: string; status: 'pending' | 'in_progress' | 'completed' }

export type Card = {
  id: string
  name: string
  type: string
  model: string
  status: 'running' | 'done' | 'failed'
  startedAt: number
  endedAt?: number
  tools: number
  tokens: number
  // The agent's own task list (update_plan or TodoWrite); null while it keeps none.
  plan: Step[] | null
  last: string
  // Its place in spawn order: picks the bar's color and Clawd's outfit.
  hue: number
}

declare module 'claude-code' {
  interface PluginState {
    'panel-agentes': {
      cards: Card[]
      now: number
      hues: number
      collapsed: boolean
    }
  }
}

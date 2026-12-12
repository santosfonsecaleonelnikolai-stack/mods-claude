export type CacheTtl = '5m' | '1h'
export type Reading = {
  fiveHour: number | null
  sevenDay: number | null
  // When each window resets, in ms since the epoch; absent in a reading stored by an older version.
  fiveHourResetsAt?: number | null
  sevenDayResetsAt?: number | null
  context: number | null
  costUsd: number | null
}

declare module 'claude-code' {
  interface PluginState {
    'linea-uso': {
      reading: Reading | null
      // When the last main-thread model request finished, in ms since the epoch; null before the first.
      lastRequestAt: number | null
      // The cache lifetime the last response wrote with; null until one wrote to the cache.
      ttl: CacheTtl | null
      // When the last main-thread turn ended, in ms since the epoch; Clawd stays awake a while after it.
      lastActiveAt: number | null
    }
  }
}

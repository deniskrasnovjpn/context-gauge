import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Gauge } from '../types'

// Lifetime of the prompt cache in minutes. The engine does not tell a mod which
// lifetime the session has: 60 on a subscription, 5 once it runs on overage or an API key.
const CACHE_MINUTES = 60

const gauge = atom({ plugin: 'context-gauge', key: 'gauge' } as const, {
  percent: null,
  lastResponseAt: null,
  now: 0,
  hostId: null,
  peerName: null,
  bridgeId: null,
  cloudId: null,
  sessionId: null,
} as Gauge)

const label = (g: Gauge): string | null => {
  const parts: string[] = []

  if (g.percent !== null) {
    parts.push(`ctx ${Math.round(g.percent)}%`)
  }

  if (g.lastResponseAt !== null) {
    const left = CACHE_MINUTES - Math.floor((g.now - g.lastResponseAt) / 60000)
    parts.push(left > 0 ? `cache ${left}m` : 'cache cold')
  }

  return parts.length > 0 ? parts.join(' · ') : null
}

// a value stored by an earlier version lacks the newer fields
const hostOf = (g: Gauge): string | null => g.hostId ?? null
const peerOf = (g: Gauge): string | null => g.peerName ?? null
const bridgeOf = (g: Gauge): string | null => g.bridgeId ?? null
const cloudOf = (g: Gauge): string | null => g.cloudId ?? null
const sessionOf = (g: Gauge): string | null => g.sessionId ?? null

// A cloud session (claude.ai/code) gets its id as `cse_…`; claude.ai, the Claude app and
// send_message address it as `session_…`, the same id with the other prefix.
const cloudIdOf = (raw: string | undefined): string | null =>
  raw === undefined || raw === '' ? null : raw.replace(/^cse_/, 'session_')

type Entry = { pid?: number; sessionId?: string; hostSessionId?: string; name?: string; bridgeSessionId?: string }

const parse = (text: string): Entry | null => {
  try {
    const value: unknown = JSON.parse(text)
    return typeof value === 'object' && value !== null ? (value as Entry) : null
  } catch {
    return null
  }
}

// The engine keeps one file per live process, ~/.claude/sessions/<pid>.json,
// whose `name` is the peer name and `bridgeSessionId` the Remote Control id.
// Ours is found by pid, else by session or host id; null when none is found.
const readEntry = async ($: EngineInterface, hostId: string | null): Promise<Entry | null> => {
  try {
    // USERPROFILE on Windows, HOME on Linux and macOS (a cloud session's container among them)
    const config = await $.env.get('CLAUDE_CONFIG_DIR')
    const home = (await $.env.get('USERPROFILE')) ?? (await $.env.get('HOME'))
    const root = config ?? (home === undefined ? null : `${home}/.claude`)
    if (root === null) {
      return null
    }
    const dir = `${root}/sessions`

    const pid = await $.env.get('CLAUDE_PID')
    if (pid !== undefined) {
      const own = parse(await $.fs.read(`${dir}/${pid}.json`).catch(() => ''))
      if (own !== null) {
        return own
      }
    }

    const sessionId = await $.session.id()
    for (const file of await $.fs.list(dir)) {
      if (!file.name.endsWith('.json')) {
        continue
      }
      const entry = parse(await $.fs.read(`${dir}/${file.name}`).catch(() => ''))
      const isOurs = entry?.sessionId === sessionId || (hostId !== null && entry?.hostSessionId === hostId)
      if (isOurs) {
        return entry
      }
    }
  } catch {
    // no registry: the band shows the host id alone
  }

  return null
}

// What the registry says, or what the gauge already holds when it cannot be read.
// A found entry without `bridgeSessionId` means Remote Control is off.
const fromRegistry = (entry: Entry | null, g: Gauge): Pick<Gauge, 'peerName' | 'bridgeId'> =>
  entry === null
    ? { peerName: peerOf(g), bridgeId: bridgeOf(g) }
    : {
        peerName: typeof entry.name === 'string' ? entry.name : peerOf(g),
        bridgeId: typeof entry.bridgeSessionId === 'string' ? entry.bridgeSessionId : null,
      }

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const now = await $.clock.now()
    // Claude Desktop hands the process its sidebar id; the terminal sets none
    const hostId = (await $.env.get('CLAUDE_CODE_HOST_SESSION_ID')) ?? null
    // a cloud session has no desktop id and no Remote Control, but an id of its own
    const cloudId = cloudIdOf(await $.env.get('CLAUDE_CODE_REMOTE_SESSION_ID'))
    // the Claude Code session id (`claude --resume <id>`), local and cloud alike; a /clear starts a new one
    const sessionId = await $.session.id()
    const entry = await readEntry($, hostId)
    const { context } = await $.session.usage()
    await update($, gauge, g => ({ ...g, percent: context.percent ?? g.percent, now, hostId, cloudId, sessionId, ...fromRegistry(entry, g) }))

    // one tick a minute moves the countdown and catches a renamed session or a Remote Control switch
    $.clock.every(60000, async () => {
      const at = await $.clock.now()
      const found = await readEntry($, hostId)
      await update($, gauge, g => ({ ...g, now: at, ...fromRegistry(found, g) }))
    })

    return next(e)
  })

  on('session.measure', async ($, e, next) => {
    const now = await $.clock.now()
    await update($, gauge, g => ({ ...g, percent: e.context.percent ?? null, now }))

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const now = await $.clock.now()
    const g0 = await read($, gauge)
    const entry = await readEntry($, hostOf(g0))
    await update($, gauge, g => ({ ...g, lastResponseAt: now, now, ...fromRegistry(entry, g) }))

    return next(e)
  })

  // terminal: the dim labels at the right of the prompt footer, ours after the engine's
  on('ui.render', { component: 'SessionMode' }, async ($, e, next) => {
    const text = label(await read($, gauge))

    if (text === null || e.surface !== 'terminal') {
      return next(e)
    }

    return next({ ...e, props: { ...e.props, modes: [...e.props.modes, text] } })
  })

  // the apps do not draw that footer label: dim lines above the prompt, at the left
  // every id the session has, each on its own line: the desktop id, the Claude Code session id,
  // the peer name, the Remote Control id and the cloud session id; at the right the gauge
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const g = await read($, gauge)
    const text = label(g)
    const id = hostOf(g)
    const peer = peerOf(g)
    const bridge = bridgeOf(g)
    const cloud = cloudOf(g)
    const session = sessionOf(g)

    if ((text === null && id === null && peer === null && bridge === null && cloud === null && session === null) || e.surface === 'terminal' || e.props.hasSurvey) {
      return next(e)
    }

    const { Box, Text } = $.ui.resolve(e)

    return (
      <Box justifyContent="space-between">
        <Box flexDirection="column">
          {id === null ? null : <Text dimColor>{id}</Text>}
          {session === null ? null : <Text dimColor>{`Session: ${session}`}</Text>}
          {peer === null ? null : <Text dimColor>{`ListAgents: ${peer}`}</Text>}
          {bridge === null ? null : <Text dimColor>{`Remote: ${bridge}`}</Text>}
          {cloud === null || cloud === bridge ? null : <Text dimColor>{`Cloud: ${cloud}`}</Text>}
        </Box>
        <Text dimColor>{text ?? ''}</Text>
      </Box>
    )
  })
}

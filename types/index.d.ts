/** What the footer label is drawn from. Times are `$.clock.now()` milliseconds. */
export type Gauge = {
  /** Context window fill, 0 to 100; null until the first response of the live window. */
  percent: number | null
  /** When the last main-thread turn ended, which is when the cache was last refreshed. */
  lastResponseAt: number | null
  /** The clock at the last tick; changing it redraws the label. */
  now: number
  /**
   * The Claude Desktop session id (`local_<uuid>`, the sidebar entry's), from
   * `CLAUDE_CODE_HOST_SESSION_ID`; null outside the desktop app. It survives a
   * `/clear`, so `session.start` reads it once.
   */
  hostId: string | null
  /**
   * The live session's peer name (`my-project-c9`), what ListAgents and
   * SendMessage address it by, from `~/.claude/sessions/<pid>.json`; null
   * until read. It can change while the session runs, so it is re-read.
   */
  peerName: string | null
  /**
   * The Remote Control session id (`session_01…`), what claude.ai, the Claude
   * app and the cloud's send_message address the session by, from the
   * `bridgeSessionId` of `~/.claude/sessions/<pid>.json`; null while Remote
   * Control is off. It comes and goes as Remote Control is switched, so it is re-read.
   */
  bridgeId?: string | null
  /**
   * A cloud session's id (`session_01…`), what claude.ai, the Claude app and
   * send_message address it by, from `CLAUDE_CODE_REMOTE_SESSION_ID` with its
   * `cse_` prefix turned into `session_`; null outside a cloud session. It does
   * not change while the session runs, so `session.start` reads it once.
   */
  cloudId?: string | null
  /**
   * The Claude Code session id (a uuid), what `claude --resume <id>` takes and
   * the transcript file is named by, from `$.session.id()`; local and cloud
   * alike. A `/clear` starts a new one, and `session.start` reads it again.
   */
  sessionId?: string | null
}

declare module 'claude-code' {
  interface PluginState {
    'context-gauge': { gauge: Gauge }
  }
}

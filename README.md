# context-gauge

A quiet Claude Code mod that shows how full the context window is and how many minutes are left before the prompt cache goes cold.

- **Terminal:** a dim label at the right of the prompt footer, for example `ctx 42% · cache 55m`.
- **Claude Desktop, the Claude app and claude.ai/code:** a dim band above the prompt, in local and cloud sessions alike. On the left it shows every id the session has, one per line. On the right it shows the same gauge.
  - `local_<uuid>`: the Claude Desktop sidebar id, from `CLAUDE_CODE_HOST_SESSION_ID`. Local desktop sessions only.
  - `Session: <uuid>`: the Claude Code session id, which `claude --resume <id>` takes. Every session has one, and `/clear` starts a new one.
  - `ListAgents: <name>`: the session's live peer name, which `ListAgents` and `SendMessage` use.
  - `Remote: session_01…`: the Remote Control id, which claude.ai, the Claude app and a cloud session's `send_message` use. It is shown only while Remote Control is on.
  - `Cloud: session_01…`: a cloud session's own id, from `CLAUDE_CODE_REMOTE_SESSION_ID` with `cse_` turned into `session_`. Cloud sessions only.

The peer name and the Remote Control id are read from the engine's registry of live sessions, `~/.claude/sessions/<pid>.json`, found through `CLAUDE_CONFIG_DIR`, then `USERPROFILE` on Windows, then `HOME` on Linux and macOS. The mod reads it again every minute and after each turn, so a renamed session or a Remote Control switch shows up without a restart.

The cache countdown assumes a 60-minute prompt cache, which is the subscription default. Sessions on an API key or in usage overage use a 5-minute cache, and the countdown is then too long.

## Install

At the prompt of a terminal session:

```
/plugin install context-gauge --marketplace deniskrasnovjpn/context-gauge
```

From a shell:

```
claude plugin install context-gauge --marketplace deniskrasnovjpn/context-gauge
```

In the desktop app, where `/plugin` does not run, follow these steps:

1. Click **+** next to the prompt box, then **Plugins**.
2. Choose **Add marketplace** and enter `deniskrasnovjpn/context-gauge`.
3. Choose **Add plugin**.

On claude.ai, go to **Customize → Plugins → Add → Add marketplace** and enter `deniskrasnovjpn/context-gauge`.

## Develop

```
claude plugin validate .
claude plugin test .
```

## License

MIT

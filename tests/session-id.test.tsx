import { expect, test } from 'claude-code/testing'

const BAND = {
  plugin: 'context-gauge',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 10,
    bodyColumns: 80,
    scroll: { offset: 0, bodyRows: 10 },
    view: {},
  },
} as const

const HOST = 'local_00000000-1111-4222-8333-444444444444'
const SESSION = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
const BRIDGE = 'session_01ExampleRemoteControlId'
const HOME = 'C:\\Users\\Someone'
// the engine hands a hook the path as Windows spells it
const DIR = `${HOME}\\.claude\\sessions`

type Body = Extract<Parameters<typeof test>[1], (...args: never[]) => unknown>
type On = Parameters<Body>[1]

const engine = (on: On, env: Record<string, string>, files: Record<string, string>, dir = DIR) => {
  on('env.get', (_, e: { name: string }) => ({ value: env[e.name] }))
  on('session.id', () => ({ value: SESSION }))
  on('fs.read', (_, e: { path: string }) => {
    const text = files[e.path]
    if (text === undefined) {
      throw new Error(`ENOENT ${e.path}`)
    }
    return { value: text }
  })
  on('fs.list', () => ({
    value: Object.keys(files).map(path => ({
      name: path.slice(dir.length + 1),
      kind: 'file',
      size: 1,
      mtimeMs: 0,
      isLink: false,
    })),
  }))
  on('clock.now', () => ({ value: 1_000_000 }))
  on('clock.every', () => ({ value: undefined }))
  on('session.usage', () => ({ value: { startedAt: 0, rateLimits: {}, context: { percent: 42, window: 200_000 } } as never }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
}

test('the app band shows the desktop id with the peer name under it, found by pid', async ($, on) => {
  engine(
    on,
    { CLAUDE_CODE_HOST_SESSION_ID: HOST, USERPROFILE: HOME, CLAUDE_PID: '44436' },
    {
      [`${DIR}\\44436.json`]: JSON.stringify({ pid: 44436, sessionId: SESSION, name: 'my-project-c9', bridgeSessionId: BRIDGE }),
      [`${DIR}\\1.json`]: JSON.stringify({ pid: 1, sessionId: 'other', name: 'someone-else' }),
    },
  )
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: HOST }))?.text).toBe(HOST)
  expect((await ui.find({ type: 'Text', text: `Session: ${SESSION}` }))?.text).toBe(`Session: ${SESSION}`)
  expect((await ui.find({ type: 'Text', text: 'ListAgents: my-project-c9' }))?.text).toBe('ListAgents: my-project-c9')
  expect((await ui.find({ type: 'Text', text: `Remote: ${BRIDGE}` }))?.text).toBe(`Remote: ${BRIDGE}`)
  expect(await ui.find({ type: 'Text', text: /someone-else/ })).toBeFalsy()
  expect((await ui.find({ type: 'Text', text: /ctx 42%/ }))?.text).toBe('ctx 42%')
  await ui.unmount()
})

test('without a pid the registry is searched by session id', async ($, on) => {
  engine(
    on,
    { CLAUDE_CODE_HOST_SESSION_ID: HOST, USERPROFILE: HOME },
    {
      [`${DIR}\\1.json`]: JSON.stringify({ pid: 1, sessionId: 'other', name: 'someone-else' }),
      [`${DIR}\\2.json`]: JSON.stringify({ pid: 2, sessionId: SESSION, name: 'my-project-ff' }),
    },
  )
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: 'ListAgents: my-project-ff' }))?.text).toBe('ListAgents: my-project-ff')
  // Remote Control off: no bridgeSessionId in the entry, no Remote line
  expect(await ui.find({ type: 'Text', text: /^Remote: / })).toBeFalsy()
  expect(await ui.find({ type: 'Text', text: /someone-else/ })).toBeFalsy()
  await ui.unmount()
})

test('outside the desktop app with no registry the gauge stays alone', async ($, on) => {
  engine(on, {}, {})
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /^local_/ })).toBeFalsy()
  expect(await ui.find({ type: 'Text', text: /^Cloud: / })).toBeFalsy()
  expect((await ui.find({ type: 'Text', text: /ctx 42%/ }))?.text).toBe('ctx 42%')
  await ui.unmount()
})

// a cloud session (claude.ai/code): Linux, HOME and no USERPROFILE, no desktop id, no Remote Control
const LINUX_DIR = '/root/.claude/sessions'

test('a cloud session shows its session id, peer name and cloud id, the registry found through HOME', async ($, on) => {
  engine(
    on,
    { HOME: '/root', CLAUDE_PID: '105', CLAUDE_CODE_REMOTE_SESSION_ID: 'cse_01ExampleCloudId' },
    {
      [`${LINUX_DIR}/105.json`]: JSON.stringify({ pid: 105, sessionId: SESSION, name: 'test-89' }),
    },
    LINUX_DIR,
  )
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /^local_/ })).toBeFalsy()
  expect((await ui.find({ type: 'Text', text: `Session: ${SESSION}` }))?.text).toBe(`Session: ${SESSION}`)
  expect((await ui.find({ type: 'Text', text: 'ListAgents: test-89' }))?.text).toBe('ListAgents: test-89')
  expect(await ui.find({ type: 'Text', text: /^Remote: / })).toBeFalsy()
  expect((await ui.find({ type: 'Text', text: 'Cloud: session_01ExampleCloudId' }))?.text).toBe('Cloud: session_01ExampleCloudId')
  await ui.unmount()
})

import { expect, mock, test } from 'claude-code/testing'

const NOW = 1_800_000_000_000
const APPS = '/h/Library/Application Support/Claude/claude-code-sessions/a/o'

// One session of the app with everything it reaches: `store` is shared by all sessions, `did` is what it had done.
const setup = async ($: any, on: any, store: Record<string, any> = {}, env: Record<string, string> = {}, files: Record<string, string> = {}, isShown = false, says: Record<string, string> = {}) => {
  const clock = mock.clock(on, { now: NOW })
  files = { [`${APPS}/me.json`]: '{}', ...files }
  const did: string[] = []
  const versions: Record<string, number> = {}
  const times: Record<string, number> = {}
  // Its listener, while there is one, and how often it told the others.
  const ear: { hears?: () => void; key?: () => void; read?: (text: string) => void; rested?: () => void; told: number } = { told: 0 }
  on('session.surfaces', () => ({ value: isShown ? ['desktop'] : [] }) as never)
  on('session.state', (_: any, e: any) => ({ status: e.status }))
  on('session.attach', (_: any, e: any) => ({ clientId: e.clientId }))
  on('session.detach', (_: any, e: any) => ({ clientId: e.clientId }))
  on('process.spawn', async function* (_: any, e: any, next: any) {
    // The one that reads the next keys: it says what they are and ends.
    if (e.argv[0].endsWith('osascript') && e.argv.length === 6) {
      const text = await new Promise<string>(done => {
        ear.read = done
        next.signal.addEventListener('abort', () => done(''), { once: true })
      })
      ear.read = undefined
      if (text) yield { stream: 'stdout', text }
      return { value: { code: 0, signal: null } }
    }
    const isKey = e.argv[0].endsWith('osascript')
    if (isKey) did.push(`key ${e.argv.slice(-2).join(' ')}`)
    let wake = () => {}
    let due = 0
    const hears = () => {
      due++
      wake()
    }
    if (isKey) ear.key = hears
    else ear.hears = hears
    try {
      while (true) {
        while (due > 0) {
          due--
          yield { stream: 'stdout', text: 'x' }
        }
        await new Promise<void>(done => {
          wake = done
          next.signal.addEventListener('abort', () => done(), { once: true })
        })
        if (next.signal.aborted) return { value: { code: 0, signal: null } }
      }
    } finally {
      if (ear.hears === hears) ear.hears = undefined
      if (ear.key === hears) ear.key = undefined
    }
  } as never)
  on('fs.stat', (_: any, e: any) => ({ value: { mtimeMs: times[e.path] ?? NOW } }) as never)
  const count = { reads: 0, writes: 0 }
  // What another session does just before a write of this one.
  const other: { does?: (key: string) => void; runs?: () => Promise<void> } = {}
  on('store.get', (_: any, e: any) => {
    count.reads++
    return { value: store[e.key], version: versions[e.key] ?? 0 }
  })
  on('store.set', (_: any, e: any) => {
    other.does?.(e.key)
    const version = versions[e.key] ?? 0
    if (e.ifVersion !== undefined && e.ifVersion !== version) return { value: { isSet: false, version } }
    count.writes++
    store[e.key] = structuredClone(e.value)
    versions[e.key] = version + 1
    return { value: { isSet: true, version: version + 1 } }
  })
  on('store.delete', (_: any, e: any) => {
    delete store[e.key]
    return { value: undefined } as never
  })
  on('store.keys', () => ({ value: Object.keys(store) }))
  mock.env(on, { HOME: '/h', CLAUDE_CODE_HOST_SESSION_ID: 'me', CLAUDE_CODE_ACCOUNT_UUID: 'a', CLAUDE_CODE_ORGANIZATION_UUID: 'o', ...env })
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('session.usage', () => ({ value: {} }) as never)
  on('fs.list', (_: any, e: any) => {
    const inside = Object.keys(files).filter(f => f.startsWith(`${e.path}/`))
    const names = [...new Set(inside.map(f => f.slice(e.path.length + 1).split('/')[0]!))]
    return { value: names.map(name => ({ name, kind: `${e.path}/${name}` in files ? 'file' : 'dir', size: 1, mtimeMs: times[`${e.path}/${name}`] ?? NOW, isLink: false })) } as never
  })
  on('fs.read', (_: any, e: any) => ({ value: files[e.path] ?? '' }))
  on('fs.exists', (_: any, e: any) => ({ value: e.path in files }))
  on('process.run', async (_: any, e: any) => {
    if (e.argv[0] === 'sleep') await new Promise<void>(done => (ear.rested = done))
    if (e.argv[0].endsWith('notifyutil')) ear.told++
    else if (!/p(grep|kill)$/.test(e.argv[0])) did.push(e.argv.join(' '))
    return { value: { exitCode: e.argv[0].endsWith('pgrep') ? 1 : 0, stdout: says[e.argv[0].split('/').at(-1)] ?? '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('agent.list', () => ({ value: [] }) as never)
  on('turn.abort', (_: any, e: any) => {
    did.push(`abort ${e.turnId}`)
    return { value: undefined }
  })
  on('turn.start', (_: any, e: any) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  on('tool.call', async () => {
    await other.runs?.()
    return { result: {} } as never
  })
  on('prompt.submit', (_: any, e: any) => {
    did.push(`prompt ${e.text.slice(0, 8)}`)
    return { text: e.text } as never
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const pass = async (seconds: number) => {
    for (let i = 0; i < seconds; i++) await clock.advance(1000)
  }
  // Lets what was started go on, without the timer coming round.
  const settle = async (ms = 0) => {
    for (let i = 0; i < 30; i++) await clock.advance(i === 0 ? ms : 0)
  }
  const write = (path: string, json: object) => {
    files[path] = JSON.stringify(json)
    times[path] = (times[path] ?? NOW) + 1
  }
  return { store, did, count, pass, versions, other, ear, settle, write }
}
const start = ($: any, turnId: string) => $.turn.start({ text: 'go', turnId })
const end = ($: any, turnId: string) => $.turn.complete({ turnId, reason: 'answer', answer: '' })

test('a paused session does not run, also right after a start or when it was paused from elsewhere', async ($, on) => {
  const { store, did, pass } = await setup($, on, { paused: { me: 'paused' } })
  await start($, 't1')
  await pass(6)
  expect(did).toEqual(['abort t1'])
  await end($, 't1')

  store.paused = {}
  await start($, 't2')
  await pass(1)
  store.paused = { me: 'paused' }
  await pass(11)
  expect(did).toEqual(['abort t1', 'abort t2'])
})

test('only the person wakes a paused session', async ($, on) => {
  const { store, did } = await setup($, on, { paused: { me: 'paused' } })
  for (const kind of ['sdk', 'unclassified', 'task-notification', 'scheduled-trigger', 'peer-send-message', 'plugin', undefined]) {
    await $.prompt.submit({ text: 'news', ...(kind && { origin: { kind } }) } as never)
    expect(store.paused).toEqual({ me: 'paused' })
  }
  await start($, 't1')
  expect(did.at(-1)).toBe('abort t1')
  await end($, 't1')
  for (const kind of ['composer', 'bridge']) {
    store.paused = { me: 'paused' }
    await $.prompt.submit({ text: 'go on', origin: { kind } } as never)
    expect(store.paused).toEqual({})
    await start($, kind)
    expect(did).not.toContain(`abort ${kind}`)
    await end($, kind)
  }
})

test('a resumed turn that fails at once does not leave the session resuming', async ($, on) => {
  const { store, did, pass } = await setup($, on, { paused: { me: 'resume' } })
  await pass(1)
  expect(did).toEqual(['prompt Continue'])
  await start($, 't1')
  await end($, 't1')
  expect(store.paused).toEqual({})
  // And it can be paused and resumed again.
  store.paused = { me: 'resume' }
  await pass(11)
  expect(did).toEqual(['prompt Continue', 'prompt Continue'])
})

test('a claude that a command of the session started leaves the session alone', async ($, on) => {
  const { store, did, count, pass } = await setup($, on, { paused: { me: 'resume' } }, { CLAUDE_CODE_CHILD_SESSION: '1' })
  await start($, 't1')
  await pass(6)
  expect(did).toEqual([])
  expect(store.paused).toEqual({ me: 'resume' })
  expect(count).toEqual({ reads: 0, writes: 0 })
})

test('what a background job was doing is forgotten once it ended', async ($, on) => {
  const { store, pass } = await setup($, on)
  await start($, 't1')
  await $.tool.call({ tool: 'Bash', command: 'x', description: 'Build it', run_in_background: true } as never)
  await end($, 't1')
  await pass(2)
  expect(store['turn:me']).toMatchObject({ step: 'Building it' })
  await pass(20)
  expect(store['turn:me']).toBe(undefined)
})

test('one session scans, the others read the board, and nothing is written while nothing changes', async ($, on) => {
  const files = { [`${APPS}/local_x.json`]: JSON.stringify({ title: 'Asks', cwd: '/garden', standingAsk: { at: NOW - 5 } }) }
  const { store, count, pass } = await setup($, on, {}, {}, files)
  await pass(11)
  expect(store.board.notes.map((n: any) => n.id)).toEqual(['local_x'])
  count.reads = count.writes = 0
  await pass(10)
  // The claim alone.
  expect(count.writes).toBe(1)

  // Another session keeps claiming the board.
  let later = NOW
  count.reads = 0
  for (let i = 0; i < 4; i++) {
    store.board = { ...store.board, at: (later += 10_000) + 20_000 }
    await pass(10)
  }
  // The board, whether it is paused, and whether something is asked of it.
  expect(count.reads).toBe(12)
})

test('two sessions that write at once both get through', async ($, on) => {
  const { store, versions, other } = await setup($, on, { paused: { me: 'paused' } })
  // The other one pauses itself just as this one takes its own pause out.
  other.does = key => {
    if (key !== 'paused') return
    other.does = undefined
    store.paused = { ...store.paused, other: 'paused' }
    versions.paused = (versions.paused ?? 0) + 1
  }
  await $.prompt.submit({ text: 'go on', origin: { kind: 'composer' } } as never)
  expect(store.paused).toEqual({ other: 'paused' })
})

test('leftovers are taken out, but a session paused long ago stays paused', async ($, on) => {
  const store = { scan: {}, seen: {}, 'step:old': {}, 'turn:gone': {}, 'turn:here': {}, dismissed: { gone: 1, local_x: 1 }, paused: { gone: 'paused', local_x: 'paused' }, folded: ['local_x'] }
  const files = {
    [`${APPS}/local_x.json`]: JSON.stringify({ title: 'X' }),
    '/h/.claude/sessions/12.json': JSON.stringify({ hostSessionId: 'here', status: 'busy' }),
  }
  const { pass } = await setup($, on, store, {}, files)
  await pass(1)
  expect(Object.keys(store).sort()).toEqual(['board', 'dismissed', 'folded', 'paused', 'records', 'turn:here'])
  expect(store.dismissed).toEqual({ local_x: 1 } as never)
  expect(store.paused).toEqual({ local_x: 'paused' } as never)
})

test('an unknown motion leaves the bar standing, and only a number goes to the script for Chrome', async ($, on) => {
  on('clock.now', () => ({ value: 1 }))
  const row = (id: string, tab: string) => ({ id, title: id, project: 'p', kind: 'working', at: 1, step: '', body: 'juggle', detail: '', isBackground: false, isCurrent: false, canPause: true, isChrome: true, tab })
  const state: Record<string, unknown> = { notes: { shape: 'notes-7', value: [row('good', '42'), row('bad', '-e do shell script "id"')] } }
  on('state.get', (_, e) => ({ value: { value: state[e.key], version: 1 } }))
  const ran: string[] = []
  on('process.run', (_, e) => {
    ran.push(`${e.argv[0]} ${e.argv.at(-1)}`)
    return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  const props = { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 120, scroll: { offset: 0, bodyRows: 10 }, view: {} }
  const bar = await $.ui.mount({ plugin: 'session-notifications', component: 'AbovePrompt', requestId: 'above', surface: 'desktop', props } as never)
  expect(await bar.find({ type: 'Button', key: 'open-good' })).toBeTruthy()
  await bar.press({ key: 'tab-bad' })
  expect(ran).toEqual(['/usr/bin/open Google Chrome'])
  await bar.press({ key: 'tab-good' })
  expect(ran.slice(1)).toEqual(['/usr/bin/osascript 42', '/usr/bin/open Google Chrome'])
  await bar.unmount()
})

const ME = { CLAUDE_CODE_HOST_SESSION_ID: 'local_me' }

test('a step is with the other sessions at once, also if another one just wrote the board', async ($, on) => {
  const files = { [`${APPS}/local_me.json`]: JSON.stringify({ title: 'Mine' }), '/h/.claude/sessions/1.json': JSON.stringify({ hostSessionId: 'local_me', status: 'busy' }) }
  const { store, ear, pass, settle, other, versions } = await setup($, on, {}, ME, files)
  await pass(2)
  await start($, 't1')
  await settle(300)
  expect(store.board.notes[0]).toMatchObject({ id: 'local_me', step: 'Thinking' })
  const told = ear.told
  other.does = key => {
    if (key !== 'board') return
    other.does = undefined
    versions.board!++
  }
  other.runs = async () => {
    await settle(300)
    expect(store.board.notes[0]).toMatchObject({ step: 'Reading a.ts' })
  }
  await $.tool.call({ tool: 'Read', file_path: '/a.ts' } as never)
  expect(ear.told).toBeGreaterThan(told)
})

test('only a session that is on screen, runs or is paused listens', async ($, on) => {
  const { ear, store, pass, settle } = await setup($, on)
  await pass(2)
  expect(ear.hears).toBe(undefined)
  store.board = { ...store.board, limit: 'new' }
  await $.session.attach({ surface: 'desktop', clientId: 'c' } as never)
  await settle()
  expect(ear.hears).toBeTruthy()
  await $.session.detach({ surface: 'desktop', clientId: 'c', reason: 'detach' } as never)
  await settle()
  expect(ear.hears).toBe(undefined)
  await $.session.state({ status: 'busy' })
  await settle()
  expect(ear.hears).toBeTruthy()
  await $.session.state({ status: 'idle' })
  await settle()
  expect(ear.hears).toBe(undefined)
  store.paused = { me: 'paused' }
  await pass(10)
  expect(ear.hears).toBeTruthy()
})

test('a pause from another session stops the turn at once', async ($, on) => {
  const { did, ear, store, pass, settle } = await setup($, on)
  await pass(2)
  await start($, 't1')
  await settle(300)
  store.paused = { me: 'now' }
  ear.hears!()
  await settle(300)
  expect(did).toEqual(['abort t1'])
  expect(store.paused).toEqual({ me: 'paused' })
})

test('the end of a turn, and then its question, show as soon as the files say so', async ($, on) => {
  const proc = '/h/.claude/sessions/1.json'
  const files = { [`${APPS}/local_me.json`]: JSON.stringify({ title: 'Mine' }), [proc]: JSON.stringify({ hostSessionId: 'local_me', status: 'busy' }) }
  const { store, did, pass, settle, write } = await setup($, on, {}, ME, files)
  await pass(2)
  write(proc, { hostSessionId: 'local_me', status: 'idle' })
  write(`${APPS}/local_me.json`, { title: 'Mine', lastTurnEdgeAt: NOW + 2000 })
  await $.session.state({ status: 'idle' })
  await settle(50)
  expect(store.board.notes[0]).toMatchObject({ kind: 'done' })
  expect(did).toEqual([])
  write(`${APPS}/local_me.json`, { title: 'Mine', lastTurnEdgeAt: NOW + 2000, postTurnSummary: { status_category: 'blocked', needs_action: 'Which color?' } })
  await settle(300)
  await settle(300)
  expect(store.board.notes[0]).toMatchObject({ kind: 'ask', detail: 'Which color?' })
  expect(did).toEqual(['/usr/bin/afplay -v 0.5 /System/Library/Sounds/Submarine.aiff'])
})

test('the dots of a session that stops turn into its robot once', async ($, on) => {
  const proc = '/h/.claude/sessions/1.json'
  const files = { [`${APPS}/local_me.json`]: JSON.stringify({ title: 'Mine' }), [proc]: JSON.stringify({ hostSessionId: 'local_me', status: 'busy' }) }
  const { store, pass, settle, write } = await setup($, on, { isOpen: true }, ME, files)
  await pass(2)
  const props = { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 120, scroll: { offset: 0, bodyRows: 10 }, view: {} }
  const drawn = async (alt = '') => {
    const bar = await $.ui.mount({ plugin: 'session-notifications', component: 'AbovePrompt', requestId: 'above', surface: 'desktop', props } as never)
    const all = await bar.findAll({ type: 'Svg' })
    await bar.unmount()
    return all.map((s: any) => s.props).find((p: any) => (alt ? p.alt === alt : /^(Robot|Working)/.test(p.alt)))
  }
  expect((await drawn()).alt).toBe('Working')
  write(proc, { hostSessionId: 'local_me', status: 'idle' })
  await $.session.state({ status: 'idle' })
  await settle(50)
  // The app has yet to write down that the turn ended.
  expect(await drawn()).toBe(undefined)
  write(`${APPS}/local_me.json`, { title: 'Mine', lastTurnEdgeAt: NOW + 2000 })
  await settle(300)
  const growing = await drawn()
  expect(growing).toMatchObject({ isInteractive: true, width: 34, height: 26 })
  expect(growing.source).toContain('class="dot')
  // The other sessions see the robot, not how far this bar is.
  expect(store.board.notes[0].from).toBe(undefined)
  await pass(8)
  const there = await drawn()
  expect(there.alt).toBe(growing.alt)
  expect(there.source).not.toContain('class="dot')
  // A next message, and it works again.
  write(proc, { hostSessionId: 'local_me', status: 'busy' })
  await $.session.state({ status: 'busy' })
  await settle(50)
  expect((await drawn('Going on')).source).toContain('reverse')
  await pass(3)
  expect((await drawn()).alt).toBe('Working')
  write(proc, { hostSessionId: 'local_me', status: 'idle' })
  await $.session.state({ status: 'idle' })
  await pass(11)
  store.off = ['motion', 'line']
  await pass(11)
  const still = await drawn()
  expect(still.source).not.toContain('animation')
  // One line per session leaves less room, for the box as well as for what is in it.
  expect(still).toMatchObject({ width: 26, height: 20 })
  expect(still.source).toContain('width="26" height="20"')
})

test('a session leaves the bar once its robot has, for good or for later, and at once without animations', async ($, on) => {
  const at = NOW - 5
  const files = Object.fromEntries(['a', 'b', 'c'].map(id => [`${APPS}/local_${id}.json`, JSON.stringify({ title: id, cwd: '/x', standingAsk: { at } })]))
  const { store, pass, settle, write } = await setup($, on, { isOpen: true }, {}, files)
  await pass(2)
  const props = { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 120, scroll: { offset: 0, bodyRows: 10 }, view: {} }
  let count = 0
  const mount = () => $.ui.mount({ plugin: 'session-notifications', component: 'AbovePrompt', requestId: `above${count++}`, surface: 'desktop', props } as never)
  // Clicks, and gives back what waits for the end of it.
  const press = async (key: string) => {
    const bar = await mount()
    const done = bar.press({ key })
    await settle()
    return async () => {
      await done
      await bar.unmount()
    }
  }
  const seen = async () => {
    const bar = await mount()
    const rows = (await bar.findAll({ type: 'Button' })).map((b: any) => b.props.key).filter((k: string) => /^(open|dismiss|later)-local/.test(k))
    const out = (await bar.findAll({ type: 'Svg' })).map((s: any) => s.props.alt).filter((t: string) => /leaving|box/.test(t))
    await bar.unmount()
    return [...rows, ...out].join(' ')
  }
  const row = (id: string) => `open-local_${id} later-local_${id} dismiss-local_${id}`
  expect(await seen()).toBe(['a', 'b', 'c'].map(row).join(' '))

  let done = await press('dismiss-local_a')
  await settle(500)
  // No second click while it goes.
  expect(await seen()).toBe(`open-local_a ${row('b')} ${row('c')} Robot leaving`)
  expect(store.dismissed).toBe(undefined)
  await settle(600)
  await done()
  expect(store.dismissed).toEqual({ local_a: at })
  expect(await seen()).toBe(`${row('b')} ${row('c')}`)

  // The clock asks for a time first.
  await (await press('later-local_b'))()
  expect(store.later ?? {}).toEqual({})
  done = await press('remind-none')
  await settle(500)
  expect(await seen()).toBe(`open-local_b ${row('c')} Robot in a box`)
  await settle(900)
  await done()
  expect(await seen()).toBe(row('c'))
  expect(store.later.local_b).toMatchObject({ title: 'b', project: 'x' })
  await pass(25)
  expect(await seen()).toBe(row('c'))
  expect(Object.keys(store.later)).toEqual(['local_b'])
  // Something new: back in the bar, and no longer for later.
  write(`${APPS}/local_b.json`, { title: 'b', cwd: '/x', lastTurnEdgeAt: NOW + 3_600_000 })
  await pass(11)
  expect(await seen()).toBe(`${row('c')} ${row('b')}`)
  expect(store.later).toEqual({})

  store.off = ['motion']
  await pass(11)
  done = await press('dismiss-local_c')
  await done()
  expect(store.dismissed.local_c).toBe(at)
})

test('what an earlier version archived is on the list for later, and not in the bar as well', async ($, on) => {
  const old = { local_z: { title: 'z', project: 'x', text: '', at: NOW } }
  const { store, pass, write } = await setup($, on, { archived: old })
  // Out of the app's archive again, with what it finished before that.
  write(`${APPS}/local_z.json`, { title: 'z', cwd: '/x', lastTurnEdgeAt: NOW - 1000 })
  await pass(12)
  expect(store.later).toEqual(old)
  expect(store.archived).toBe(undefined)
  expect(Object.keys(store.records.apps)).toContain('local_z')
  expect(store.board.notes.map((n: any) => n.id)).not.toContain('local_z')
  const bar = await $.ui.mount({ plugin: 'session-notifications', component: 'AbovePrompt', requestId: 'above', surface: 'desktop', props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 120, scroll: { offset: 0, bodyRows: 10 }, view: {} } } as never)
  if (await bar.find({ type: 'Button', key: 'toggle' })) await bar.press({ key: 'toggle' })
  await bar.press({ key: 'later-view' })
  await bar.press({ key: 'forget-local_z' })
  await bar.unmount()
  await pass(12)
  expect(store.later).toEqual({})
  expect(store.board.notes.map((n: any) => n.id)).not.toContain('local_z')
})

test('of two sessions that scan at the same time, one plays the sound', async ($, on) => {
  const { store, did, pass, write, versions, other } = await setup($, on)
  await pass(2)
  write(`${APPS}/local_x.json`, { title: 'Asks', standingAsk: { at: NOW + 5000 } })
  // The other one found the same, and writes it first.
  other.does = key => {
    if (key !== 'records') return
    other.does = undefined
    store.records = { ...store.records, apps: { ...store.records.apps, local_x: { mtime: NOW + 1, title: 'Asks', project: '', edge: 0, ask: NOW + 5000, isBlocked: false, isArchived: false, question: '', summary: '', parent: '' } } }
    versions.records!++
  }
  await pass(20)
  expect(other.does).toBe(undefined)
  expect(store.board.notes.map((n: any) => n.id)).toEqual(['local_x'])
  expect(did).toEqual([])
})

const PROPS = { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 120, scroll: { offset: 0, bodyRows: 10 }, view: {} }
let drawn = 0
const mountOn = ($: any) => $.ui.mount({ plugin: 'session-notifications', component: 'AbovePrompt', requestId: `new${drawn++}`, surface: 'desktop', props: PROPS } as never)
const texts = async ($: any) => {
  const bar = await mountOn($)
  const menu = (await bar.findAll({ type: 'Client' })).find((c: any) => c.key.startsWith('menu-'))
  const found = [...(await bar.findAll({ type: 'Text' })), ...(menu ? await bar.findAll({ type: 'Text', in: menu.key }) : [])]
  const all = found.map((t: any) => t.text).join(' / ')
  await bar.unmount()
  return all
}
const pressOn = async ($: any, key: string) => {
  const bar = await mountOn($)
  await bar.press({ key })
  await bar.unmount()
}

test('a session is paused near the 5-hour limit, says until when, and goes on after it', async ($, on) => {
  const reset = NOW + 120_000
  const running = { '/h/.claude/sessions/1.json': JSON.stringify({ hostSessionId: 'local_me', status: 'busy', statusUpdatedAt: NOW - 1000 }), [`${APPS}/local_me.json`]: JSON.stringify({ title: 'Mine', cwd: '/garden' }) }
  const usage = { reset, from: 0, percent: 80, isPaid: false, by: {} }
  const { store, did, pass } = await setup($, on, { isOpen: true, usage, options: { pauseAt: 90 } }, { CLAUDE_CODE_HOST_SESSION_ID: 'local_me' }, running)
  await start($, 't1')
  await pass(12)
  expect(did.filter(d => d.startsWith('abort'))).toEqual([])
  store.usage = { ...usage, percent: 91 }
  await pass(22)
  expect(did).toContain('abort t1')
  expect(store.paused).toEqual({ local_me: 'paused' })
  await end($, 't1')
  await pass(11)
  expect(await texts($)).toMatch(/paused until \d+:\d\d/)
  expect(did.some(d => d.startsWith('prompt'))).toBe(false)
  // The window ends, and a minute later it goes on, once.
  await pass(170)
  expect(did.filter(d => d.startsWith('prompt'))).toEqual(['prompt Continue'])
  expect(store.hold).toBe(null)
})

test('a session put away until a time comes back then, × can be undone, and it opens', async ($, on) => {
  const files = { [`${APPS}/local_a.json`]: JSON.stringify({ title: 'Garden work', cwd: '/x', standingAsk: { at: NOW - 5 } }) }
  const { store, did, pass, settle } = await setup($, on, { isOpen: true, off: ['motion'] }, {}, files)
  await pass(2)
  await pressOn($, 'later-local_a')
  // What is no time says so and changes nothing.
  let bar = await mountOn($)
  await bar.input({ key: 'remind-at', text: 'soon' })
  await bar.unmount()
  expect(await texts($)).toContain('Not a time to come')
  bar = await mountOn($)
  await bar.input({ key: 'remind-at', text: '2 min' })
  await bar.unmount()
  expect(store.later.local_a).toMatchObject({ title: 'Garden work', kind: 'ask', due: expect.any(Number) })
  await pass(60)
  expect(store.board.notes).toEqual([])
  expect(Object.keys(store.board.later)).toEqual(['local_a'])
  const sounds = () => did.filter(d => d.includes('afplay')).length
  const before = sounds()
  await pass(80)
  expect(store.board.notes).toMatchObject([{ id: 'local_a', kind: 'ask', isReminder: true }])
  expect(store.board.later).toEqual({})
  expect(sounds()).toBe(before + 1)
  // Without Later there is nothing that comes back.
  store.off = ['motion', 'later']
  await pass(11)
  expect(store.board.notes).toEqual([])
  store.off = ['motion']
  await pass(11)
  expect(store.board.notes.length).toBe(1)
  await pressOn($, 'open-local_a')
  expect(did.at(-1)).toBe('/usr/bin/open claude://claude.ai/epitaxy/local_a')

  await pressOn($, 'dismiss-local_a')
  expect([store.later, store.board.notes]).toEqual([{}, []])
  // The bar stays for the way back, though nothing else is in it.
  await pressOn($, 'undo')
  expect(store.board.notes).toMatchObject([{ id: 'local_a', isReminder: true }])
  await pressOn($, 'dismiss-local_a')
  await settle(9000)
  bar = await mountOn($).catch(() => undefined)
  expect(await bar?.find({ type: 'Button', key: 'undo' })).toBeFalsy()
  await bar?.unmount()
})

test('the shortcut opens the next session that needs the person, and follows the settings', async ($, on) => {
  const ask = (title: string, at: number) => JSON.stringify({ title, cwd: '/x', standingAsk: { at } })
  const files = { [`${APPS}/local_me.json`]: ask('Mine', NOW - 5), [`${APPS}/local_a.json`]: ask('A', NOW - 6), [`${APPS}/local_b.json`]: JSON.stringify({ title: 'B', cwd: '/x', lastTurnEdgeAt: NOW + 3_600_000 }) }
  const { store, did, ear, pass, settle, write } = await setup($, on, { isOpen: true }, { CLAUDE_CODE_HOST_SESSION_ID: 'local_me' }, files, true)
  await pass(3)
  expect(did.filter(d => d.startsWith('key'))).toEqual(['key 45 6144'])
  const opened = () => did.filter(d => d.includes('/usr/bin/open'))
  ear.key!()
  await settle()
  expect(opened()).toEqual(['/usr/bin/open claude://claude.ai/epitaxy/local_a'])
  // Another session on screen heard it too, and was first.
  const { jumped } = store
  store.jumped = NOW + 3600_000
  ear.key!()
  await settle()
  expect(opened().length).toBe(1)
  // With nobody asking, it stays where it is: B is only finished.
  store.jumped = jumped
  write(`${APPS}/local_a.json`, { title: 'A', cwd: '/x', lastTurnEdgeAt: NOW + 3_600_000 })
  await pass(22)
  expect(store.board.notes.map((n: any) => `${n.title} ${n.kind}`).sort()).toEqual(['A done', 'B done', 'Mine ask'])
  ear.key!()
  await settle()
  expect(opened().length).toBe(1)

  // The next keys that are pressed become the shortcut. Pressing the old one then opens nothing.
  await pressOn($, 'settings')
  const jumps = ear.key!
  await pressOn($, 'shortcut')
  await settle()
  expect(await texts($)).toContain('Press the keys')
  write(`${APPS}/local_a.json`, { title: 'A', cwd: '/x', standingAsk: { at: NOW + 3_700_000 } })
  store.jumped = 0
  await pass(22)
  jumps()
  await settle()
  expect(opened().length).toBe(1)
  ear.read!('806\n')
  await settle()
  expect(store.options.shortcut).toBe('shift+cmd+j')
  expect(await texts($)).not.toContain('Press the keys')
  await pass(11)
  expect(did.filter(d => d.startsWith('key'))).toEqual(['key 45 6144', 'key 38 768'])
  // Escape, Cancel and leaving the settings change nothing.
  for (const stop of [() => ear.read!('53\n'), () => pressOn($, 'shortcut'), () => pressOn($, 'settings-done')]) {
    await pressOn($, 'shortcut')
    await settle()
    expect(ear.read).toBeTruthy()
    await stop()
    await settle()
    expect(ear.read).toBe(undefined)
    expect(store.options.shortcut).toBe('shift+cmd+j')
  }
  await pressOn($, 'settings')
  await pressOn($, 'shortcut-off')
  await pass(11)
  expect(ear.key).toBe(undefined)
})

test('sessions are listed per project, and the settings are kept', async ($, on) => {
  const ask = (title: string, cwd: string, at: number) => JSON.stringify({ title, cwd, standingAsk: { at } })
  const files = { [`${APPS}/local_a.json`]: ask('A', '/garden', NOW - 5), [`${APPS}/local_b.json`]: ask('B', '/kitchen', NOW - 6), [`${APPS}/local_c.json`]: ask('C', '/garden', NOW - 7) }
  const kept = (title: string, project: string, due?: number) => ({ title, project, text: '', at: NOW, due })
  const later = { local_x: kept('X', 'garden'), local_y: kept('Y', '', NOW + 86_400_000), local_z: kept('Z', 'garden', NOW + 172_800_000) }
  const { store, pass } = await setup($, on, { isOpen: true, later }, {}, files)
  await pass(2)
  await pressOn($, 'settings')
  await pressOn($, 'show-byProject')
  const bar = await mountOn($)
  await bar.select({ key: 'pauseAt', value: '90' })
  await bar.select({ key: 'remindAfter', value: '0' })
  await bar.unmount()
  await pressOn($, 'settings-done')
  expect(store.options).toEqual({ pauseAt: 90, remindAfter: 0, shortcut: 'ctrl+option+n', shown: 0, byProject: true })
  expect(await texts($)).toMatch(/garden \/ A \/ .*C \/ .*kitchen \/ B/)
  expect((await texts($)).match(/garden/g)?.length).toBe(1)

  // The list for later too, with the first reminder on top.
  await pressOn($, 'later-view')
  expect(await texts($)).toMatch(/No folder \/ Y \/ .*garden \/ Z \/ .*X \//)
  expect((await texts($)).match(/garden/g)?.length).toBe(1)
})

test('a right-click opens the menu of a session, and the app does what is picked', async ($, on) => {
  const OLD = '11111111-2222-4333-8444-555555555555'
  const files = {
    [`${APPS}/local_a.json`]: JSON.stringify({ title: 'Recipes', cwd: '/kitchen', cliSessionId: OLD, standingAsk: { at: NOW - 5 } }),
    [`${APPS}/local_b.json`]: JSON.stringify({ title: 'Garden', cwd: '/gone', standingAsk: { at: NOW - 6 } }),
    '/kitchen': '',
    '/Applications/iTerm.app': '',
  }
  const calls: string[] = []
  const says: Record<string, string> = { archive_session: 'Refused: it is still working.' }
  on('mcp.call', (_: any, e: any) => {
    calls.push(`${e.tool} ${JSON.stringify(e.args ?? e.arguments ?? e.input)}`)
    return { value: { content: [{ type: 'text', text: says[e.tool] ?? 'ok' }], isError: false } } as never
  })
  const NEW = '99999999-2222-4333-8444-555555555555'
  const copied: string[] = []
  on('ui.copy', (_: any, e: any) => {
    copied.push(`${e.surface} ${e.text}`)
    return { value: { isCopied: true } } as never
  })
  const box = { text: 'half a question' }
  on('prompt.read', () => ({ value: { text: box.text, cursor: 0 } }) as never)
  on('prompt.fill', (_: any, e: any) => {
    box.text = e.text
    return { isFilled: true, text: e.text, cursor: 0 } as never
  })
  const { did, pass, store, write } = await setup($, on, { isOpen: true }, {}, files, false, { find: `/h/.claude/projects/k/${OLD}.jsonl\n`, uuidgen: `${NEW.toUpperCase()}\n` })
  await pass(2)
  const point = async (key: string, ...events: object[]) => {
    const bar = await mountOn($)
    const row = await bar.find({ type: 'Client', key })
    expect(row).toBeTruthy()
    // As text it would be one line high, and the second line of the row would hear nothing.
    if (key.startsWith('press-')) expect((row as any).props.height).toBeGreaterThan(2)
    await bar.resize({ in: key, columns: 80, rows: 2 } as never)
    for (const e of events) await bar.pointer({ in: key, x: 1, y: 0, ...e } as never)
    await bar.unmount()
  }
  const down = (button: string, more = {}) => ({ type: 'down', button, ...more })
  const up = (button: string, more = {}) => ({ type: 'up', button, ...more })

  // The left button opens it as soon as it goes down, and a double click does that once.
  await point('press-local_a', down('middle'), up('middle'))
  expect(did.filter(d => d.includes('/usr/bin/open'))).toEqual([])
  await point('press-local_a', down('left'))
  await point('press-local_b', down('left'), up('left'), down('left'), up('left'))
  expect(did.filter(d => d.includes('/usr/bin/open'))).toEqual(['/usr/bin/open claude://claude.ai/epitaxy/local_a', '/usr/bin/open claude://claude.ai/epitaxy/local_b'])
  // The row lights up at once, and not for ever.
  const lit = await mountOn($)
  const isLit = async () => JSON.stringify(await lit.find({ in: 'press-local_a', type: 'Box' } as never) ?? '').includes('#8080802b')
  await lit.pointer({ in: 'press-local_a', x: 1, y: 0, ...down('left') } as never)
  expect(await isLit()).toBe(true)
  await lit.advance(1000)
  expect(await isLit()).toBe(false)
  await lit.unmount()

  await point('press-local_a', down('right'), up('right'))
  for (const label of ['Open in', 'Rename', 'Copy session ID', 'Nest under', 'Fork', 'Archive', 'Delete']) expect(await texts($)).toContain(label)
  await pressOn($, 'menu-copy')
  expect(copied).toEqual([`desktop ${OLD}`])
  expect(await texts($)).toContain('Session ID copied')
  expect(await texts($)).not.toContain('Fork')

  // Ctrl and a click does the same, and once more closes it.
  await point('press-local_a', down('left', { ctrl: true }), up('left', { ctrl: true }))
  expect(await texts($)).toContain('Fork')
  await point('press-local_a', down('right'))
  expect(await texts($)).not.toContain('Fork')

  // It closes when the mouse went off it for a moment.
  const over = async (key: string, ...types: string[]) => {
    const bar = await mountOn($)
    for (const type of types) {
      if (type.startsWith('+')) await bar.advance(Number(type))
      else await bar.pointer({ in: key, type, x: 1, y: 0 } as never)
    }
    const isOpen = (await texts($)).includes('Fork')
    await bar.unmount()
    return isOpen
  }
  await point('press-local_a', down('right'))
  expect(await over('menu-local_a', 'enter', 'move', 'leave', '+400', 'enter', '+20000')).toBe(true)
  // Scrolled away under a mouse that is still, it stays, but not for ever.
  expect(await over('menu-local_a', 'enter', 'leave', '+5000')).toBe(true)
  expect(await over('menu-local_a', 'enter', 'leave', '+9000')).toBe(false)
  await point('press-local_a', down('right'))
  expect(await over('menu-local_a', 'enter', 'move', 'leave', '+800')).toBe(false)
  // The same for the row it belongs to.
  await point('press-local_a', down('right'))
  const row = await mountOn($)
  await row.pointer({ in: 'press-local_a', type: 'leave', x: 1, y: 0 } as never)
  await row.advance(5000)
  expect(await texts($)).toContain('Fork')
  await row.pointer({ in: 'press-local_a', type: 'move', x: 1, y: 0 } as never)
  await row.pointer({ in: 'press-local_a', type: 'leave', x: 1, y: 0 } as never)
  await row.advance(800)
  expect(await texts($)).not.toContain('Fork')
  await row.unmount()

  // The mouse picks what it is on: the third line under the first divider is Fork, the divider itself is nothing.
  const click = (y: number, x = 3) => [{ ...down('left'), x, y, fine: { x, y } }, { ...up('left'), x, y, fine: { x, y } }]
  await point('press-local_a', down('right'))
  await point('menu-local_a', ...click(3.3))
  expect(await texts($)).toContain('Fork')
  await point('menu-local_a', ...click(4))
  expect(copied.length).toBe(2)
  await point('press-local_a', down('right'))
  await point('menu-local_a', ...click(1))
  expect(await texts($)).toContain('iTerm2')
  await point('menu-local_a', ...click(1, 30))
  expect(calls.pop()).toContain('open_session_in {"session_id":"local_a","target":"split"}')

  // Under another one, and on its own again.
  await point('press-local_b', down('right'))
  await pressOn($, 'menu-nest')
  await pressOn($, 'menu-under:local_a')
  expect(store.nested).toEqual({ local_b: 'local_a' })
  expect(store.board.notes.find((n: any) => n.id === 'local_b').parent).toBe('local_a')
  await point('press-local_a', down('right'))
  await pressOn($, 'menu-nest')
  expect(await texts($)).toContain('There is no other session')
  await point('press-local_b', down('right'))
  await pressOn($, 'menu-nest')
  await pressOn($, 'menu-under:')
  expect(store.board.notes.find((n: any) => n.id === 'local_b').parent).toBe('')

  // A second session gets a copy of the conversation, and the app opens that.
  await point('press-local_a', down('right'))
  await pressOn($, 'menu-fork')
  const forked = did.slice(-4)
  expect(forked[0]).toContain(`/h/.claude/projects -maxdepth 2 -name ${OLD}.jsonl`)
  expect(forked[2]).toContain(`/h/.claude/projects/k/${OLD}.jsonl /h/.claude/projects/k/${NEW}.jsonl`)
  expect(forked[2]).toContain('"customTitle":"Recipes (fork)"')
  expect(forked[3]).toBe(`/usr/bin/open claude://resume?session=${NEW}`)
  await point('press-local_b', down('right'))
  await pressOn($, 'menu-fork')
  expect(await texts($)).toContain('The conversation of this session was not found')

  // Not loaded, a session is asked through the app. A loaded one gets it from its own mod.
  write(`${APPS}/local_c.json`, { title: 'Oven', cwd: '/kitchen/.claude/worktrees/oven', standingAsk: { at: NOW - 7 } })
  write(`${APPS}/local_d.json`, { title: 'Boat', cwd: '/other/kitchen', standingAsk: { at: NOW - 8 } })
  await pass(22)
  await point('press-local_a', down('right'))
  await pressOn($, 'menu-send')
  // Only to the same project folder, or a worktree of it. Not to another folder with the same name.
  const listed = (await texts($)).split('Delete')[1]
  expect(listed).toContain('Oven')
  for (const title of ['Recipes', 'Garden', 'Boat']) expect(listed).not.toContain(title)
  // Nothing goes out before the person has read it and said yes.
  await pressOn($, 'menu-to:local_c')
  const asked = await texts($)
  expect(asked).toContain('Send findings to Oven?')
  expect(asked).toContain('Send your findings to the session')
  expect(asked).not.toContain('have no folder')
  await pressOn($, 'menu-cancel')
  expect(calls).toEqual([])
  await point('press-local_a', down('right'))
  await pressOn($, 'menu-send')
  await pressOn($, 'menu-to:local_c')
  await pressOn($, 'menu-yes')
  const sent = calls.pop()!
  expect(sent).toMatch(/^send_message .*"session_id":"local_a".*Oven.*local_c/)
  // What was sent is what was shown.
  expect(asked).toContain(JSON.parse(sent.slice(sent.indexOf('{'))).message.split('The request is: ')[1])
  expect(await texts($)).toContain('Asked to send its findings to Oven')
  await point('press-local_b', down('right'))
  await pressOn($, 'menu-send')
  expect(await texts($)).toContain('no other session of this project')
  await pressOn($, 'menu-send')
  await point('press-local_b', down('right'))

  // Deleting is only written down, never over something that was typed.
  await point('press-local_a', down('right'))
  await pressOn($, 'menu-delete')
  await pressOn($, 'menu-write')
  expect(box.text).toBe('half a question')
  box.text = ''
  await point('press-local_a', down('right'))
  await pressOn($, 'menu-delete')
  await pressOn($, 'menu-write')
  expect(box.text).toContain('local_a')
  expect(calls).toEqual([])

  await point('press-local_a', down('right'))
  await pressOn($, 'menu-rename')
  const bar = await mountOn($)
  await bar.input({ key: 'menu-title', text: ' Soups ' })
  await bar.unmount()
  expect(calls.at(-1)).toContain('set_session_title {"session_id":"local_a","title":"Soups"}')
  // Here at once, not after the next scan. Refused, the old name comes back.
  expect(await texts($)).toContain('Soups')
  expect(store.board.notes.map((n: any) => n.title)).toContain('Soups')
  says.set_session_title = 'Refused: not now.'
  await point('press-local_a', down('right'))
  await pressOn($, 'menu-rename')
  const again = await mountOn($)
  await again.input({ key: 'menu-title', text: 'Stews' })
  await again.unmount()
  expect(await texts($)).toContain('Soups')
  expect(await texts($)).not.toContain('Stews')

  // Only what is installed, in the folder of the session.
  await point('press-local_a', down('right'))
  await pressOn($, 'menu-open')
  expect(await texts($)).not.toContain('PhpStorm')
  await pressOn($, 'menu-app:iTerm2')
  expect(did.at(-1)).toBe('/usr/bin/open -a /Applications/iTerm.app /kitchen')
  await point('press-local_b', down('right'))
  await pressOn($, 'menu-open')
  await pressOn($, 'menu-app:iTerm2')
  expect(await texts($)).toContain('The folder of this session is gone')

  // What the app refuses is said in the row.
  await point('press-local_b', down('right'))
  await pressOn($, 'menu-archive')
  expect(await texts($)).toContain('it is still working')

  store.off = ['menu']
  await pass(22)
  const plain = await mountOn($)
  expect(await plain.find({ type: 'Client', key: 'press-local_a' })).toBeFalsy()
  expect(await plain.find({ type: 'Button', key: 'open-local_a' })).toBeTruthy()
  await plain.unmount()
})

test('a turn that the person stops shows as stopped, until the next one', async ($, on) => {
  const { store, pass, write } = await setup($, on, { isOpen: true }, ME, { [`${APPS}/local_me.json`]: JSON.stringify({ title: 'Recipes', lastTurnEdgeAt: 1 }) })
  await pass(12)
  const end = async (turnId: string, isAborted: boolean, at: number) => {
    await start($, turnId)
    await $.turn.complete({ turnId, answer: '', isAborted, reason: isAborted ? 'aborted' : 'answer' } as never)
    write(`${APPS}/local_me.json`, { title: 'Recipes', lastTurnEdgeAt: NOW + at })
    await pass(12)
  }
  await end('t1', true, 20_000)
  expect(await texts($)).toContain('stopped')
  expect(store.board.notes[0].robot).toBe('nap')
  await end('t2', false, 50_000)
  expect(await texts($)).toContain('finished')
  expect(store.stopped).toEqual({})
})

test('a session is asked for its findings as by the person, once, and not when it is paused', async ($, on) => {
  const files = {
    [`${APPS}/local_me.json`]: JSON.stringify({ title: 'Mine', standingAsk: { at: NOW - 5 } }),
    [`${APPS}/local_b.json`]: JSON.stringify({ title: 'Garden', standingAsk: { at: NOW - 6 } }),
    '/h/.claude/sessions/1.json': JSON.stringify({ hostSessionId: 'local_me', status: 'idle' }),
  }
  const { did, pass, store } = await setup($, on, { isOpen: true }, ME, files)
  await pass(2)
  const send = async () => {
    const bar = await mountOn($)
    await bar.pointer({ in: 'press-local_me', type: 'down', button: 'right', x: 1, y: 0 } as never)
    await bar.unmount()
    await pressOn($, 'menu-send')
    await pressOn($, 'menu-to:local_b')
    if (!store.paused?.local_me) await pressOn($, 'menu-yes')
  }
  const prompts = () => did.filter(d => d.startsWith('prompt')).length
  await send()
  await pass(30)
  expect(prompts()).toBe(1)
  expect(store.requests).toEqual({})
  // One that was left long ago is dropped.
  store.requests = { local_me: { text: 'Send it', at: NOW - 3_600_000 } }
  await pass(12)
  expect([prompts(), store.requests]).toEqual([1, {}])
  store.paused = { local_me: 'paused' }
  await pass(12)
  await send()
  await pass(12)
  expect(prompts()).toBe(1)
})

test('all sessions show the same view', async ($, on) => {
  const later = { local_x: { title: 'X', project: 'garden', text: '', at: NOW } }
  const files = { [`${APPS}/local_a.json`]: JSON.stringify({ title: 'Asks', cwd: '/garden', standingAsk: { at: NOW - 5 } }) }
  const { store, pass } = await setup($, on, { isOpen: true, later }, {}, files)
  await pass(2)
  await pressOn($, 'later-view')
  expect(store.board.view).toBe('later')
  // Another session went back to the list.
  store.view = ''
  store.board = { ...store.board, view: '', at: NOW + 30_000 }
  await pass(11)
  expect(await texts($)).toContain('Asks')
})

test('a paused session can wait for later: it stays paused, comes back as a reminder, and is never lost', async ($, on) => {
  const files = { [`${APPS}/local_a.json`]: JSON.stringify({ title: 'Garden', cwd: '/x', lastTurnEdgeAt: NOW - 60_000 }) }
  const { store, pass, write } = await setup($, on, { isOpen: true, off: ['motion'], paused: { local_a: 'paused' } }, {}, files)
  await pass(2)
  await pressOn($, 'later-local_a')
  const bar = await mountOn($)
  await bar.input({ key: 'remind-at', text: '2 min' })
  await bar.unmount()
  expect([store.board.notes, Object.keys(store.board.later), store.paused]).toEqual([[], ['local_a'], { local_a: 'paused' }])
  // The end of the turn that the pause cut off is written down late. That is no new turn.
  write(`${APPS}/local_a.json`, { title: 'Garden', cwd: '/x', lastTurnEdgeAt: NOW + 20_000 })
  await pass(60)
  expect(store.board.notes).toEqual([])
  await pass(80)
  expect(store.board.notes).toMatchObject([{ id: 'local_a', kind: 'paused', pause: 'paused', isReminder: true }])
  expect(await texts($)).toContain('reminder · paused')
  // Off the list it is in the bar again, as nothing else would bring it back.
  await pressOn($, 'later-local_a')
  await pressOn($, 'remind-none')
  expect(store.board.notes).toEqual([])
  await pressOn($, 'later-view')
  await pressOn($, 'forget-local_a')
  expect(store.board.notes).toMatchObject([{ id: 'local_a', kind: 'paused' }])
  // Resumed from elsewhere it does not stay hidden either.
  await pressOn($, 'later-done')
  await pressOn($, 'later-local_a')
  await pressOn($, 'remind-none')
  store.paused = { local_a: 'resume' }
  await pass(11)
  expect(store.board.notes).toMatchObject([{ id: 'local_a', pause: 'resume' }])
})

test('the bar is as high as the number of sessions chosen, and the rest scrolls, the most urgent on top', async ($, on) => {
  const files = Object.fromEntries(['a', 'b', 'c', 'd', 'e'].map((id, i) => [`${APPS}/local_${id}.json`, JSON.stringify({ title: `Task ${id}`, cwd: `/p${i % 2}`, standingAsk: { at: NOW - i } })]))
  const { store, pass } = await setup($, on, { isOpen: true, options: { shown: 3, byProject: true } }, {}, files)
  await pass(2)
  const rest = async () => {
    const bar = await mountOn($)
    const found = (await bar.find({ type: 'Box', key: 'rest' })) as any
    await bar.unmount()
    return found
  }
  // All are drawn. Those past the third take no room, so that the app scrolls to them.
  expect(await texts($)).toMatch(/p0.*Task a.*Task c.*p1.*Task b.*Task d.*p0.*Task e/)
  expect((await texts($)).match(/p1/g)!.length).toBe(1)
  expect((await rest()).props.height).toBe(0)
  // An open menu has to be seen as a whole.
  await pressOn($, 'later-local_e')
  expect((await rest()).props.height).toBe(undefined)
  await pressOn($, 'later-local_e')
  store.options = { shown: 0 }
  await pass(22)
  expect(await rest()).toBeFalsy()
  expect(await texts($)).toContain('Task e')
})

test('a scroll in a bar of a chosen height is answered late, as the answer would put the list back', async ($, on) => {
  const { store, ear } = await setup($, on, { options: { shown: 2 } })
  const scroll = () => ($ as any).ui.scroll({ component: 'AbovePrompt', requestId: 'above-prompt', offset: 0, by: 2, bodyRows: 15, contentRows: 12, origin: { kind: 'person' } }).catch(() => {})
  let isAnswered = false
  const held = scroll().then(() => (isAnswered = true))
  for (let i = 0; i < 2000 && !ear.rested; i++) await Promise.resolve()
  expect(ear.rested).toBeTruthy()
  for (let i = 0; i < 200; i++) await Promise.resolve()
  expect(isAnswered).toBe(false)
  ear.rested!()
  await held
  // "All" is as high as the engine thinks: nothing to wait for.
  ear.rested = undefined
  store.options = { shown: 0 }
  await scroll()
  expect(ear.rested).toBe(undefined)
})

test('tidying up leaves what belongs to another account alone, and still drops what is gone', async ($, on) => {
  const OTHER = APPS.replace(/a\/o$/, 'b/p')
  const store: Record<string, any> = {}
  for (const key of ['dismissed', 'stopped', 'nested', 'paused', 'requests']) store[key] = { local_other: 1, local_gone: 1 }
  const { pass } = await setup($, on, store, {}, { [`${OTHER}/local_other.json`]: '{}' })
  await pass(11)
  for (const key of ['dismissed', 'stopped', 'nested', 'paused', 'requests']) expect([key, Object.keys(store[key])]).toEqual([key, ['local_other']])
})

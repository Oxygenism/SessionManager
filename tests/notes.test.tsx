import { expect, mock, test } from 'claude-code/testing'

import { PALETTE, colorsOf } from '../hooks/colors'
import { activityFrom, appFrom, duration, notesFrom, pickedUp, changedFrom, jobsFrom, planAfter, limitOf, ongoing, shareOf, soundFor, tabFrom, treeFrom, usageAfter, withRobots, freeAt, holdFor, progressOf, reminderFor, withDue } from '../hooks/notes'
import { choicesAt, dueFrom, keyOf, whenOf, readKey, shortcutOf } from '../hooks/options'
import type { App, Proc, Scan, Usage } from '../hooks/notes'
import { ROBOTS, changeTime, dotsAgain, leaving, robot, robotsOf } from '../hooks/robots'
import type { Note } from '../types'

const app = (over: Partial<App>): App => ({ mtime: 1, title: 't', project: 'p', edge: 200, ask: 0, isBlocked: false, isArchived: false, question: 'Which one?', summary: 'All done', ...over })
const proc = (host: string, status: string): Proc => ({ mtime: 1, host, status, at: 250, prompted: 0, waitingFor: '' })
const scan = (apps: Record<string, App>, procs: Proc[] = []): Scan => ({ at: 1, since: 100, apps, procs: Object.fromEntries(procs.map((p, i) => [i, p])) })
const ids = (s: Scan, cleared = {}) => notesFrom(s, cleared, { busy: { step: 'Run tests', body: 'code', task: '', isBackground: false, canPause: true, isChrome: false }, a: { step: 'Build all', body: 'code', task: '', isBackground: false, canPause: true, isChrome: false } }, 'me').map(n => `${n.isCurrent ? '[Current] ' : ''}${n.id}:${n.kind}${n.step && ` ${n.step}`}`)

test('waiting, asking, unread and working sessions are listed, the rest is not', async () => {
  const s = scan(
    {
      me: app({ ask: 200 }),
      opened: app({ edge: 190 }),
      cleared: app({}),
      old: app({ edge: 90 }),
      gone: app({ ask: 200, isArchived: true }),
      busy: app({ ask: 200 }),
      unread: app({  }),
      asks: app({ ask: 200 }),
      waits: app({}),
    },
    [proc('busy', 'busy'), proc('waits', 'waiting')],
  )
  expect(ids(s, { cleared: 200 })).toEqual(['waits:ask', '[Current] me:ask', 'asks:ask', 'unread:done', 'opened:done', 'busy:working Run tests'])
})

test('an unread turn that ended blocked needs input, and a week-old question is dropped', async () => {
  const day = 24 * 3600 * 1000
  const s = { ...scan({ blocked: app({ edge: 9 * day, isBlocked: true }), stale: app({ ask: 200 }) }), at: 9 * day }
  expect(ids(s)).toEqual(['blocked:ask'])
})

test('a session with a job still running is working, not finished, unless it asks', async () => {
  const s = scan({ a: app({}), b: app({ ask: 200 }), c: app({}) }, ['a', 'b', 'c'].map(id => proc(id, 'idle')))
  // The parents of three shells, one of another program.
  const jobs = jobsFrom('    0\n    1\n   77\n', s.procs)
  expect(jobs).toEqual(['a', 'b'])
  expect(ids({ ...s, jobs }, { a: 200 })).toEqual(['b:ask', 'c:done', 'a:working Build all'])
})

test('the second line has the time worked, the question or the summary', async () => {
  const min = 60_000
  expect([0, 5 * min, 65 * min].map(duration)).toEqual(['<1 min', '5 min', '1 h 5 min'])
  const procs = [
    { ...proc('busy', 'busy'), prompted: 100 },
    { ...proc('agent', 'busy'), at: 100 },
    { ...proc('waits', 'waiting'), waitingFor: 'permission prompt' },
  ]
  const s = { ...scan({ busy: app({}), agent: app({}), waits: app({}), asks: app({ ask: 200 }), done: app({ project: '' }) }, procs), at: 100 + 7 * min }
  const notes = notesFrom(s, {}, { agent: { step: 'Review', body: 'default', task: 'Check it', isBackground: true, canPause: true, isChrome: false } }, 'me')
  expect(notes.map(n => n.project)).toEqual(['p', 'p', 'No folder', 'p', 'p'])
  expect(Object.fromEntries(notes.map(n => [n.id, `${n.isBackground} ${n.detail}`]))).toEqual({
    waits: 'false permission prompt',
    asks: 'false Which one?',
    done: 'false All done',
    busy: 'false 7 min',
    agent: 'true 7 min | Check it',
  })
})

test('a sound plays once when a session finishes or asks, and never for what was there already', async () => {
  const t = 1_800_000_000_000
  const at = (ms: number, over: Partial<App>, status = 'idle') => ({ ...scan({ a: app({ edge: t, ...over }) }, [proc('a', status)]), at: t + ms })
  const busy = at(-1000, { edge: t - 90_000 }, 'busy')
  const bare = at(2000, { summary: '' })
  const done = at(5000, {})
  expect(soundFor(busy, done, {}, [])).toBe('done')
  expect(soundFor(done, at(8000, {}), {}, [])).toBe(undefined)
  // Without a summary yet it waits, but not for ever.
  expect(soundFor(busy, bare, {}, [])).toBe(undefined)
  expect(soundFor(bare, at(11_000, { summary: '' }), {}, [])).toBe('done')
  expect(soundFor(bare, at(5000, { isBlocked: true }), {}, [])).toBe('ask')
  expect(soundFor(at(5000, { isBlocked: true }), at(8000, { isBlocked: true, ask: t + 3000 }), {}, [])).toBe(undefined)
  expect(soundFor({ ...done, at: 0, apps: {} }, done, {}, [])).toBe(undefined)
  expect(soundFor(busy, done, {}, ['sound'])).toBe(undefined)
  expect(soundFor(busy, done, {}, ['done'])).toBe(undefined)
})

const note = (id: string, over: Partial<Note>): Note => ({ id, title: id, project: 'p', kind: 'done', at: 1, step: '', body: 'default', detail: '', isBackground: false, isCurrent: false, canPause: false, ...over })

test('a session gets a robot that fits its state, and keeps it until that changes', async () => {
  const many = Array.from({ length: 60 }, (_, i) => note(`s${i}`, { at: i }))
  const first = withRobots(many, [])
  // All of them turn up, and two sessions that work it out at once agree.
  expect([...new Set(first.map(n => n.robot))].sort()).toEqual([...robotsOf('done')].sort())
  expect(withRobots(many, [])).toEqual(first)
  // The time may still shift, as the app writes it down later.
  expect(withRobots(many.map(n => ({ ...n, at: 999 })), first).map(n => n.robot)).toEqual(first.map(n => n.robot))
  const [asks, permits, paused, works] = withRobots([note('s1', { kind: 'ask' }), note('s2', { kind: 'ask', isPermission: true }), note('s3', { kind: 'paused' }), note('s4', { kind: 'working' })], first)
  expect(robotsOf('ask')).toContain(asks!.robot)
  expect(robotsOf('permission')).toContain(permits!.robot)
  expect(robotsOf('paused')).toContain(paused!.robot)
  expect(works!.robot).toBe(undefined)
})

test('dots turn into the robot of a session that stops, and back when it goes on', async () => {
  const now = ['code', 'read', 'behind', 'same', 'late', 'new'].map(id => note(id, { robot: 'nap' })).concat(note('goes', { kind: 'working' }), note('waits', { kind: 'working', isBackground: true }), note('works', { kind: 'working' }))
  const before = [note('code', { kind: 'working', body: 'code' }), note('read', { kind: 'working', body: 'read' }), note('behind', { kind: 'working', isBackground: true }), note('same', { robot: 'nap', from: 3 }), note('late', { robot: 'dance', from: 4 }), note('goes', { robot: 'zen' }), note('waits', { robot: 'zen' }), note('works', { kind: 'working' })]
  expect(changedFrom(now, before)).toEqual({ code: { from: 4 }, read: { from: 3 }, behind: { from: 3 }, late: { from: 4 }, goes: { back: 'zen' } })
})

test('the way back and the ways out are whole drawings', async () => {
  for (const source of [...ROBOTS.map(dotsAgain), leaving('close'), leaving('later')]) {
    expect(source.length).toBeLessThan(131_072)
    expect(source).not.toMatch(/undefined|NaN/)
  }
})

test('every robot fits the drawing, stands still when told, and its change ends where its loop starts', async () => {
  for (const name of ROBOTS) {
    const moving = robot(name, 4, false)
    expect(moving.length).toBeLessThan(131_072)
    expect(moving).not.toMatch(/undefined|NaN/)
    expect(robot(name, 0, true)).not.toContain('animation')
    // Every part of the loop fits a whole number of times in the time the change takes, less the part before it.
    const loop = robot(name, 0, false)
    const before = changeTime(name) / 1000
    const parts = [...loop.matchAll(/animation:\w+ ([\d.]+)s 0s/g)].map(m => Number(m[1]))
    expect(parts.length).toBeGreaterThan(0)
    expect(parts.some(s => [1.1, 1.45].some(intro => Math.abs((before - intro) / s - Math.round((before - intro) / s)) < 0.001))).toBe(true)
    // None of them comes to rest.
    expect(loop).toContain('infinite')
  }
})

test('a dismissed one stays away until something newer happens', async () => {
  expect(ids(scan({ a: app({  }) }), { a: 200 })).toEqual([])
  expect(ids(scan({ a: app({ edge: 201 }) }), { a: 200 })).toEqual(['a:done'])
  // Having it on screen when it finishes does not dismiss it.
  expect(ids(scan({ me: app({ edge: 200 }) }))).toEqual(['[Current] me:done'])
})

test('the task list follows update_plan, and a call reads as the app puts it', async () => {
  const step = (p: ReturnType<typeof planAfter>) => p.find(i => i.status === 'in_progress')?.content
  let plan = planAfter([], { items: [{ content: 'A', status: 'in_progress' }, { content: 'B', status: 'pending' }, { content: 'C', status: 'pending' }] })
  expect(step(plan)).toBe('A')
  plan = planAfter(plan, { advance: true })
  expect(step(plan)).toBe('B')
  expect(step(planAfter(plan, { done: [2], start: 3 }))).toBe('C')

  expect(ongoing('Write the story and check the spelling')).toBe('Writing the story and checking the spelling')
  expect(ongoing('Run tests, see how they do, then commit')).toBe('Running tests, seeing how they do, then committing')
  expect(ongoing('Old versions and tests')).toBe('Old versions and tests')
  expect(activityFrom('Bash', { command: 'ls', description: 'List files' })).toEqual({ step: 'Listing files', body: 'code' })
  expect(activityFrom('Bash', { command: 'ls' })).toEqual({ step: 'Running a command', body: 'code' })
  expect(activityFrom('Edit', { file_path: '/a/b.ts' })).toEqual({ step: 'Editing b.ts', body: 'write' })
  expect(activityFrom('mcp__claude-in-chrome__navigate', {}).step).toBe('Using Chrome')
  expect(activityFrom('mcp__x__get_page_text', {})).toEqual({ step: 'get page text', body: 'default' })
})

test('the Chrome tab comes from the call, from a batch of them, or from the answer', async () => {
  expect(tabFrom({ tool: 'x', action: 'screenshot', tabId: 42 })).toBe('42')
  expect(tabFrom({ actions: [{ name: 'computer', input: { action: 'wait', tabId: 43 } }] })).toBe('43')
  expect(tabFrom({ result: [{ type: 'text', text: '{"availableTabs":[{"tabId":44,"title":"New Tab"}]}' }] })).toBe('44')
  expect(tabFrom({ result: 'Tab Context: tabId 45: "Garden"' })).toBe('45')
  expect(tabFrom({ url: 'https://garden.test' })).toBe('')
  expect(tabFrom(undefined)).toBe('')
})

test('an app record without the optional fields still parses', async () => {
  expect(appFrom('{"cwd":"/x/scratch-1"}', 5)).toEqual({ mtime: 5, title: 'Untitled session', project: '', folder: '', edge: 0, ask: 0, isBlocked: false, isArchived: false, question: '', summary: '', parent: '', born: 0 })
  // A worktree is shown as the project it was made from.
  const project = (record: object) => appFrom(JSON.stringify(record), 5).project
  expect(project({ cwd: '/x/garden/.claude/worktrees/clever-shed-1', originCwd: '/x/garden/.claude/worktrees/clever-shed-1' })).toBe('garden')
  expect(project({ cwd: '/y/clever-shed-1', worktreePath: '/y/clever-shed-1', originCwd: '/x/garden' })).toBe('garden')
  expect(project({ cwd: '/x/kitchen', originCwd: '/x/garden' })).toBe('kitchen')
  expect(appFrom('{"spawnedFrom":{"sessionId":"local_p"}}', 5).parent).toBe('local_p')
})

test('usage is shared out by cost, starts over with the window, and is paid past a limit', async () => {
  const t = Date.parse('2026-01-01T10:00:00Z')
  const limits = (five: number, seven = 10, reset = t) => [{ kind: 'five_hour', percentUsed: five, resetsAt: new Date(reset).toISOString() }, { kind: 'seven_day', percentUsed: seven }]
  const now = t - 1000
  expect(usageAfter(undefined, 'a', 1, [])).toBe(undefined)
  // The 40% that was there already is nobody's.
  let u = usageAfter(undefined, 'a', 3, limits(40)) as Usage
  u = usageAfter(u, 'b', 1, limits(60, 10, t + 1000)) as Usage
  expect([shareOf(u, 'a', now), shareOf(u, 'b', now), shareOf(u, 'c', now), limitOf(u, now)]).toEqual(['~15% of 5 h limit', '~5% of 5 h limit', '', '60% of 5 h limit used'])
  expect([shareOf(u, 'a', t + 5000), limitOf(u, t + 5000)]).toEqual(['', ''])
  // A late reading of the window before changes nothing.
  const next = usageAfter(u, 'a', 2, limits(8, 10, t + 5 * 3600_000)) as Usage
  expect(usageAfter(next, 'b', 1, limits(60))).toBe(next)
  expect([shareOf(next, 'a', now), shareOf(next, 'b', now)]).toEqual(['~8% of 5 h limit', ''])
  for (const over of [limits(100), limits(70, 100)]) {
    const paid = usageAfter(u, 'a', 1.5, over) as Usage
    expect([shareOf(paid, 'a', now), shareOf(paid, 'b', now), limitOf(paid, now)]).toEqual(['paid usage ~$1.50', expect.stringContaining('of 5 h limit'), 'plan limit reached, paid usage'])
  }
})

test('a session goes under the one that started it, if that is listed', async () => {
  const s = scan({ top: app({ parent: '' }), kid: app({ parent: 'top', ask: 200 }), grandkid: app({ parent: 'kid' }), alone: app({ edge: 210, parent: 'gone' }) })
  const tree = treeFrom(notesFrom(s, {}, {}, 'me'))
  // The question of the one below puts the whole group first.
  expect(tree.map(t => `${t.note.id}: ${t.kids.map(k => k.id)}`)).toEqual(['top: kid,grandkid', 'alone: '])
})

test('the row expands for every session, × dismisses, and a click only opens', async ($, on) => {
  const list = [
    { id: 'local_a', title: 'Birthday party guest list ideas', project: 'garden', kind: 'ask', at: 2, step: '', body: 'default', detail: 'Which one?', isBackground: false, canPause: true, isCurrent: false },
    { id: 'local_b', title: 'Done one', project: 'garden', kind: 'done', at: 1, step: '', body: 'default', detail: 'All done', isBackground: false, canPause: true, isCurrent: false },
    { id: 'local_c', title: 'Busy one', project: 'garden', kind: 'working', at: 1, step: 'Run tests', body: 'code', isChrome: true, tab: '77', detail: '5 min', isBackground: false, canPause: true, isCurrent: false },
    { id: 'local_d', title: 'Paused one', project: '', kind: 'working', at: 1, step: 'Build all', body: 'default', detail: '9 min', isBackground: true, canPause: true, isCurrent: true },
  ]
  let state: Record<string, unknown> = { notes: { shape: 'notes-7', value: list } }
  on('state.get', (_, e) => ({ value: { value: state[e.key], version: 1 } }))
  on('state.set', (_, e) => {
    state = { ...state, [e.key]: e.value }
    return { value: { isSet: true, version: 2 } }
  })
  on('clock.sleep', () => ({ value: undefined }))
  on('clock.now', () => ({ value: 1_800_000_000_000 }))
  const store: Record<string, unknown> = {}
  on('store.get', (_, e) => ({ value: store[e.key], version: 0 }))
  on('store.set', (_, e) => {
    store[e.key] = e.value
    return { value: { isSet: true, version: 1 } }
  })
  const ran: (readonly string[])[] = []
  on('process.run', (_, e) => {
    ran.push(e.argv)
    return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  const props = { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 120, scroll: { offset: 0, bodyRows: 10 }, view: {} }
  const mount = () => $.ui.mount({ plugin: 'session-notifications', component: 'AbovePrompt', requestId: 'above', surface: 'desktop', props } as never)

  const row = await mount()
  expect((await row.find({ type: 'Button', key: 'open-local_a' }))?.text).toContain('Birthday party guest')
  await row.press({ key: 'toggle' })
  await row.unmount()
  expect(store.isOpen).toBe(true)

  const open = await mount()
  expect(await open.find({ type: 'Text', text: /^garden \| All done$/ })).toBeTruthy()
  await open.press({ key: 'dismiss-local_b' })
  await open.unmount()
  expect(store.dismissed).toEqual({ local_b: 1 })

  const third = await mount()
  expect(await third.find({ type: 'Text', text: /^Run tests$/ })).toBeTruthy()
  for (const text of [/^garden \| Which one\?$/, /^garden \| 5 min$/, /^9 min$/]) expect(await third.find({ type: 'Text', text })).toBeTruthy()
  expect(await third.find({ type: 'Text', text: /^in background · Build all$/ })).toBeTruthy()
  expect((await third.find({ type: 'Button', key: 'open-local_d' }))?.text).toContain('[Current] Paused one')
  expect((await third.find({ type: 'Button', key: 'open-local_a' }))?.text).not.toContain('[Current]')
  expect(await third.find({ type: 'Button', key: 'dismiss-local_c' })).toBeFalsy()
  // Moving dots for the one that works, a still one for the one in background, and text for a question without a robot. The rest: the cog, and
  // pause for all, for the one that works for the one in background, Chrome's logo, the arrow after its text, the × and the
  // archive box of the question, and the box beside the cog.
  expect((await third.findAll({ type: 'Svg' })).length).toBe(11)
  expect(await third.find({ type: 'Button', key: 'pause-local_a' })).toBeFalsy()
  expect((await third.findAll({ type: 'Text', text: /^●$/ })).length).toBe(1)
  expect(await third.find({ type: 'Button', key: 'show-step' })).toBeFalsy()
  await third.press({ key: 'settings' })
  await third.unmount()

  const menu = await mount()
  // The settings take the list's place, so that Done is always in sight.
  expect(await menu.find({ type: 'Button', key: 'open-local_a' })).toBeFalsy()
  expect((await menu.find({ type: 'Button', key: 'settings-done' }))?.text).toBe('Done')
  await menu.press({ key: 'show-step' })
  await menu.unmount()
  expect(store.off).toEqual(['step'])

  // The settings and Compact are the same switch.
  const plain = await mount()
  await plain.press({ key: 'show-line' })
  await plain.press({ key: 'settings-done' })
  await plain.unmount()
  for (const [label, off] of [['Full', ['step']], ['Compact', ['step', 'line']]] as const) {
    const bar = await mount()
    expect((await bar.find({ type: 'Button', key: 'compact' }))?.text).toBe(label)
    await bar.press({ key: 'compact' })
    await bar.unmount()
    expect(store.off).toEqual([...off])
  }

  const fourth = await mount()
  expect(await fourth.find({ type: 'Text', text: /Which one/ })).toBeFalsy()
  expect(await fourth.find({ type: 'Text', text: /^working · garden$/ })).toBeTruthy()
  state.off = ['working']
  await fourth.unmount()

  const last = await mount()
  expect(await last.find({ type: 'Button', key: 'open-local_c' })).toBeFalsy()
  state.off = []
  await last.press({ key: 'open-local_a' })
  await last.unmount()
  expect(ran).toEqual([['/usr/bin/open', 'claude://claude.ai/epitaxy/local_a']])
  const chrome = await mount()
  {
    await chrome.press({ key: 'tab-local_c' })
    expect(ran.at(-2)?.[0]).toBe('/usr/bin/osascript')
    expect(ran.at(-2)?.at(-1)).toBe('77')
    expect(ran.at(-1)).toEqual(['/usr/bin/open', '-a', 'Google Chrome'])
  }
  await chrome.unmount()
  expect(store.dismissed).toEqual({ local_b: 1 })
})

test('linked sessions fold under their parent, for every session', async ($, on) => {
  on('clock.now', () => ({ value: 1 }))
  const row = (id: string, kind: string, parent = '') => ({ id, title: id, project: 'p', kind, at: 1, step: '', body: 'default', detail: '', isBackground: false, isCurrent: false, canPause: false, parent })
  const state: Record<string, unknown> = { isOpen: true, notes: { shape: 'notes-7', value: [row('kid', 'ask', 'top'), row('top', 'working')] } }
  on('state.get', (_, e) => ({ value: { value: state[e.key], version: 1 } }))
  on('state.set', (_, e) => {
    state[e.key] = e.value
    return { value: { isSet: true, version: 2 } }
  })
  const store: Record<string, unknown> = {}
  on('store.get', (_, e) => ({ value: store[e.key], version: 0 }))
  on('store.set', (_, e) => {
    store[e.key] = e.value
    return { value: { isSet: true, version: 1 } }
  })
  const props = { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 120, scroll: { offset: 0, bodyRows: 10 }, view: {} }
  const mount = () => $.ui.mount({ plugin: 'session-notifications', component: 'AbovePrompt', requestId: 'above', surface: 'desktop', props } as never)
  const open = await mount()
  for (const id of ['top', 'kid']) expect(await open.find({ type: 'Button', key: `open-${id}` })).toBeTruthy()
  expect(await open.find({ type: 'Button', key: 'fold-kid' })).toBeFalsy()
  await open.press({ key: 'fold-top' })
  await open.unmount()
  expect(store.folded).toEqual(['top'])
  const shut = await mount()
  expect(await shut.find({ type: 'Button', key: 'open-kid' })).toBeFalsy()
  expect(await shut.find({ type: 'Text', text: /^1$/ })).toBeTruthy()
  await shut.press({ key: 'fold-top' })
  await shut.unmount()
  expect(store.folded).toEqual([])

  state.limit = '60% of 5 h limit used'
  state.notes = { shape: 'notes-7', value: [{ ...row('kid', 'ask', 'top'), usage: '~5% of 5 h limit' }, row('top', 'working')] }
  const used = await mount()
  expect(await used.find({ type: 'Text', text: /^p \| ~5% of 5 h limit$/ })).toBeTruthy()
  expect(await used.find({ type: 'Text', text: /^2 sessions · 60% of 5 h limit used$/ })).toBeTruthy()
  await used.unmount()
  state.off = ['usage', 'tree']
  const plain = await mount()
  expect(await plain.find({ type: 'Text', text: /5 h limit/ })).toBeFalsy()
  expect(await plain.find({ type: 'Button', key: 'fold-top' })).toBeFalsy()
  expect(await plain.find({ type: 'Button', key: 'open-kid' })).toBeTruthy()
  await plain.unmount()
})

test('a session put away for later is picked up by its next turn or prompt, not by what was there', async () => {
  const later = (at: number) => ({ title: 't', project: 'p', text: '', at })
  const s = scan({ rests: app({ edge: 200 }), ended: app({ edge: 400 }), runs: app({ edge: 200 }), waits: app({ edge: 200 }) }, [
    { ...proc('rests', 'idle'), at: 400 },
    { ...proc('runs', 'busy'), at: 400 },
    { ...proc('waits', 'waiting'), at: 250 },
  ])
  expect(pickedUp({ rests: later(300), ended: later(300), runs: later(300), waits: later(300), unknown: later(300) }, s)).toEqual(['ended', 'runs'])
})

test('the list for later opens a session, brings it out of the archive if it is there, and lets go of it', async ($, on) => {
  const entry = (at: number) => ({ title: `t${at}`, project: 'p', text: 'Publish it later', at })
  const state: Record<string, unknown> = { isOpen: true, view: 'later', later: { plain: entry(1), old: entry(2), pinned: entry(3) }, notes: { shape: 'notes-7', value: [] } }
  on('state.get', (_, e) => ({ value: { value: state[e.key], version: 1 } }))
  on('state.set', (_, e) => {
    state[e.key] = e.value
    return { value: { isSet: true, version: 2 } }
  })
  const store: Record<string, any> = { later: state.later }
  on('store.get', (_, e) => ({ value: store[e.key], version: 0 }))
  on('store.set', (_, e) => {
    store[e.key] = e.value
    return { value: { isSet: true, version: 1 } }
  })
  on('clock.sleep', () => ({ value: undefined }))
  on('clock.now', () => ({ value: 1_800_000_000_000 }))
  on('env.get', () => ({ value: 'x' }))
  const isArchived: Record<string, boolean> = { old: true, pinned: true }
  on('fs.read', (_, e) => ({ value: JSON.stringify({ isArchived: isArchived[/(\w+)\.json$/.exec(e.path)![1]!] ?? false }) }))
  const did: string[] = []
  on('mcp.call', (_, e) => {
    const id = String((e.args as any).session_id)
    did.push(`${e.tool} ${id}`)
    if (id !== 'pinned') isArchived[id] = false
    return { value: { content: [{ type: 'text', text: 'Not now.' }], isError: false } }
  })
  on('process.run', (_, e) => {
    did.push(e.argv.join(' '))
    return { value: { exitCode: 0, stdout: '', stderr: '' } } as never
  })
  const props = { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 120, scroll: { offset: 0, bodyRows: 10 }, view: {} }
  const mount = () => $.ui.mount({ plugin: 'session-notifications', component: 'AbovePrompt', requestId: 'above', surface: 'desktop', props } as never)
  const press = async (key: string) => {
    const bar = await mount()
    await bar.press({ key })
    await bar.unmount()
    return did.splice(0)
  }
  expect(await press('pick-plain')).toEqual(['/usr/bin/open claude://claude.ai/epitaxy/plain'])
  expect(await press('pick-old')).toEqual(['unarchive_session old', '/usr/bin/open claude://claude.ai/epitaxy/old'])
  expect(await press('pick-pinned')).toEqual(['unarchive_session pinned'])
  const bar = await mount()
  expect(await bar.find({ type: 'Text', text: 'Not now.' })).toBeTruthy()
  // Looking at one does not take it off the list.
  expect(await bar.find({ type: 'Button', key: 'pick-plain' })).toBeTruthy()
  await bar.unmount()
  await press('forget-plain')
  expect(Object.keys(store.later)).toEqual(['old', 'pinned'])
  await press('later-done')
  expect(state.view).toBe('')
})

test('a paused session is listed as such, makes no sound, and only a session that can be paused offers it', async () => {
  const s = scan({ a: app({}), b: app({}), c: app({}) }, [proc('a', 'idle'), proc('b', 'busy'), proc('c', 'busy')])
  const turn = { step: 'x', body: 'code' as const, task: '', isBackground: false, isChrome: false }
  const notes = notesFrom(s, {}, { b: { ...turn, canPause: true }, c: turn as never }, 'me', { a: 'paused', b: 'pause' })
  expect(notes.map(n => `${n.id}:${n.kind}:${n.pause}:${n.canPause}`)).toEqual(['b:working:pause:true', 'c:working:undefined:false', 'a:paused:paused:true'])
  const t = 1_800_000_000_000
  const at = (status: string, edge: number) => ({ ...scan({ a: app({ edge }) }, [proc('a', status)]), at: t })
  expect(soundFor(at('busy', t - 90_000), at('idle', t), {}, [])).toBe('done')
  expect(soundFor(at('busy', t - 90_000), at('idle', t), {}, [], { a: 'paused' })).toBe(undefined)
  // Nor for one the person stopped, and that one does not celebrate.
  expect(soundFor(at('busy', t - 90_000), at('idle', t), {}, [], { a: t })).toBe(undefined)
  expect(withRobots([{ ...notes[0]!, kind: 'done', isStopped: true }], [])[0]!.robot).toBe('nap')
})

test('the buttons pause all or one, stop what is still pausing, and resume', async ($, on) => {
  on('clock.now', () => ({ value: 1 }))
  const row = (id: string, kind: string, pause?: string) => ({ id, title: id, project: 'p', kind, at: 1, step: '', body: 'default', detail: '', isBackground: false, isCurrent: false, pause, canPause: id !== 'old' && id !== 'closed' })
  const state: Record<string, unknown> = { isOpen: true, notes: { shape: 'notes-7', value: [row('a', 'working'), row('b', 'working'), row('old', 'working'), row('q', 'ask'), row('closed', 'paused', 'paused')] } }
  on('state.get', (_, e) => ({ value: { value: state[e.key], version: 1 } }))
  on('state.set', (_, e) => {
    state[e.key] = e.value
    return { value: { isSet: true, version: 2 } }
  })
  const store: Record<string, unknown> = {}
  on('store.get', (_, e) => ({ value: store[e.key], version: 0 }))
  on('store.set', (_, e) => {
    store[e.key] = e.value
    return { value: { isSet: true, version: 1 } }
  })
  const ran: string[] = []
  on('process.run', (_, e) => {
    ran.push(e.argv.join(' '))
    return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  const props = { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 120, scroll: { offset: 0, bodyRows: 10 }, view: {} }
  const press = async (key: string) => {
    const bar = await $.ui.mount({ plugin: 'session-notifications', component: 'AbovePrompt', requestId: 'above', surface: 'desktop', props } as never)
    expect(await bar.find({ type: 'Button', key: 'pause-old' })).toBeFalsy()
    expect(await bar.find({ type: 'Button', key: 'dismiss-closed' })).toBeFalsy()
    await bar.press({ key })
    await bar.unmount()
  }
  await press('pause-a')
  expect(store.paused).toEqual({ a: 'pause' })
  await press('pause-all')
  expect(store.paused).toEqual({ a: 'pause', b: 'pause' })
  await press('now-a')
  expect(store.paused).toEqual({ a: 'now', b: 'pause' })
  expect(ran).toEqual([])
  store.off = state.off = ['pause']
  const bar = await $.ui.mount({ plugin: 'session-notifications', component: 'AbovePrompt', requestId: 'above', surface: 'desktop', props } as never)
  for (const key of ['now-all', 'now-b', 'pause-all']) expect(await bar.find({ type: 'Button', key })).toBeFalsy()
  await bar.unmount()
  await press('resume-all')
  expect(store.paused).toEqual({ a: 'now', b: 'pause', closed: 'resume' })
  expect(ran).toEqual(['/usr/bin/open claude://claude.ai/epitaxy/closed'])
})

test('a session pauses after its command, stays paused when a job wakes it, and goes on when told', async ($, on) => {
  const clock = mock.clock(on, { now: 1_800_000_000_000 })
  const store: Record<string, unknown> = {}
  on('store.get', (_, e) => ({ value: store[e.key], version: 0 }))
  on('store.set', (_, e) => {
    store[e.key] = e.value
    return { value: { isSet: true, version: 1 } }
  })
  on('store.delete', () => ({ value: undefined }) as never)
  mock.env(on, { HOME: '/h', CLAUDE_CODE_HOST_SESSION_ID: 'me' })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.surfaces', () => ({ value: [] }))
  on('process.spawn', async function* () {
    return { value: { code: 0, signal: null } }
  } as never)
  on('fs.list', () => ({ value: [] }))
  on('process.run', () => ({ value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  let agents: unknown[] = [{ id: 'sub', description: 'Look', type: 'Explore', status: 'running' }]
  on('agent.list', () => ({ value: agents }) as never)
  const did: string[] = []
  on('turn.abort', (_, e) => {
    did.push(`abort ${e.turnId}`)
    return { value: undefined }
  })
  let finish = () => {}
  on('tool.call', async (_, e) => {
    if (e.tool === 'TaskStop') {
      did.push(`stop ${e.task_id}`)
      agents = []
    } else await new Promise<void>(done => (finish = done))
    return { result: {} } as never
  })
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  on('prompt.submit', (_, e) => {
    did.push(`prompt ${e.text.slice(0, 28)}`)
    return { text: e.text } as never
  })
  const end = (turnId: string) => $.turn.complete({ turnId, reason: 'aborted', answer: '' } as never)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.turn.start({ text: 'go', turnId: 't1' })
  const call = $.tool.call({ tool: 'Bash', command: 'build' })
  store.paused = { me: 'pause' }
  await clock.advance(11_000)
  expect(did).toEqual([])
  finish()
  await call
  await clock.advance(11_000)
  expect(did).toEqual(['abort t1', 'stop sub'])
  expect(store.paused).toEqual({ me: 'paused' })
  await end('t1')

  await $.turn.start({ text: 'job done', turnId: 't2' })
  expect(did.at(-1)).toBe('abort t2')
  await end('t2')
  expect(store.paused).toEqual({ me: 'paused' })

  store.paused = { me: 'resume' }
  await clock.advance(11_000)
  expect(did.slice(3)).toEqual(['prompt Continue where you left off.'])
  await $.turn.start({ text: 'Continue', turnId: 't3' })
  await clock.advance(11_000)
  expect(store.paused).toEqual({})
  expect(did.length).toBe(4)

  // Now: also while a command runs.
  const second = $.tool.call({ tool: 'Bash', command: 'build' })
  store.paused = { me: 'now' }
  await clock.advance(11_000)
  expect(did.at(-1)).toBe('abort t3')
  finish()
  await second
})

test('a session scans the records on its timer, reads no key file, and draws what it found', async ($, on) => {
  const now = 1_800_000_000_000
  const clock = mock.clock(on, { now })
  const writes: Record<string, unknown> = {}
  on('store.set', { key: 'turn:local_me' }, (_, e, next) => {
    writes[e.key] = e.value
    return next(e)
  })
  mock.store(on, { isOpen: true })
  mock.env(on, { HOME: '/h', CLAUDE_CODE_HOST_SESSION_ID: 'local_me', CLAUDE_CODE_ACCOUNT_UUID: 'a', CLAUDE_CODE_ORGANIZATION_UUID: 'o' })
  const files: Record<string, string> = {
    '/h/Library/Application Support/Claude/claude-code-sessions/a/o/local_x.json': JSON.stringify({ title: 'Asks me', cwd: '/p/garden', standingAsk: { at: now - 5 } }),
    '/h/.claude/sessions/12.json': JSON.stringify({ hostSessionId: 'local_x', status: 'idle' }),
    '/h/.claude/sessions/12.abc.key': 'secret',
  }
  const reads: string[] = []
  const ran: string[] = []
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.surfaces', () => ({ value: [] }))
  on('process.spawn', async function* () {
    return { value: { code: 0, signal: null } }
  } as never)
  on('fs.list', (_, e) => ({
    value: Object.keys(files)
      .filter(f => f.startsWith(`${e.path}/`))
      .map(f => ({ name: f.slice(e.path.length + 1), kind: 'file' as const, size: 1, mtimeMs: now, isLink: false })),
  }))
  on('fs.read', (_, e) => {
    reads.push(e.path)
    return { value: files[e.path] ?? '' }
  })

  let agents: unknown[] = []
  on('agent.list', () => ({ value: agents }) as never)
  let finish = () => {}
  on('tool.call', async () => {
    await new Promise<void>(done => (finish = done))
    return { result: {} }
  })
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  on('process.run', (_, e) => {
    ran.push(e.argv.join(' '))
    return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const call = $.tool.call({ tool: 'Bash', command: 'ls', description: 'List files' })
  await clock.advance(3000)
  await clock.advance(3000)

  const props = { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 120, scroll: { offset: 0, bodyRows: 10 }, view: {} }
  const row = await $.ui.mount({ plugin: 'session-notifications', component: 'AbovePrompt', requestId: 'above', surface: 'desktop', props } as never)
  expect((await row.find({ type: 'Button', key: 'open-local_x' }))?.text).toContain('Asks me')
  expect(await row.find({ type: 'Button', key: 'dismiss-local_x' })).toBeTruthy()
  await row.unmount()
  expect(reads.length).toBe(2)
  expect(reads.some(f => f.endsWith('.key'))).toBe(false)
  expect(writes['turn:local_me']).toEqual({ step: 'Listing files', body: 'code', task: '', isBackground: false, canPause: true, isChrome: false, tab: '', progress: '', since: expect.any(Number) })
  finish()
  await call

  // In Chrome, also while it thinks about the next step there.
  await $.turn.start({ text: 'go', turnId: 't1' })
  const click = $.tool.call({ tool: 'mcp__claude-in-chrome__computer', action: 'screenshot', tabId: 42 } as never)
  await clock.advance(3000)
  expect(writes['turn:local_me']).toMatchObject({ step: 'Using Chrome', isChrome: true, tab: '42' })
  finish()
  await click
  await clock.advance(3000)
  expect(writes['turn:local_me']).toMatchObject({ step: 'Thinking', isChrome: true, tab: '42' })
  // Not for ever, though, and not once the tab is closed.
  for (let i = 0; i < 11; i++) await clock.advance(3000)
  expect(writes['turn:local_me']).toMatchObject({ step: 'Thinking', isChrome: false, tab: '' })
  for (const [tool, isChrome] of [['computer', true], ['tabs_close_mcp', false]] as const) {
    const used = $.tool.call({ tool: `mcp__claude-in-chrome__${tool}`, tabId: 42 } as never)
    await clock.advance(3000)
    finish()
    await used
    await clock.advance(3000)
    expect(writes['turn:local_me']).toMatchObject({ step: 'Thinking', isChrome })
  }
  await $.turn.complete({ turnId: 't1', reason: 'answer', answer: '' } as never)

  agents = [{ id: '1', description: 'Review the diff', type: 'Explore', status: 'running', kind: 'local_agent' }]
  await clock.advance(3000)
  expect(writes['turn:local_me']).toEqual({ step: 'Reviewing the diff', body: 'default', task: '', isBackground: true, canPause: true, isChrome: false, since: expect.any(Number) })

  expect(ran.some(c => c.includes('afplay'))).toBe(false)
  files['/h/Library/Application Support/Claude/claude-code-sessions/a/o/local_y.json'] = JSON.stringify({ title: 'New', standingAsk: { at: now + 5000 } })
  await clock.advance(10_000)
  expect(ran.filter(c => c.includes('afplay'))).toEqual(['/usr/bin/afplay -v 0.5 /System/Library/Sounds/Submarine.aiff'])
})

test('near the 5-hour limit what runs is paused once, and goes on in the next window', async () => {
  const HOUR = 3600_000
  const reset = 100 * HOUR
  const usage = (percent: number, week = 10, at = reset): Usage => ({ reset: at, from: 0, percent, isPaid: false, by: {}, week: { percent: week, reset: 150 * HOUR } })
  const procs = { 1: proc('runs', 'busy'), 2: proc('asks', 'waiting'), 3: proc('rests', 'idle'), 4: proc('mine', 'busy') }
  const now = reset - HOUR
  const go = (held: any, u: Usage | undefined, at: number, pauses = {}, pauseAt = 90) => holdFor(held, u, pauseAt, procs, pauses, at)
  expect(go(undefined, usage(89), now)).toBe(undefined)
  expect(go(undefined, usage(95), now, {}, 0)).toBe(undefined)
  expect(go(undefined, undefined, now)).toBe(undefined)
  // One the person paused stays theirs.
  const first = go(undefined, usage(90), now, { mine: 'paused' })
  expect(first).toEqual({ held: { reset, ids: ['runs', 'asks'] }, set: { runs: 'pause', asks: 'pause' } })
  const held = first!.held!
  // Whoever was resumed by hand is left alone, and nothing happens before the window ends.
  expect(go(held, usage(97), now)).toBe(undefined)
  expect(go(held, usage(97), reset + 30_000, { runs: 'paused' })).toBe(undefined)
  expect(go(held, usage(97), reset + 61_000, { runs: 'paused', asks: 'pause', mine: 'paused' })).toEqual({ set: { runs: 'resume', asks: undefined } })
  expect(go(held, usage(97), reset + 61_000)).toEqual({ set: {} })
  // With the week used up too, it waits for that. A day later nobody expects it any more.
  expect(go(held, usage(97, 100), reset + 61_000, { runs: 'paused' })).toBe(undefined)
  expect(go(held, usage(97, 100), 150 * HOUR + 61_000, { runs: 'paused' })).toEqual({ set: { runs: 'resume' } })
  expect(go(held, usage(97), reset + 24 * HOUR, { runs: 'paused' })).toEqual({ set: {} })
  expect(go({ reset, ids: ['closed'] }, usage(97), reset + 61_000, { closed: 'paused' })).toEqual({ set: {} })
  expect([freeAt(held, usage(97)), freeAt(held, usage(97, 100))]).toEqual([reset, 150 * HOUR])
  // The next window counts anew.
  expect(go({ reset, ids: [] }, usage(92, 10, reset + 5 * HOUR), reset - 1000)?.held?.reset).toBe(reset + 5 * HOUR)
})

test('one that stays at the same step is stuck, a job in background is not', async () => {
  const s = scan({ slow: app({}), quick: app({}), job: app({}) }, [proc('slow', 'busy'), proc('quick', 'busy'), proc('job', 'idle')])
  s.jobs = ['job']
  s.at = 3_600_000
  const turn = (minutes: number, isBackground = false) => ({ step: 'x', body: 'code' as const, task: '', isBackground, canPause: true, isChrome: false, progress: '2 of 5', since: s.at - minutes * 60_000 })
  const turns = { slow: turn(12), quick: turn(9), job: turn(50, true) }
  const stuck = (wait: number) => Object.fromEntries(notesFrom(s, {}, turns, '', {}, wait).map(n => [n.id, n.stuck]))
  expect(stuck(600_000)).toEqual({ slow: '12 min', quick: undefined, job: undefined })
  expect(stuck(0)).toEqual({ slow: undefined, quick: undefined, job: undefined })
  const notes = notesFrom(s, {}, turns, '', {}, 600_000)
  expect(withRobots(notes, []).filter(n => n.robot).map(n => n.id)).toEqual(['slow'])
  // Dots become the robot, and the robot dots once it goes on.
  const before = withRobots(notesFrom(s, {}, turns, ''), [])
  const after = withRobots(notes, before)
  expect(changedFrom(after, before)).toEqual({ slow: { from: 4 } })
  expect(changedFrom(before, after)).toEqual({ slow: { back: after.find(n => n.id === 'slow')!.robot } })
  expect(notes[0]!.progress).toBe('2 of 5')
  const plan = ['completed', 'in_progress', 'pending'].map(status => ({ content: 'x', status }))
  expect([progressOf(plan), progressOf([]), progressOf(plan.slice(1, 2))]).toEqual(['2 of 3', '', ''])
})

test('a question that waits, and one that comes back, are heard once', async () => {
  const s = scan({ q: app({ ask: 200_000 }) })
  s.since = 0
  const heard = (before: number, at: number, later = {}, hidden: any[] = [], wait = 600_000) => reminderFor(before, { ...s, at }, later, {}, hidden, {}, wait)
  expect([heard(790_000, 799_000), heard(790_000, 800_000), heard(800_000, 810_000)]).toEqual([undefined, 'ask', undefined])
  expect([heard(790_000, 800_000, {}, ['sound']), heard(790_000, 800_000, {}, ['ask']), heard(790_000, 800_000, {}, [], 0), heard(0, 800_000)]).toEqual([undefined, undefined, undefined, undefined])
  const later = { z: { title: 'z', project: 'p', text: 't', at: 1, due: 500_000 } }
  expect([heard(490_000, 499_000, later), heard(490_000, 500_000, later), heard(500_000, 510_000, later)]).toEqual([undefined, 'ask', undefined])
  expect(heard(490_000, 500_000, later, ['later'])).toBe(undefined)
  expect(withDue([], later, 499_999)).toEqual([])
  expect(withDue([], later, 500_000)).toMatchObject([{ id: 'z', title: 'z', kind: 'done', at: 500_000, detail: 't', isReminder: true }])
})

test('a time to come back is read the way people type it', async () => {
  // A Monday.
  const now = new Date(2026, 11, 28, 14, 20).getTime()
  const at = (text: string) => {
    const due = dueFrom(text, now)
    return due && whenOf(due, now)
  }
  const good: Record<string, string> = {
    '16:30': 'today 16:30', '9': 'Tue 29 Dec 9:00', '14.45': 'today 14:45', '2h': 'today 16:20', 'in 30 min': 'today 14:50', '1.5 hours': 'today 15:50', '1,5h': 'today 15:50', '3 days': 'Thu 31 Dec 14:20', '1w': 'Mon 4 Jan 14:20',
    tonight: 'today 19:00', tomorrow: 'Tue 29 Dec 9:00', 'Tomorrow at 8:15': 'Tue 29 Dec 8:15', fri: 'Fri 1 Jan 9:00', 'friday 10:00': 'Fri 1 Jan 10:00', monday: 'Mon 4 Jan 9:00', 'mon 16': 'today 16:00', '3 jan': 'Sun 3 Jan 9:00', '3 january 8:05': 'Sun 3 Jan 8:05', '28 dec 15:00': 'today 15:00',
  }
  expect(Object.fromEntries(Object.keys(good).map(text => [text, at(text)]))).toEqual(good)
  for (const bad of ['', '  ', 'soon', '25:00', '10:75', 'today 9:00', '31 feb', '0h', '0', '500 days', '99999999999w', '3 foo', '-2h']) expect([bad, bad === '0' ? undefined : at(bad)]).toEqual([bad, undefined])
  expect(choicesAt(now).map(([label, due]) => [label, whenOf(due, now)])).toEqual([['Tonight 19:00', 'today 19:00'], ['Tomorrow 9:00', 'Tue 29 Dec 9:00'], ['Monday 9:00', 'Mon 4 Jan 9:00']])
  // Late on a Sunday: no tonight, and Monday is tomorrow.
  expect(choicesAt(new Date(2026, 11, 27, 20, 0).getTime()).map(([label]) => label)).toEqual(['Tomorrow 9:00'])
})

test('a shortcut needs a key macOS knows, and more than Shift for a letter', async () => {
  expect(keyOf('ctrl+option+n')).toEqual({ code: 45, modifiers: 6144 })
  expect(keyOf('Cmd + Shift + J')).toEqual({ code: 38, modifiers: 768 })
  expect(keyOf('f6')).toEqual({ code: 97, modifiers: 0 })
  expect(keyOf('cmd+j')).toEqual({ code: 38, modifiers: 256 })
  expect(shortcutOf(6144 + 45)).toBe('ctrl+option+n')
  expect(shortcutOf(97)).toBe('f6')
  // Never something that is typed, nor Cmd+C or Escape, and what comes out is one that macOS takes.
  for (const bad of [45, 512 + 45, 256 + 8, 53, 0, Number('')]) expect([bad, shortcutOf(bad)]).toEqual([bad, ''])
  const all = readKey.at(-1)!.split(' ').map(Number).filter(n => n !== 53)
  expect(all.every(n => keyOf(shortcutOf(n)) && keyOf(shortcutOf(n))!.code + keyOf(shortcutOf(n))!.modifiers === n)).toBe(true)
  for (const bad of ['', 'n', 'shift+n', 'ctrl+', 'hyper+n', 'ctrl+foo', 'ctrl', "ctrl+n; rm -rf /"]) expect([bad, keyOf(bad)]).toEqual([bad, undefined])
})

test('folders differ in color as long as there are enough, and keep theirs', () => {
  const some = PALETTE.map((_, i) => `/x/f${i}`)
  expect(new Set(Object.values(colorsOf(some, {}))).size).toBe(PALETTE.length)
  expect(Object.keys(colorsOf([...some, '/x/more', ''], {})).length).toBe(PALETTE.length + 1)
  expect(colorsOf(['/x/a', '/x/b'], { '/x/a': '#123456' })['/x/b']).toBe(colorsOf(['/x/b', '/x/a'], {})['/x/b'])
})

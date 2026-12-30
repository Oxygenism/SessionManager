import type { EngineInterface } from 'claude-code'

import type { Board, Feature, Later, Note, Options, Pause, Places } from '../types'
import { foldersFrom, WEEK, appFrom, changedFrom, freeAt, holdFor, isUnseen, jobsFrom, limitOf, notesFrom, ongoing, pickedUp, placesFrom, procFrom, reminderFor, shareOf, soundFor, usageAfter, withDue, withRobots } from './notes'
import type { Cleared, Hold, Pauses, Proc, Scan, Turn, Turns, Usage } from './notes'
import { OPTIONS } from './options'
import { BACK_TIME, EXIT_TIME, changeTime } from './robots'
import type { Exit, Robot } from './robots'
import { change, values } from './state'

export type Sound = 'ask' | 'done' | undefined

export const TICK = 1000
// How often a session looks by itself. What changes is signalled at once: this is for the rest, such as a background
// command that ends or a session renamed in the app.
export const PERIOD = 10 * TICK
// macOS carries this name from the session that changed the board to the ones that listen. It shows nothing and holds no data.
const SIGNAL = 'local.session-notifications.board'
export const LISTEN = ['/usr/bin/notifyutil', '-w', SIGNAL]
const MINUTE = 60 * TICK
const HOUR = 60 * MINUTE

// The session this runs in, and the board its own values were last set from.
let me = ''
let last = ''
// When this session last told what it does.
let toldAt = 0
// What is moving in this bar right now, by session.
type Play = Pick<Note, 'robot' | 'from' | 'back' | 'exit'>
let playing: Record<string, Play> = {}
// Worked when last listed. The app writes the end of a turn down a little later, and only then it is listed again.
let lost: Note[] = []
export function begin(id: string): void {
  me = id
  last = ''
  playing = {}
  lost = []
}

// Reads only the files that changed since the last scan. A file caught half-written keeps its previous facts.
async function readChanged<T extends { mtime: number }>(
  $: EngineInterface,
  dir: string,
  name: RegExp,
  after: number,
  known: Record<string, T>,
  parse: (json: string, mtime: number) => T,
): Promise<Record<string, T>> {
  const found: Record<string, T> = {}
  for (const file of await $.fs.list(dir)) {
    const id = name.exec(file.name)?.[1]
    if (id === undefined || file.mtimeMs < after) continue
    const old = known[id]
    const fact =
      old?.mtime === file.mtimeMs
        ? old
        : await $.fs
            .read(`${dir}/${file.name}`)
            .then(json => parse(json, file.mtimeMs))
            .catch(() => old)
    if (fact) found[id] = fact
  }
  return found
}

// `folder`: where to move to, instead of a prompt.
type Request = { text: string; at: number; folder?: string }
type Entry = number | string | Later[string] | Request

// Adds entries to a shared list; one that is undefined is taken out.
export async function put($: EngineInterface, key: 'dismissed' | 'paused' | 'later' | 'nested' | 'stopped' | 'requests' | 'looked', entries: Record<string, Entry | undefined>): Promise<void> {
  for (let i = 0; i < 5; i++) {
    const { value, version } = await $.store.get(key, { isVersioned: true })
    const all = Object.entries({ ...(value as Record<string, Entry> | undefined), ...entries }).filter(([, v]) => v !== undefined)
    if ((await $.store.set(key, Object.fromEntries(all) as Record<string, Entry>, { ifVersion: version })).isSet) return
  }
}

export async function pauseOf($: EngineInterface, id: string): Promise<Pause | undefined> {
  return ((await $.store.get('paused')) as Pauses | undefined)?.[id]
}

export async function appDir($: EngineInterface): Promise<string> {
  const account = await $.env.get('CLAUDE_CODE_ACCOUNT_UUID')
  const organization = await $.env.get('CLAUDE_CODE_ORGANIZATION_UUID')
  return `${await $.env.get('HOME')}/Library/Application Support/Claude/claude-code-sessions/${account}/${organization}`
}

// Has the app take a session out of its archive, if it is in there. Resolves to why not, or '' once it is out.
export async function unarchive($: EngineInterface, id: string): Promise<string> {
  let said = ''
  for (let i = 0; i < 10; i++) {
    const json = await $.fs.read(`${await appDir($)}/${id}.json`).catch(() => '')
    if (!json || !appFrom(json, 0).isArchived) return ''
    if (i === 0)
      said = await $.mcp.call('ccd_session_mgmt', 'unarchive_session', { session_id: id }).then(
        r => r.content.map(c => ('text' in c ? String(c.text) : '')).join(' '),
        error => String(error instanceof Error ? error.message : error),
      )
    await $.clock.sleep(300)
  }
  return said.trim().slice(0, 300) || 'The app did not do this, and gave no reason.'
}

// shortcut: up to 0.15 the list held what was archived from the bar, remove this once nobody runs that any more.
export async function keepArchived($: EngineInterface): Promise<void> {
  const old = (await $.store.get('archived')) as Later | undefined
  if (!old) return
  await put($, 'later', { ...old, ...((await $.store.get('later')) as Later | undefined) })
  await $.store.delete('archived')
}

// The sessions with a shell still running. Listing every process with its command is slow: that is left to pgrep, and ps
// only names the parents of what it found.
async function findJobs($: EngineInterface, procs: Record<string, Proc>, old: string[] | undefined): Promise<string[] | undefined> {
  // Every shell of Claude's Bash tool sources a snapshot from this folder; MCP servers and the like do not.
  const shells = await $.process.run(['/usr/bin/pgrep', '-f', '/shell-snapshots/']).catch(() => undefined)
  // 1: there are none.
  if (!shells || shells.exitCode > 1) return old
  const pids = shells.stdout.split(/\s+/).filter(Boolean)
  if (pids.length === 0) return []
  const parents = await $.process.run(['/bin/ps', '-o', 'ppid=', '-p', pids.join()]).catch(() => undefined)
  return parents ? jobsFrom(parents.stdout, procs) : old
}

// Takes out what nobody needs any more: keys of versions before 0.5, and entries of sessions that are gone.
async function tidy($: EngineInterface, found: Scan): Promise<void> {
  // A session that was killed leaves its listener behind, and that then belongs to process 1. No other listener does.
  await $.process.run(['/usr/bin/pkill', '-P', '1', '-f', `^${LISTEN.join(' ')}$`]).catch(() => {})
  const hosts = new Set([me, ...Object.values(found.procs).map(p => p.host)])
  for (const key of await $.store.keys()) {
    const isOld = ['scan', 'cleared', 'background', 'seen'].includes(key) || key.startsWith('step:')
    if (isOld || (key.startsWith('turn:') && !hosts.has(key.slice(5)))) await $.store.delete(key)
  }
  // Every account shares this store. One folder that can't be read, and nothing is known to be gone.
  const kept = await recorded($).catch(() => undefined)
  if (!kept) return
  for (const key of ['dismissed', 'nested', 'stopped', 'requests', 'paused', 'looked'] as const) {
    const gone = Object.keys(((await $.store.get(key)) as Record<string, Entry> | undefined) ?? {}).filter(id => !kept.has(id))
    if (gone.length > 0) await put($, key, Object.fromEntries(gone.map(id => [id, undefined])))
  }
}

// The sessions the app has a record of, in whichever account and organization.
async function recorded($: EngineInterface): Promise<Set<string>> {
  let dirs = [(await appDir($)).split('/').slice(0, -2).join('/')]
  for (let i = 0; i < 2; i++) {
    const inside = await Promise.all(dirs.map(async dir => (await $.fs.list(dir)).filter(f => f.kind === 'dir').map(f => `${dir}/${f.name}`)))
    dirs = inside.flat()
  }
  const files = (await Promise.all(dirs.map(dir => $.fs.list(dir)))).flat()
  return new Set(files.map(f => f.name.replace(/\.json$/, '')))
}

// Reads what the app and the running sessions say. Resolves to the sound to play for what is new since `before`.
async function scan($: EngineInterface, before: number, now: number, tries = 3): Promise<Sound> {
  const { value, version } = await $.store.get('records', { isVersioned: true })
  const held = value as Scan | undefined
  const old: Scan = { ...(held ?? { since: now, apps: {}, procs: {} }), at: before }
  const claudeDir = (await $.env.get('CLAUDE_CONFIG_DIR')) ?? `${await $.env.get('HOME')}/.claude`
  // Only <pid>.json: the .key files beside them are secrets.
  const procs = await readChanged($, `${claudeDir}/sessions`, /^(\d+)\.json$/, 0, old.procs, procFrom)
  const isUntidy = now - (old.tidied ?? 0) > HOUR
  // Those of versions before 0.31 do not say when it was started: read them again.
  const known = Object.fromEntries(Object.entries(old.apps).filter(([, a]) => a.born !== undefined))
  const next: Scan = {
    at: now,
    since: old.since,
    apps: await readChanged($, await appDir($), /^(local_[\w-]+)\.json$/, now - WEEK, known, appFrom),
    procs,
    jobs: await findJobs($, procs, old.jobs),
    tidied: isUntidy ? now : old.tidied,
  }
  if (JSON.stringify({ ...next, at: 0 }) !== JSON.stringify({ ...old, at: 0 }) && !(await $.store.set('records', next, { ifVersion: version })).isSet)
    // Another session scanned at the same time. Again, from what it found: else both play the sound for the same news.
    return tries > 1 ? scan($, before, now, tries - 1) : undefined
  if (isUntidy) await tidy($, next)

  const pauses = ((await $.store.get('paused')) as Pauses | undefined) ?? {}
  const back = pickedUp(((await $.store.get('later')) as Later | undefined) ?? {}, next, pauses)
  if (back.length > 0) await put($, 'later', Object.fromEntries(back.map(id => [id, undefined])))

  const later = ((await $.store.get('later')) as Later | undefined) ?? {}
  const cleared = await clearedOf($)
  const hidden = ((await $.store.get('off')) as Feature[] | undefined) ?? []
  return soundFor(old, next, cleared, hidden, { ...pauses, ...(await stoppedOf($)) }) ?? reminderFor(before, next, later, cleared, hidden, pauses, (await optionsOf($)).remindAfter * MINUTE)
}

// The environments the person saved in the app, and when they were last asked for.
type Known = { at: number; places: Places }

// Asks the app for them, unless that was done less than `rest` ago. False if it does not say, and then the ones from before stay.
export async function learnPlaces($: EngineInterface, rest: number): Promise<boolean> {
  const now = await $.clock.now()
  const known = (await $.store.get('places')) as Known | undefined
  if (known && now - known.at < rest) return true
  const places = await $.mcp.call('ccd_session', 'list_start_targets', {}).then(
    r => placesFrom(r.content.map(c => ('text' in c ? String(c.text) : '')).join('\n')),
    () => undefined,
  )
  await $.store.set('places', { at: now, places: places ?? known?.places ?? {} })
  return places !== undefined
}

export async function optionsOf($: EngineInterface): Promise<Options> {
  return { ...OPTIONS, ...((await $.store.get('options')) as Partial<Options> | undefined) }
}

// Pauses or resumes for the 5-hour limit, if that is due.
async function guard($: EngineInterface, now: number): Promise<void> {
  const { value, version } = await $.store.get('hold', { isVersioned: true })
  const { pauseAt } = await optionsOf($)
  if (!value && pauseAt === 0) return
  const procs = ((await $.store.get('records')) as Scan | undefined)?.procs ?? {}
  const pauses = ((await $.store.get('paused')) as Pauses | undefined) ?? {}
  const due = holdFor(value as Hold | undefined, (await $.store.get('usage')) as Usage | undefined, pauseAt, procs, pauses, now)
  // Of two sessions that see this at once, one acts.
  if (due && (await $.store.set('hold', due.held ?? null, { ifVersion: version })).isSet) await put($, 'paused', due.set)
}

// These are in the hands of the person again: they do not go on by themselves.
export async function letGo($: EngineInterface, ids: string[]): Promise<void> {
  const { value, version } = await $.store.get('hold', { isVersioned: true })
  const held = value as Hold | undefined
  if (held?.ids.some(id => ids.includes(id))) await $.store.set('hold', { ...held, ids: held.ids.filter(id => !ids.includes(id)) }, { ifVersion: version })
}

// Until when the news of a session was dealt with: removed, or put away for later.
// Leaves something for another session to do. Its own mod gives it that as a prompt of the person: a message from this
// session would only be one from another Claude. False if it is not loaded, so that nobody would pick it up.
export async function request($: EngineInterface, id: string, text: string, folder?: string): Promise<boolean> {
  const found = (await $.store.get('records')) as Scan | undefined
  if (!Object.values(found?.procs ?? {}).some(p => p.host === id)) return false
  await put($, 'requests', { [id]: { text, at: await $.clock.now(), folder } })
  await $.process.run(['/usr/bin/notifyutil', '-p', SIGNAL]).catch(() => {})
  return true
}

// Takes what was left for this session, once. Nobody expects an old one any more.
export async function requestFor($: EngineInterface, me: string): Promise<Request | undefined> {
  const left = ((await $.store.get('requests')) as Record<string, Request> | undefined)?.[me]
  if (!left) return undefined
  await put($, 'requests', { [me]: undefined })
  return (await $.clock.now()) - left.at < 10 * MINUTE ? left : undefined
}

async function stoppedOf($: EngineInterface): Promise<Record<string, number>> {
  return ((await $.store.get('stopped')) as Record<string, number> | undefined) ?? {}
}

// Keeps whether the last turn of a session was cut off by the person: the app's record only says that it is over.
export async function markStopped($: EngineInterface, id: string, isStopped: boolean): Promise<void> {
  if (isStopped || (await stoppedOf($))[id]) await put($, 'stopped', { [id]: isStopped ? await $.clock.now() : undefined })
}

// Shows a new title at once. The next scan would find it too, but that takes up to a period.
export async function retitle($: EngineInterface, id: string, title: string): Promise<void> {
  for (let i = 0; i < 3; i++) {
    const { value, version } = await $.store.get('records', { isVersioned: true })
    const found = value as Scan | undefined
    const app = found?.apps[id]
    if (!found || !app || (await $.store.set('records', { ...found, apps: { ...found.apps, [id]: { ...app, title } } }, { ifVersion: version })).isSet) break
  }
  await draw($)
}

async function clearedOf($: EngineInterface): Promise<Cleared> {
  const cleared = { ...((await $.store.get('dismissed')) as Cleared | undefined) }
  for (const [id, { at }] of Object.entries(((await $.store.get('later')) as Later | undefined) ?? {})) cleared[id] = Math.max(cleared[id] ?? 0, at)
  return cleared
}

// Works out what every bar shows, leaves it on the board, where the other sessions get it all in one read, and tells them.
export async function draw($: EngineInterface, tries = 3): Promise<void> {
  const { value, version } = await $.store.get('board', { isVersioned: true })
  const found = (await $.store.get('records')) as Scan | undefined
  if (!found) return
  const now = await $.clock.now()
  const turns: Turns = {}
  for (const { host, status } of Object.values(found.procs)) {
    if (!host || (status !== 'busy' && !found.jobs?.includes(host))) continue
    const turn = (await $.store.get(`turn:${host}`)) as Turn | undefined
    if (turn) turns[host] = turn
  }
  const cleared = await clearedOf($)
  const pauses = ((await $.store.get('paused')) as Pauses | undefined) ?? {}
  const usage = (await $.store.get('usage')) as Usage | undefined
  const later = Object.entries(((await $.store.get('later')) as Later | undefined) ?? {})
  const options = await optionsOf($)
  const held = (await $.store.get('hold')) as Hold | undefined
  const off = ((await $.store.get('off')) as Feature[] | undefined) ?? []
  // Where the person put one goes before which session started it. '' is on its own.
  const nested = ((await $.store.get('nested')) as Record<string, string> | undefined) ?? {}
  const stopped = await stoppedOf($)
  const listed = withDue(notesFrom({ ...found, at: now }, cleared, turns, '', pauses, options.remindAfter * MINUTE), off.includes('later') ? {} : Object.fromEntries(later), now)
  const places = options.sortBy === 'environment' ? (((await $.store.get('places')) as Known | undefined)?.places ?? {}) : {}
  const projectOf = (id: string, project: string) => places[found.apps[id]?.folder ?? ''] ?? project
  const board: Board = {
    at: (value as Board | undefined)?.at ?? 0,
    isOpen: (await $.store.get('isOpen')) === true,
    view: ((await $.store.get('view')) as Board['view'] | undefined) ?? '',
    off,
    folded: ((await $.store.get('folded')) as string[] | undefined) ?? [],
    later: Object.fromEntries(later.filter(([, a]) => a.due === undefined || a.due > now).map(([id, a]) => [id, { ...a, project: projectOf(id, a.project) }])),
    limit: limitOf(usage, now),
    options,
    folders: foldersFrom(Object.values(found.apps), options.folderOrder, places),
    places,
    notes: withRobots(listed.map(n => (n.kind === 'done' && stopped[n.id] ? { ...n, isStopped: true } : n)), (value as Board | undefined)?.notes ?? []).map(n => ({
      ...n,
      project: projectOf(n.id, n.project),
      parent: nested[n.id] ?? n.parent,
      usage: shareOf(usage, n.id, now),
      until: n.pause === 'paused' && held?.ids.includes(n.id) ? freeAt(held, usage) : undefined,
    })),
  }
  const looked = ((await $.store.get('looked')) as Record<string, number> | undefined) ?? {}
  // From versions 0.32 and 0.33, that kept one time for all.
  const floor = ((await $.store.get('heeded')) as number | undefined) ?? found.since
  for (const n of board.notes) if (isUnseen(n, looked, floor)) n.isUnseen = true
  const isNew = JSON.stringify(board) !== JSON.stringify(value)
  // Somebody else just wrote one, perhaps without what is new here.
  if (isNew && !(await $.store.set('board', board, { ifVersion: version })).isSet && tries > 1) return draw($, tries - 1)
  await show($, board)
  if (isNew) await $.process.run(['/usr/bin/notifyutil', '-p', SIGNAL]).catch(() => {})
}

// Shows what another session left on the board.
export async function look($: EngineInterface): Promise<void> {
  const board = (await $.store.get('board')) as Board | undefined
  if (board) await show($, board)
}

// Shows a board in this session's own bar.
async function show($: EngineInterface, { at: _, ...board }: Board): Promise<void> {
  const text = JSON.stringify(board)
  if (text === last) return
  // Nothing shown yet, or not for a while: then what is there now did not change just now.
  const isFresh = last !== ''
  last = text
  const before = [...lost, ...(await values($)).notes]
  lost = before.filter(n => n.kind === 'working' && !board.notes.some(b => b.id === n.id))
  if (isFresh)
    for (const [id, move] of Object.entries(changedFrom(board.notes, before))) {
      const robot = board.notes.find(n => n.id === id)?.robot
      const now = playing[id]
      if (now?.exit || (now?.back && robot && move.back)) continue
      // Told to resume, it stays dots until its turn starts, and then goes on with the same picture.
      if (move.back) play($, id, move, robot ? MINUTE : BACK_TIME)
      else play($, id, { ...move, robot }, changeTime(robot as Robot))
    }
  // A session that still runs an earlier version leaves out what is newer than that: a bar that misses a setting is not drawn.
  await change($, { ...board, folders: board.folders ?? [], places: board.places ?? {}, options: await optionsOf($), notes: dressed(board.notes.map(n => ({ ...n, isCurrent: n.id === me }))) })
}

// Only once: a bar that is drawn anew later, as after opening the settings, shows how things are by then.
function play($: EngineInterface, id: string, move: Play, time: number): void {
  playing[id] = move
  void $.clock
    .sleep(time)
    .then(async () => {
      if (playing[id] === move) await stay($, [id])
    })
    .catch(() => {})
}

// Adds what moves to the notes.
function dressed(notes: Note[]): Note[] {
  return notes.map(n => {
    const { robot, from, back, exit }: Play = playing[n.id] ?? {}
    return { ...n, from: robot === n.robot ? from : undefined, back: n.robot && n.pause !== 'resume' ? undefined : back, exit }
  })
}

// Nothing moves any more: these are as the board says.
export async function stay($: EngineInterface, ids: string[]): Promise<void> {
  for (const id of ids) delete playing[id]
  await change($, { notes: dressed((await values($)).notes) })
}

// Lets these leave this bar, and resolves once they have.
export async function leave($: EngineInterface, ids: string[], how: Exit): Promise<void> {
  if ((await values($)).off.includes('motion')) return
  for (const id of ids) playing[id] = { exit: how }
  await change($, { notes: dressed((await values($)).notes) })
  await $.clock.sleep(EXIT_TIME[how])
}

// Once per period. Every open session runs this mod: the first to claim the board scans for all of them, and alone gets the
// sound to play. The others only read the board.
export async function follow($: EngineInterface, isNew: boolean): Promise<Sound> {
  const now = await $.clock.now()
  const board = (await $.store.get('board')) as Board | undefined
  if (board && now - board.at < PERIOD - 200) {
    if (isNew) await draw($)
    else await show($, board)
    return undefined
  }
  const sound = await claim($, PERIOD - 200)
  if ((await optionsOf($)).sortBy === 'environment') await learnPlaces($, 10 * MINUTE)
  return sound
}

// Scans, unless another session did so less than `rest` ago.
async function claim($: EngineInterface, rest: number, tries = 3): Promise<Sound> {
  const now = await $.clock.now()
  const { value, version } = await $.store.get('board', { isVersioned: true })
  const held = (value as Board | undefined) ?? { at: 0, isOpen: false, view: '', off: [], folded: [], later: {}, limit: '', options: OPTIONS, folders: [], places: {}, notes: [] }
  if (now - held.at < rest) return undefined
  if (!(await $.store.set('board', { ...held, at: now }, { ifVersion: version })).isSet) return tries > 1 ? claim($, rest, tries - 1) : undefined
  const sound = await scan($, held.at, now)
  await guard($, now)
  await draw($)
  return sound
}

// This session just became `status`: has all bars show that. The engine and the app write it in their files a moment later,
// and the app's summary, with the question if there is one, takes seconds. Only a change in those files leads to a scan.
export async function report($: EngineInterface, status: string, isStale: () => boolean, play: (sound: Sound) => void): Promise<void> {
  const record = `${await appDir($)}/${me}.json`
  let seen = -1
  for (let i = 0; i < 27 && !isStale(); i++) {
    await $.clock.sleep(i === 0 ? 50 : 300)
    const at = (await $.fs.stat(record).catch(() => undefined))?.mtimeMs ?? 0
    const found = (await $.store.get('records')) as Scan | undefined
    const isKnown = Object.values(found?.procs ?? {}).some(p => p.host === me && p.status === status)
    if (isKnown && status === 'busy') return
    // The first seconds only: a session whose file never says so is left to the timer.
    if (at === seen && (isKnown || i > 5)) continue
    seen = at
    play(await claim($, 0))
  }
}

// Whether the last scan saw no shell of this session.
export async function hasNoJob($: EngineInterface): Promise<boolean> {
  return ((await $.store.get('records')) as Scan | undefined)?.jobs?.includes(me) === false
}

// Stops what this session has going. Its shell jobs run on: they cost no tokens.
export async function halt($: EngineInterface, me: string, turnId: string | undefined): Promise<Pause | undefined> {
  // First of all: the next request to the model goes out within milliseconds.
  if (turnId !== undefined) await $.turn.abort({ turnId }).catch(() => {})
  const agents = (await $.agent.list()).filter(a => a.status === 'running')
  const jobs = ((await $.store.get('records')) as Scan | undefined)?.jobs ?? []
  if (turnId === undefined && agents.length === 0 && !jobs.includes(me)) {
    // It finished by itself just before.
    await put($, 'paused', { [me]: undefined })
    return undefined
  }
  await put($, 'paused', { [me]: 'paused' })
  for (const agent of agents) await $.tool.call({ tool: 'TaskStop', task_id: agent.id }).catch(() => {})
  return 'paused'
}

// No longer paused, and the turn that was cut off is not news either.
export async function release($: EngineInterface, me: string): Promise<void> {
  await put($, 'dismissed', { [me]: await $.clock.now() })
  await put($, 'paused', { [me]: undefined })
}

// Counts what this session spent for the usage every session shows.
export async function spend($: EngineInterface, me: string, spent: number, limits: Parameters<typeof usageAfter>[3]): Promise<void> {
  for (let i = 0; i < 5; i++) {
    const { value, version } = await $.store.get('usage', { isVersioned: true })
    const next = usageAfter(value as Usage | undefined, me, spent, limits)
    if (!next || (await $.store.set('usage', next, { ifVersion: version })).isSet) return
  }
}

// Tells the other sessions what this one does, if that changed.
// `isMoving`: a subagent did something, so its step is not stuck.
export async function publish($: EngineInterface, me: string, own: Turn | undefined, isOver: boolean, told: string, isMoving: boolean): Promise<string> {
  // The engine calls a session busy while a subagent runs, also after the turn that started it.
  const agent = isOver ? (await $.agent.list()).find(a => a.status === 'running') : undefined
  const turn: Turn | undefined = agent ? { step: ongoing(agent.description), body: 'default', task: '', isBackground: true, canPause: true, isChrome: false } : own
  const text = turn ? JSON.stringify(turn) : ''
  const now = await $.clock.now()
  if (text !== told || (turn && isMoving && now - toldAt > MINUTE)) {
    toldAt = now
    await (turn ? $.store.set(`turn:${me}`, { ...turn, since: now }) : $.store.delete(`turn:${me}`))
  }
  return text
}

// Has the bar of a session that was just opened from another bar show its own row: each bar starts at the top.
// shortcut: the engine takes a bar of less than 16 lines to show everything, and does not move it. Until the app tells it the height.
export async function reveal($: EngineInterface): Promise<void> {
  const opened = (await $.store.get('opened')) as { id: string; at: number } | undefined
  if (!opened || opened.id !== me || (await $.clock.now()) - opened.at > 10_000) return
  // Twice: the app measures the rows once they are drawn, and that takes longer in a long chat.
  for (const wait of [400, 800]) {
    await $.clock.sleep(wait)
    await $.ui.scroll({ to: { key: `open-${me}` } })
  }
}

// This session comes on screen or leaves it: if it is marked, the person has seen it now.
export async function heed($: EngineInterface): Promise<void> {
  const board = (await $.store.get('board')) as Board | undefined
  if (!board?.notes.some(n => n.id === me && n.isUnseen)) return
  await put($, 'looked', { [me]: await $.clock.now() })
  await draw($)
}

import type { Body, Feature, Kind, Later, Note, Pause, Places } from '../types'
import { robotsOf } from './robots'
import type { Robot, RobotKind } from './robots'

// What the desktop app's own record of a session says (claude-code-sessions/**/local_<id>.json).
export type App = { mtime: number; title: string; project: string; folder?: string; edge: number; ask: number; isBlocked: boolean; isArchived: boolean; question: string; summary: string; parent?: string; born?: number }
// What the running process of a session says (~/.claude/sessions/<pid>.json).
export type Proc = { mtime: number; host: string; status: string; at: number; prompted: number; waitingFor: string }
export type Scan = { at: number; since: number; apps: Record<string, App>; procs: Record<string, Proc>; jobs?: string[]; tidied?: number }
export type Cleared = Record<string, number>
export type Pauses = Record<string, Pause>
export type Activity = { step: string; body: Body }
// What a session says about itself: what it does now, since when, its task list's step, and whether its turn is over while a subagent
// still runs. Versions that cannot be paused do not say canPause.
export type Turn = Activity & { task: string; isBackground: boolean; canPause: boolean; isChrome: boolean; tab?: string; progress?: string; since?: number }
export type Turns = Record<string, Turn>
export type Plan = { content: string; status: string }[]

// What the sessions together used of the running 5-hour window, in the engine's own cost estimate. `from` is how full the
// window was when the counting began: nobody knows whose that part is.
export type Usage = { reset: number; from: number; percent: number; isPaid: boolean; by: Record<string, { spent: number; paid: number }>; week?: { percent: number; reset: number } }
// The sessions that were paused for the 5-hour limit, and when that window ends.
export type Hold = { reset: number; ids: string[] }
type Limit = { kind: string; percentUsed: number; resetsAt?: string }

// Adds what a session spent since its previous reading. The 5-hour percentage is the account's, so a share is an estimate.
export function usageAfter(old: Usage | undefined, id: string, spent: number, limits: readonly Limit[]): Usage | undefined {
  const window = limits.find(l => l.kind === 'five_hour')
  const reset = Date.parse(window?.resetsAt ?? '')
  if (!window || Number.isNaN(reset)) return old
  // The same window may be reported with a slightly different end.
  const slack = 600_000
  if (old && old.reset - reset > slack) return old
  const isNew = !old || reset - old.reset > slack
  const now: Usage = isNew ? { isPaid: false, week: old?.week, reset, from: old ? 0 : window.percentUsed, percent: 0, by: {} as Usage['by'] } : old
  // Past a limit of the plan, whatever still gets an answer is paid for.
  const isPaid = limits.some(l => (l.kind === 'five_hour' || l.kind === 'seven_day') && l.percentUsed >= 100)
  const mine = now.by[id] ?? { spent: 0, paid: 0 }
  const week = limits.find(l => l.kind === 'seven_day')
  const weekReset = Date.parse(week?.resetsAt ?? '')
  return {
    ...now,
    week: week && !Number.isNaN(weekReset) ? { percent: week.percentUsed, reset: weekReset } : now.week,
    percent: Math.max(now.percent, window.percentUsed),
    isPaid,
    by: { ...now.by, [id]: { spent: mine.spent + spent, paid: mine.paid + (isPaid ? spent : 0) } },
  }
}

export function shareOf(usage: Usage | undefined, id: string, now: number): string {
  const mine = usage?.by[id]
  if (!usage || !mine || now > usage.reset) return ''
  if (usage.isPaid && mine.paid > 0) return `paid usage ~$${mine.paid.toFixed(2)}`
  const total = Object.values(usage.by).reduce((sum, s) => sum + s.spent, 0)
  if (total === 0 || mine.spent === 0) return ''
  const share = ((usage.percent - usage.from) * mine.spent) / total
  return share < 1 ? '<1% of 5 h limit' : `~${Math.round(share)}% of 5 h limit`
}

export function limitOf(usage: Usage | undefined, now: number): string {
  if (!usage || now > usage.reset) return ''
  return usage.isPaid ? 'plan limit reached, paid usage' : `${Math.round(usage.percent)}% of 5 h limit used`
}

const MINUTE = 60_000

// When those go on. With the week used up as well, going on sooner would be paid for.
export function freeAt(held: Hold, usage: Usage | undefined): number {
  const week = usage?.week
  return week && week.percent >= 100 && week.reset > held.reset ? week.reset : held.reset
}

// Pauses what runs once the 5-hour limit is nearly used, and lets that go on in the next window. Once per window: whoever
// resumes a session before that means it. Undefined if there is nothing to do.
export function holdFor(held: Hold | undefined, usage: Usage | undefined, pauseAt: number, procs: Record<string, Proc>, pauses: Pauses, now: number): { held?: Hold; set: Record<string, Pause | undefined> } | undefined {
  const hosts = Object.values(procs).filter(p => p.host)
  if (held) {
    const free = freeAt(held, usage)
    if (now > free + MINUTE) {
      // Not when the app was closed for long: by then nobody expects it. Nor one that is not loaded.
      const isLate = now - free > 12 * 60 * MINUTE
      const mine = held.ids.filter(id => (pauses[id] === 'paused' && !isLate && hosts.some(p => p.host === id)) || pauses[id] === 'pause')
      return { set: Object.fromEntries(mine.map(id => [id, pauses[id] === 'pause' ? undefined : 'resume'])) }
    }
  }
  if (pauseAt === 0 || !usage || now > usage.reset || usage.percent < pauseAt) return undefined
  if (held && usage.reset - held.reset < 10 * MINUTE) return undefined
  const ids = hosts.filter(p => (p.status === 'busy' || p.status === 'waiting') && !pauses[p.host]).map(p => p.host)
  return { held: { reset: usage.reset, ids }, set: Object.fromEntries(ids.map(id => [id, 'pause'])) }
}

// Adds those whose time to come back has come. One that is listed anyway has newer news, but a paused one never has any:
// that is left out until its time.
export function withDue(notes: Note[], later: Later, now: number): Note[] {
  const isDue = (id: string) => (later[id]?.due ?? Infinity) <= now
  const due = Object.entries(later).filter(([id]) => isDue(id) && !notes.some(n => n.id === id))
  return sorted([
    ...notes.flatMap(n => (n.pause !== 'paused' || !later[n.id] ? [n] : isDue(n.id) ? [{ ...n, isReminder: true }] : [])),
    ...due.map(([id, a]): Note => ({ id, title: a.title, project: a.project, kind: a.kind ?? 'done', at: a.due!, step: '', body: 'default', detail: a.text, isBackground: false, isCurrent: false, canPause: false, isReminder: true })),
  ])
}

// The sessions put away for later that were picked up again: a turn or a prompt came after. Not one that is still paused: the
// end of the turn that was cut off is written down after it was put away.
export function pickedUp(later: Later, scan: Scan, pauses: Pauses = {}): string[] {
  const procs = new Map(Object.values(scan.procs).map(p => [p.host, p]))
  return Object.entries(later)
    .filter(([id, { at }]) => {
      if (pauses[id] === 'paused') return false
      const proc = procs.get(id)
      return (scan.apps[id]?.edge ?? 0) > at || (proc !== undefined && proc.status !== 'idle' && proc.at > at)
    })
    .map(([id]) => id)
}

export const WEEK = 7 * 24 * 3600 * 1000

const num = (v: unknown) => (typeof v === 'number' ? v : 0)
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const line = (v: unknown) => str(v).replace(/\s+/g, ' ').trim()

export function duration(ms: number): string {
  const minutes = Math.floor(ms / 60_000)
  if (minutes < 1) return '<1 min'
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`
}

// The project folder of a session, from the app's record. The app gives a worktree a name of its own: it belongs to the folder
// it was made from. '' without a folder.
export function homeFrom(d: any): string {
  const cwd = str(d.cwd)
  const from = str(d.worktreeOf) || (str(d.worktreePath) ? str(d.originCwd) : '') || cwd
  return cwd.split('/').pop()!.startsWith('scratch-') ? '' : from.replace(/\/\.claude\/worktrees\/.*$/, '')
}

export const nameOfFolder = (path: string, places: Places = {}) => places[path] ?? (path.split('/').pop() || 'No folder')

// By name, and no folder last.
export const byName = (places: Places) => (a: string, b: string) =>
  Number(!a) - Number(!b) || nameOfFolder(a, places).localeCompare(nameOfFolder(b, places)) || a.localeCompare(b)

// The project folders of these sessions and of the environments: first those that were put in an order, then the others by name.
// '' is no folder.
export function foldersFrom(apps: App[], order: string[], places: Places): string[] {
  const all = [...new Set(['', ...Object.keys(places), ...apps.map(a => a.folder ?? '')])].sort(byName(places))
  return [...order.filter(f => all.includes(f)), ...all.filter(f => !order.includes(f))]
}

// The environments in what the app answers: some text, and then JSON. Undefined if it is something else.
// shortcut: one per folder. The app's link takes only a folder, and then picks the environment that was used last there.
export function placesFrom(answer: string): Places | undefined {
  try {
    const { presets } = JSON.parse(answer.slice(answer.search(/^\{/m)))
    const places: Places = {}
    for (const { name, kind, where } of presets) if (kind === 'local' && str(name) && str(where).startsWith('/')) places[where] ??= name
    return places
  } catch {
    return undefined
  }
}

export function appFrom(json: string, mtime: number): App {
  const d = JSON.parse(json)
  const folder = homeFrom(d)
  return {
    mtime,
    title: str(d.title) || 'Untitled session',
    project: folder && nameOfFolder(folder),
    folder,
    edge: num(d.lastTurnEdgeAt),
    ask: d.standingAsk ? num(d.standingAsk.at) || num(d.lastTurnEdgeAt) : 0,
    isBlocked: d.postTurnSummary?.status_category === 'blocked' && Boolean(d.postTurnSummary.needs_action),
    isArchived: d.isArchived === true,
    question: line(d.postTurnSummary?.needs_action),
    summary: line(d.postTurnSummary?.status_detail),
    parent: str(d.spawnedFrom?.sessionId),
    born: num(d.createdAt),
  }
}

export function procFrom(json: string, mtime: number): Proc {
  const d = JSON.parse(json)
  return { mtime, host: str(d.hostSessionId), status: str(d.status), at: num(d.statusUpdatedAt), prompted: num(d.promptedAt), waitingFor: str(d.waitingFor) }
}

const RANK: Record<Kind, number> = { ask: 0, done: 1, working: 2, paused: 3 }
const rankOf = (n: Note) => (n.isReminder ? Math.min(RANK[n.kind], RANK.done) : RANK[n.kind])
const sorted = (notes: Note[]) => notes.sort((a, b) => rankOf(a) - rankOf(b) || b.at - a.at)

export function notesFrom(scan: Scan, cleared: Cleared, turns: Turns, me: string, pauses: Pauses = {}, wait = 0): Note[] {
  const procs = new Map(Object.values(scan.procs).map(p => [p.host, p]))
  const notes: Note[] = []
  for (const [id, app] of Object.entries(scan.apps)) {
    const proc = procs.get(id)
    if (app.isArchived) continue
    const { title } = app
    // The app's own name for a session started without one.
    const project = app.project || 'No folder'
    const isCurrent = id === me
    const asked = proc?.status === 'waiting' ? proc.at : app.ask
    const isBusy = proc?.status === 'busy'
    const pause = pauses[id]
    if (pause === 'paused' || pause === 'resume') {
      notes.push({ id, title, project, kind: 'paused', at: app.edge, step: '', body: 'default', detail: app.summary, isBackground: false, isCurrent, pause, canPause: proc !== undefined })
      continue
    }
    if (proc && (isBusy || (asked === 0 && scan.jobs?.includes(id)))) {
      // A session on an earlier version leaves some of these out.
      const { step = '', body = 'default', task = '', isBackground = false, canPause = false, isChrome = false, tab = '', progress = '', since = scan.at }: Partial<Turn> = turns[id] ?? {}
      const detail = [duration(scan.at - (proc.prompted || proc.at)), task].filter(Boolean).join(' | ')
      // A job in background may well take hours.
      const stuck = wait > 0 && isBusy && !isBackground && scan.at - since >= wait ? duration(scan.at - since) : undefined
      notes.push({ id, title, project, kind: 'working', at: proc.at, progress, stuck, step, body, detail, isBackground: isBackground || !isBusy, isCurrent, pause, canPause, isChrome, tab })
      continue
    }
    // Having the session open does not take this away: the person does.
    const finished = app.edge > scan.since ? app.edge : 0
    const at = asked || finished
    if (at < scan.at - WEEK || at === 0 || (cleared[id] ?? 0) >= at) continue
    const kind = asked > 0 || app.isBlocked ? 'ask' : 'done'
    // A prompt that is open right now is newer than the summary of the last turn.
    const question = proc?.status === 'waiting' ? proc.waitingFor : app.question || app.summary
    notes.push({ id, title, project, kind, at, step: '', body: 'default', detail: kind === 'ask' ? question : app.summary, isBackground: false, isCurrent, canPause: false, isPermission: proc?.status === 'waiting' && /permission|sandbox/.test(proc.waitingFor) })
  }
  for (const n of notes) Object.assign(n, { parent: scan.apps[n.id]?.parent, born: scan.apps[n.id]?.born })
  return sorted(notes)
}

const robotKind = (n: Note): RobotKind | undefined => (n.kind === 'working' ? (n.stuck ? 'stuck' : undefined) : n.kind === 'ask' && n.isPermission ? 'permission' : n.kind)

// Gives each session that stands still a robot, and keeps the one it had while its state stays the same. A new one follows
// from the session and the time, so that sessions that work this out at once agree.
export function withRobots(notes: Note[], before: Note[]): Note[] {
  const old = new Map(before.map(n => [n.id, n]))
  return notes.map(n => {
    const kind = robotKind(n)
    if (!kind) return n
    const choice: Robot[] = n.isStopped ? ['nap'] : robotsOf(kind)
    const had = choice.find(name => name === old.get(n.id)?.robot)
    return { ...n, robot: had ?? choice[[...`${n.id}${n.at}`].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 9973, 0) % choice.length] }
  })
}

// What starts to move now, by session: dots that turn into a robot, four while a command ran, else three, or a robot that
// turns into dots.
export function changedFrom(notes: Note[], before: Note[]): Record<string, Pick<Note, 'from' | 'back'>> {
  const old = new Map(before.map(n => [n.id, n]))
  const moves: Record<string, Pick<Note, 'from' | 'back'>> = {}
  for (const n of notes) {
    const was = old.get(n.id)
    // One that was told to resume does not wait for its turn to start.
    if (n.robot && n.pause === 'resume') moves[n.id] = { back: n.robot }
    if (!was || n.robot === was.robot) continue
    // One that finished a moment ago and turns out to have a question starts over.
    const from = was.kind === 'working' && !was.robot ? (was.body === 'code' ? 4 : 3) : was.from
    if (n.robot && from) moves[n.id] = { from }
    else if (n.kind === 'working' && !n.robot && !n.isBackground) moves[n.id] = { back: was.robot }
  }
  return moves
}

// Puts sessions under the one that started them, if that is listed too. The most urgent of a group decides its place.
export function treeFrom(list: Note[]): { note: Note; kids: Note[] }[] {
  const byId = new Map(list.map(n => [n.id, n]))
  const top = (n: Note, seen = new Set<string>()): Note => {
    const parent = byId.get(n.parent ?? '')
    return parent && !seen.has(parent.id) ? top(parent, seen.add(n.id)) : n
  }
  const groups = new Map<Note, Note[]>()
  for (const n of list) {
    const root = top(n)
    groups.set(root, [...(groups.get(root) ?? []), ...(n === root ? [] : [n])])
  }
  return [...groups].map(([note, kids]) => ({ note, kids }))
}

// What to play a sound for: a session that got finished or asks something since the scan before. Not one that is `quiet`: the
// person paused or stopped that.
export function soundFor(old: Scan, next: Scan, cleared: Cleared, hidden: Feature[], quiet: Record<string, unknown> = {}): 'ask' | 'done' | undefined {
  // The very first scan finds everything at once.
  if (old.at === 0 || hidden.includes('sound')) return undefined
  // The app saves its summary just after the turn, and only that tells finished from needs input. Not every turn gets one.
  const settled = (scan: Scan) =>
    notesFrom(scan, cleared, {}, '').filter(n => !quiet[n.id] && (n.kind === 'ask' || (n.kind === 'done' && (n.detail || scan.at - n.at > 10_000))))
  const before = new Map(settled(old).map(n => [n.id, n.at]))
  // One turn's end and its question carry slightly different times: half a minute keeps that at one sound.
  const fresh = settled(next).filter(n => !hidden.includes(n.kind as Feature) && n.at > (before.get(n.id) ?? 0) + 30_000)
  return fresh.some(n => n.kind === 'ask') ? 'ask' : fresh.length > 0 ? 'done' : undefined
}

// Whether it alerted and was not opened since. `looked`: when each session was last on screen. `floor`: what is older does not count.
export const isUnseen = (n: Note, looked: Record<string, number>, floor: number) => (n.kind === 'ask' || n.kind === 'done') && !n.isStopped && n.at > Math.max(floor, looked[n.id] ?? 0)

// A second sound, once: for a question that has waited this long, and for one that comes back from the list for later.
export function reminderFor(before: number, next: Scan, later: Later, cleared: Cleared, hidden: Feature[], pauses: Pauses, wait: number): 'ask' | undefined {
  if (before === 0 || hidden.includes('sound')) return undefined
  const isNow = (at: number) => at > before && at <= next.at
  const isDue = !hidden.includes('later') && Object.values(later).some(a => a.due !== undefined && isNow(a.due))
  const hasWaited = wait > 0 && !hidden.includes('ask') && notesFrom(next, cleared, {}, '').some(n => n.kind === 'ask' && !pauses[n.id] && isNow(n.at + wait))
  return isDue || hasWaited ? 'ask' : undefined
}

// Sessions with a shell still running, from the parents of those shells. The engine calls such a session idle once its turn
// ends, but the job wakes it again: it is in background, not finished.
export function jobsFrom(parents: string, procs: Record<string, Proc>): string[] {
  return [...new Set(parents.split(/\s+/).flatMap(pid => procs[pid]?.host || []))]
}

// Every tool of Claude in Chrome starts with this.
export const CHROME = 'mcp__claude-in-chrome__'
// The number of the tab a call works in, or its answer names: Chrome gives macOS the same one. Empty if there is none.
export const tabFrom = (value: unknown) => /tabId\W{0,6}(\d+)/.exec(JSON.stringify(value) ?? '')?.[1] ?? ''
export const PLAN_TOOL = 'mcp__ccd_turn__update_plan'

// Follows the app's task list the way update_plan describes it: a new list, "advance", or 1-based "done" and "start".
export function planAfter(plan: Plan, call: Record<string, unknown>): Plan {
  if (Array.isArray(call.items)) return call.items.map(i => ({ content: str(i?.content), status: str(i?.status) }))
  const next = plan.map(i => ({ ...i }))
  if (call.advance === true) {
    for (const i of next) if (i.status === 'in_progress') i.status = 'completed'
    const pending = next.find(i => i.status === 'pending')
    if (pending) pending.status = 'in_progress'
  }
  if (Array.isArray(call.done)) for (const n of call.done) if (next[n - 1]) next[n - 1]!.status = 'completed'
  const start = next[num(call.start) - 1]
  if (start) start.status = 'in_progress'
  return next
}

// Which step of its list a session is at, if there is more than one.
export function progressOf(plan: Plan): string {
  const at = plan.findIndex(i => i.status === 'in_progress')
  return at < 0 || plan.length < 2 ? '' : `${at + 1} of ${plan.length}`
}

const PER_TOOL: Record<string, [Body, string]> = {
  Bash: ['code', 'Running a command'],
  Read: ['read', 'Reading'],
  Glob: ['read', 'Searching files'],
  Grep: ['read', 'Searching'],
  Edit: ['write', 'Editing'],
  Write: ['write', 'Writing'],
  NotebookEdit: ['write', 'Editing a notebook'],
  WebFetch: ['search', 'Reading a page'],
  WebSearch: ['search', 'Searching the web'],
  Agent: ['default', 'Running subagent'],
  Skill: ['default', 'Loading skill'],
  ToolSearch: ['default', 'Finding tools'],
  [PLAN_TOOL]: ['write', 'Updating the plan'],
}
const VERBS = new Set(
  ('add adjust apply ask build change check clean clear close collect commit compare compute confirm copy count create decode delete deploy ' +
    'detect download draw edit enable enlarge export extract fetch find fix follow generate get give group import inspect install keep launch ' +
    'let list listen load locate look make measure merge move open parse patch play post prepare press print probe pull push put read rebuild ' +
    'record redraw reload remove rename render replace report rerun reset restart restore review run save scan score search see send set show ' +
    'sort split start stop switch take test trace trim try turn undo update upload use validate verify wait watch widen write').split(' '),
)
const DOUBLED = new Set('commit get let put rerun reset run scan set split stop trim'.split(' '))

// "Write the story and check the spelling" reads as "Writing the story and checking the spelling", as the app puts it.
export function ongoing(text: string): string {
  return text.replace(/(^|, (?:and |then )?| and (?:then )?| then )([A-Za-z]+)\b/g, (all, before: string, word: string) => {
    if (!VERBS.has(word.toLowerCase())) return all
    const stem = DOUBLED.has(word.toLowerCase()) ? word + word.slice(-1) : word.replace(/([^e])e$/, '$1')
    return `${before}${stem}ing`
  })
}

// What a tool call is doing, in the app's words, and which of its motions goes with it.
export function activityFrom(tool: string, call: Record<string, unknown>): Activity {
  const [body, label] = PER_TOOL[tool] ?? ['default' as const, tool.startsWith(CHROME) ? 'Using Chrome' : (tool.split('__').pop() ?? '').replaceAll('_', ' ')]
  const file = str(call.file_path).split('/').pop()
  return { body, step: ongoing(line(call.description)) || (file ? `${label} ${file}` : label) }
}

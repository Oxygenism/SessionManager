import type { EngineInterface, RenderSurface } from 'claude-code'

import type { Menu, Note } from '../types'
import { type Scan, homeFrom } from './notes'
import { change, values } from './state'
import { appDir, draw, put, request, retitle } from './store'

const NONE = { id: '', text: '' }
export const NO_MENU: Menu = { id: '', sub: '' }
// Where a session's folder can be opened, as far as installed.
const APPS: [string, string][] = [
  ['VS Code', '/Applications/Visual Studio Code.app'],
  ['Cursor', '/Applications/Cursor.app'],
  ['PhpStorm', '/Applications/PhpStorm.app'],
  ['Finder', '/System/Library/CoreServices/Finder.app'],
  ['Terminal', '/System/Applications/Utilities/Terminal.app'],
  ['iTerm2', '/Applications/iTerm.app'],
]

// Asks the desktop app itself, through the tools it gives a session. The person's click is the permission.
async function ask($: EngineInterface, server: string, tool: string, args: Record<string, unknown>): Promise<{ text: string; isRefused: boolean }> {
  return $.mcp.call(server, tool, args).then(
    r => {
      const text = r.content.map(c => ('text' in c ? String(c.text) : '')).join(' ').trim()
      return { text, isRefused: r.isError === true || text.startsWith('Refused') }
    },
    error => ({ text: String(error instanceof Error ? error.message : error), isRefused: true }),
  )
}

function parsed(text: string): any {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

// Opens the menu of a session, or closes it when it is open.
export async function openMenu($: EngineInterface, id: string): Promise<void> {
  const isOpen = (await values($)).menu.id === id
  await change($, { menu: isOpen ? NO_MENU : { id, sub: '' }, choosing: '', notice: NONE })
}

// Opens or closes a part of the menu.
async function openSub($: EngineInterface, menu: Menu, sub: Menu['sub']): Promise<void> {
  if (menu.sub === sub) return change($, { menu: { ...menu, sub: '' } })
  const found = sub === 'open' && !menu.apps ? await Promise.all(APPS.map(([, path]) => $.fs.exists(path))) : []
  const near = sub === 'send' ? await nearOf($, menu.id) : menu.near
  const folders = sub === 'folder' ? await foldersOf($, menu.id) : menu.folders
  await change($, { menu: { ...menu, sub, near, folders, apps: menu.apps ?? APPS.filter((_, i) => found[i]) } })
}

// The other sessions in the same project folder: findings of one project must not end up in another. By the whole path,
// because two folders can have the same name. A worktree belongs to its project. '' for a session without a folder.
async function nearOf($: EngineInterface, id: string): Promise<string[]> {
  const ids = (await values($)).notes.map(n => n.id).filter(o => o !== id)
  const [home, ...homes] = await Promise.all([id, ...ids].map(id => homeOf($, id)))
  return ids.filter((_, i) => home !== undefined && homes[i] === home)
}

// The project folder of a session. Undefined if the app has no record of it.
async function homeOf($: EngineInterface, id: string): Promise<string | undefined> {
  const record = await recordOf($, id)
  return record && homeFrom(record)
}

// The folders that the sessions of the last week work in, but not the one this session is in.
async function foldersOf($: EngineInterface, id: string): Promise<string[]> {
  const known = Object.keys(((await $.store.get('records')) as Scan | undefined)?.apps ?? {})
  const [home, ...homes] = await Promise.all([id, ...known].map(id => homeOf($, id)))
  const folders = [...new Set(homes)].filter((f): f is string => Boolean(f) && f !== home)
  return folders.sort((a, b) => a.split('/').at(-1)!.localeCompare(b.split('/').at(-1)!))
}

// Whether the app was asked to move this session once its reply ends.
export const moving = { isAsked: false }

// Asks the app to move this session. It has no way to move another one, and waits for the end of a reply.
export async function move($: EngineInterface, me: string, path: string): Promise<void> {
  if (!(await run($, me, 'ccd_directory', 'change_directory', { path }))) return
  moving.isAsked = true
  await say($, me, `Moves to ${path.split('/').at(-1)} when a reply here ends`)
}

// Moves a session to a folder. Another one gets that asked by its own mod.
async function moveTo($: EngineInterface, n: Note, path: string): Promise<void> {
  if (n.isCurrent) return move($, n.id, path)
  await change($, { menu: NO_MENU })
  const isAsked = await request($, n.id, '', path)
  await say($, n.id, isAsked ? `Asked to move to ${path.split('/').at(-1)}` : 'This session is not running. Send it a message first.')
}

// The folder the person picks in the window of macOS, if any.
async function pickFolder($: EngineInterface): Promise<string> {
  const script = 'POSIX path of (choose folder with prompt "Move this session to")'
  const done = await $.process.run(['/usr/bin/osascript', '-e', 'activate', '-e', script], { timeoutMs: 300_000 }).catch(() => undefined)
  return done?.exitCode === 0 ? done.stdout.trim().replace(/\/$/, '') : ''
}

// What the app keeps about a session.
async function recordOf($: EngineInterface, id: string): Promise<any> {
  return parsed(await $.fs.read(`${await appDir($)}/${id}.json`).catch(() => ''))
}

// Says something in the row of a session for a moment. The button that led to it does not wait for that.
async function say($: EngineInterface, id: string, text: string): Promise<void> {
  await change($, { notice: { id, text } })
  void $.clock
    .sleep(4000)
    .then(async () => {
      if ((await values($)).notice.text === text) await change($, { notice: NONE })
    })
    .catch(() => {})
}

// Has the app do something with a session, and tells whether it did. What it refuses is said in the row.
async function run($: EngineInterface, id: string, server: string, tool: string, args: Record<string, unknown>): Promise<boolean> {
  await change($, { menu: NO_MENU, notice: NONE })
  const { text, isRefused } = await ask($, server, tool, args)
  if (isRefused) await change($, { notice: { id, text: text.slice(0, 300) || 'The app did not do this, and gave no reason.' } })
  return !isRefused
}

// Opens the folder a session works in.
async function openFolder($: EngineInterface, id: string, app: string): Promise<void> {
  await change($, { menu: NO_MENU, notice: NONE })
  const cwd = (await recordOf($, id))?.cwd
  const isThere = typeof cwd === 'string' && cwd.startsWith('/') && (await $.fs.exists(cwd))
  const done = isThere && (await $.process.run(['/usr/bin/open', '-a', app, cwd]))
  if (!done || done.exitCode !== 0) await change($, { notice: { id, text: isThere ? 'macOS could not open this app' : 'The folder of this session is gone' } })
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
// Copies a conversation under a new id, and gives that copy a name of its own.
const COPY = 'sed "s/\\"sessionId\\":\\"$1\\"/\\"sessionId\\":\\"$2\\"/g" "$3" > "$4" && printf "%s\\n" "$5" >> "$4"'

// Starts a second session from the same conversation. The app has no tool for that, but does open a conversation it does
// not know yet, by its id. So it gets a copy. The first one stays as it is.
async function fork($: EngineInterface, n: Note): Promise<void> {
  await change($, { menu: NO_MENU, notice: NONE })
  const old = String((await recordOf($, n.id))?.cliSessionId ?? '')
  const claudeDir = (await $.env.get('CLAUDE_CONFIG_DIR')) ?? `${await $.env.get('HOME')}/.claude`
  const found = UUID.test(old) ? await $.process.run(['/usr/bin/find', `${claudeDir}/projects`, '-maxdepth', '2', '-name', `${old}.jsonl`]).catch(() => undefined) : undefined
  const path = found?.stdout.split('\n')[0]
  if (!path) return change($, { notice: { id: n.id, text: 'The conversation of this session was not found' } })
  const id = (await $.process.run(['/usr/bin/uuidgen'])).stdout.trim().toLowerCase()
  const name = JSON.stringify({ type: 'custom-title', customTitle: `${n.title} (fork)`, sessionId: id })
  const done = await $.process.run(['/bin/sh', '-c', COPY, 'sh', old, id, path, path.replace(`${old}.jsonl`, `${id}.jsonl`), name])
  if (done.exitCode !== 0) return change($, { notice: { id: n.id, text: 'The conversation could not be copied' } })
  await $.process.run(['/usr/bin/open', `claude://resume?session=${id}`])
}

// The id of the conversation, as the sidebar copies it.
async function copyId($: EngineInterface, id: string, surface: RenderSurface): Promise<void> {
  await change($, { menu: NO_MENU })
  const text = (await recordOf($, id))?.cliSessionId
  const { isCopied } = typeof text === 'string' ? await $.ui.copy({ text, surface }) : { isCopied: false }
  await say($, id, isCopied ? 'Session ID copied' : 'The session ID could not be copied')
}

// Puts a session under another one in the bar, or on its own. The app's own sidebar has no tool for this.
async function nest($: EngineInterface, id: string, parent: string): Promise<void> {
  await change($, { menu: NO_MENU })
  await put($, 'nested', { [id]: parent })
  await draw($)
}

// What a session is asked, to tell another one what it found.
const askFor = (to: Note) =>
  `Send your findings to the session "${to.title.replace(/["\s]+/g, ' ')}" (${to.id}) with SendMessage, so that it can go on without reading this conversation: what you did and in which folder and branch, each finding with where it is and how you know, what you did not check, and what is still open. Say that it is a report, not a task, and what I have not decided yet. Use what you already know, and start no new work for this. Then tell me in a line what you sent.`

// Asks a session that, once the person has read it and said yes.
async function sendFindings($: EngineInterface, n: Note, { title, text }: { title: string; text: string }): Promise<void> {
  await change($, { menu: NO_MENU })
  const isAsked =
    (await request($, n.id, text)) ||
    // Not loaded: the app wakes it for a message.
    (await run($, n.id, 'ccd_session_mgmt', 'send_message', { session_id: n.id, message: `The user chose "Send findings to" for this session in the session manager. The request is: ${text}` }))
  if (isAsked) await say($, n.id, `Asked to send its findings to ${title}`)
}

// The app deletes nothing for a mod: only when Claude asks, and the person then says yes on the app's own card.
async function askDelete($: EngineInterface, n: Note): Promise<void> {
  await change($, { menu: NO_MENU })
  if ((await $.prompt.read()).text.trim()) return say($, n.id, 'Your message box is not empty. Send or clear that first.')
  const { isFilled } = await $.prompt.fill({ text: `Delete the session "${n.title}" (${n.id}) with delete_session. The app will ask me to confirm.` })
  if (!isFilled) await say($, n.id, 'The request could not be put in the message box')
}

// Does what was picked in the menu of a session.
export async function act($: EngineInterface, what: string, surface: RenderSurface): Promise<void> {
  const { menu, notes } = await values($)
  const n = notes.find(n => n.id === menu.id)
  if (!n || what === 'close') return change($, { menu: NO_MENU })
  if (what === 'left') return change($, { menu: { ...menu, isLeft: true } })
  const [verb, rest] = [what.split(':')[0], what.slice(what.indexOf(':') + 1)]
  if (verb === 'open' || verb === 'folder' || verb === 'nest' || verb === 'send' || verb === 'rename' || verb === 'delete') return openSub($, menu, verb)
  if (verb === 'in' && menu.folders?.includes(rest)) return moveTo($, n, rest)
  if (verb === 'pick') {
    await change($, { menu: NO_MENU })
    const path = await pickFolder($)
    return path ? moveTo($, n, path) : undefined
  }
  if (verb === 'split') return void (await run($, n.id, 'ccd_window', 'open_session_in', { session_id: n.id, target: 'split' }))
  if (verb === 'archive') return void (await run($, n.id, 'ccd_session_mgmt', 'archive_session', { session_id: n.id, reason: 'Archived from the notification bar' }))
  if (verb === 'copy') return copyId($, n.id, surface)
  if (verb === 'fork') return fork($, n)
  if (verb === 'write') return askDelete($, n)
  if (verb === 'under') return nest($, n.id, notes.some(o => o.id === rest) ? rest : '')
  if (n.pause && (verb === 'to' || verb === 'yes')) {
    await change($, { menu: NO_MENU })
    return say($, n.id, 'This session is paused. Resume it first.')
  }
  if (verb === 'yes' && menu.sub === 'sure' && menu.ask) return sendFindings($, n, menu.ask)
  const to = notes.find(o => verb === 'to' && o.id === rest && menu.near?.includes(o.id))
  if (to) return change($, { menu: { ...menu, sub: 'sure', ask: { title: to.title, text: askFor(to) } } })
  const app = menu.apps?.find(([label]) => verb === 'app' && label === rest)
  if (app) return openFolder($, n.id, app[1])
}

export async function rename($: EngineInterface, n: Note, text: string): Promise<void> {
  const title = text.trim()
  if (!title || title === n.title) return change($, { menu: NO_MENU })
  const name = async (title: string) => change($, { notes: (await values($)).notes.map(o => (o.id === n.id ? { ...o, title } : o)) })
  await name(title)
  // Refused, it gets its old one back.
  if (await run($, n.id, 'ccd_session_mgmt', 'set_session_title', { session_id: n.id, title })) await retitle($, n.id, title)
  else await name(n.title)
}

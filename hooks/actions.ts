import type { EngineInterface } from 'claude-code'

import type { Feature, Later, Note, Options, Pause, Undo, View } from '../types'
import { hexFrom } from './colors'
import { dueFrom, readKey, shortcutOf } from './options'
import type { Exit } from './robots'
import { NO_MENU } from './menu'
import { change, values } from './state'
import { TICK, draw, leave, learnPlaces, letGo, optionsOf, put, stay, unarchive } from './store'

// What the buttons of the bar do. Each changes this session's own bar at once, and then the board for the others.

// Selects the tab with this number, if it is still there.
const SHOW_TAB = `on run argv
  tell application "Google Chrome"
    repeat with w in windows
      set ids to id of tabs of w
      repeat with i from 1 to count of ids
        if (item i of ids as text) is item 1 of argv then
          set active tab index of w to i
          set minimized of w to false
          set index of w to 1
          return
        end if
      end repeat
    end repeat
  end tell
end run`

export async function open($: EngineInterface, id: string): Promise<void> {
  await $.store.set('opened', { id, at: await $.clock.now() })
  await $.process.run(['/usr/bin/open', `claude://claude.ai/epitaxy/${id}`])
  // Pressing the row of the session on screen opens nothing, so that would leave its mark.
  await put($, 'looked', { [id]: await $.clock.now() })
  await draw($)
}

// Opens a new chat in this folder, or without one for ''. Nothing is sent: that is up to the person.
// Without a folder this is the link of the app's own "New Claude Code Session". Making a folder for it had the app ask to trust it.
export async function startIn($: EngineInterface, folder: string): Promise<void> {
  await $.process.run(['/usr/bin/open', `claude://code/new${folder && `?folder=${encodeURIComponent(folder)}`}`])
}

// Puts the folders in this order, and leaves out the ignored ones.
export async function orderFolders($: EngineInterface, order: unknown[], ignored: unknown[]): Promise<void> {
  const [wanted, unwanted] = [order, ignored].map(all => all.filter(f => typeof f === 'string'))
  // One that is not listed now keeps what it had, for when it is back.
  const others = (old: string[]) => old.filter(f => !wanted!.includes(f) && !unwanted!.includes(f))
  const options = await optionsOf($)
  await setOption($, { folderOrder: [...wanted!, ...others(options.folderOrder)], ignored: [...unwanted!, ...others(options.ignored)] })
}

// Has the headers, the colors and the buttons be folders or environments.
export async function sortBy($: EngineInterface, wanted: string): Promise<void> {
  const isKnown = wanted === 'folder' || (await learnPlaces($, 0))
  await setOption($, { sortBy: wanted === 'environment' ? 'environment' : 'folder' })
  if (!isKnown) await change($, { notice: { id: 'sortBy', text: 'The app did not list your environments. Folders are shown until it does.' } })
}

// Gives a folder the color that was picked or typed, or for '' the one it had by itself. Says so if it is no color.
export async function colorFolder($: EngineInterface, folder: string, text: string): Promise<void> {
  const color = hexFrom(text)
  if (text && !color) return change($, { notice: { id: `color:${folder}`, text: 'Not a color. Try #3b82f6.' } })
  const { [folder]: _, ...others } = (await optionsOf($)).folderColors
  await change($, { choosing: '' })
  await setOption($, { folderColors: color ? { ...others, [folder]: color } : others })
}

export async function showTab($: EngineInterface, tab: string | undefined): Promise<void> {
  // Only a number: anything else could be read as an option of osascript.
  if (tab && /^\d+$/.test(tab)) await $.process.run(['/usr/bin/osascript', '-e', SHOW_TAB, tab])
  // macOS often ignores a script that asks to come to the front, and this needs no permission.
  await $.process.run(['/usr/bin/open', '-a', 'Google Chrome'])
}

export async function show($: EngineInterface, wanted: View): Promise<void> {
  stopRecording()
  await change($, { view: wanted, menu: NO_MENU, choosing: '', notice: { id: '', text: '' } })
  // For all sessions, so that the bar looks the same in the one the person goes to.
  await $.store.set('view', wanted)
  await draw($)
}

export async function toggle($: EngineInterface): Promise<void> {
  const wanted = !(await values($)).isOpen
  await change($, { isOpen: wanted })
  await $.store.set('isOpen', wanted)
  await draw($)
}

export async function flip($: EngineInterface, feature: Feature): Promise<void> {
  const { off: hidden } = await values($)
  const wanted = hidden.includes(feature) ? hidden.filter(f => f !== feature) : [...hidden, feature]
  await change($, { off: wanted })
  await $.store.set('off', wanted)
  await draw($)
}

export async function fold($: EngineInterface, id: string, list: Note[]): Promise<void> {
  const { folded: shut } = await values($)
  // Only of sessions still listed, so that this does not grow for ever.
  const wanted = shut.includes(id) ? shut.filter(s => s !== id) : [...shut.filter(s => list.some(n => n.id === s)), id]
  await change($, { folded: wanted })
  await $.store.set('folded', wanted)
  await draw($)
}

export async function setOption($: EngineInterface, to: Partial<Options>): Promise<void> {
  // From the store: another session may have changed one since.
  const options = { ...(await optionsOf($)), ...to }
  await change($, { options, notice: { id: '', text: '' } })
  await $.store.set('options', options)
  await draw($)
}

let recorder: ReturnType<EngineInterface['process']['spawn']> | undefined

function stopRecording(): void {
  void recorder?.return(undefined as never).catch(() => {})
  recorder = undefined
}

// Makes the next keys that are pressed the shortcut. Once more, or nothing for ten seconds, leaves it as it was.
export async function record($: EngineInterface): Promise<void> {
  if (recorder) {
    stopRecording()
    return change($, { choosing: '' })
  }
  const mine = $.process.spawn({ argv: readKey })
  recorder = mine
  await change($, { choosing: 'shortcut' })
  void (async () => {
    let text = ''
    for await (const chunk of mine) if (chunk.stream === 'stdout') text += chunk.text
    if (recorder !== mine) return
    recorder = undefined
    const shortcut = shortcutOf(Number(text))
    if (shortcut) await setOption($, { shortcut })
    await change($, { choosing: '' })
  })().catch(() => {})
}

const UNDO_TIME = 8 * TICK

// Offers to bring back what was just removed, for a moment.
async function offer($: EngineInterface, undo: Undo): Promise<void> {
  await change($, { undo })
  void $.clock
    .sleep(UNDO_TIME)
    .then(async () => {
      const now = (await values($)).undo
      if (now.id === undo.id && now.dismissed === undo.dismissed) await change($, { undo: { id: '', title: '' } })
    })
    .catch(() => {})
}

export async function bringBack($: EngineInterface): Promise<void> {
  const { undo } = await values($)
  await change($, { undo: { id: '', title: '' } })
  if (!undo.id) return
  const all = [undo, ...(undo.also ?? [])]
  await put($, 'dismissed', Object.fromEntries(all.map(u => [u.id, u.dismissed])))
  await put($, 'later', Object.fromEntries(all.map(u => [u.id, u.later])))
  await draw($)
}

// What there is to bring back of a session, from before it was removed.
async function kept($: EngineInterface, id: string, title: string): Promise<Undo> {
  const dismissed = ((await $.store.get('dismissed')) as Record<string, number> | undefined)?.[id]
  const later = ((await $.store.get('later')) as Later | undefined)?.[id]
  return { id, title, dismissed, later }
}

// Takes these off the bar: for good, or for later, where they come back at `due` if that is given.
export async function dismiss($: EngineInterface, some: Note[], how: Exit = 'close', due?: number): Promise<void> {
  const ids = some.map(n => n.id)
  const [first, ...also] = await Promise.all(some.map(n => kept($, n.id, n.title)))
  if (!first) return
  await change($, { choosing: '', picked: [], notice: { id: '', text: '' } })
  await leave($, ids, how)
  const isLater = how === 'later'
  const now = await $.clock.now()
  const entryOf = (n: Note) => ({ title: n.title, project: n.project, text: [n.pause && 'paused', n.detail].filter(Boolean).join(' | '), at: now, kind: n.kind === 'ask' ? ('ask' as const) : ('done' as const), due })
  await put($, 'later', Object.fromEntries(some.map(n => [n.id, isLater ? entryOf(n) : undefined])))
  await change($, { notes: (await values($)).notes.filter(l => !ids.includes(l.id)) })
  await stay($, ids)
  if (!isLater) {
    await put($, 'dismissed', Object.fromEntries(some.map(n => [n.id, n.at])))
    await offer($, { ...first, also })
  }
  await draw($)
}

// Ticks or unticks these, to remove several at once.
export async function tick($: EngineInterface, ids: string[]): Promise<void> {
  await change($, { picked: ids })
}

// Opens or closes the choice of a time for this one.
export async function choose($: EngineInterface, id: string): Promise<void> {
  await change($, { menu: NO_MENU, choosing: (await values($)).choosing === id ? '' : id, notice: { id: '', text: '' } })
}

// Reads a time that was typed. Says so if it is none.
export async function typed($: EngineInterface, id: string, text: string, then: (due: number) => Promise<void>): Promise<void> {
  const due = dueFrom(text, await $.clock.now())
  if (due === undefined) await change($, { notice: { id, text: 'Not a time to come. Try 16:30, fri 10:00, 3 jan 9:00 or 2h.' } })
  else await then(due)
}

// Gives one that is on the list for later another time to come back, or none.
export async function remind($: EngineInterface, id: string, due?: number): Promise<void> {
  const { [id]: entry, ...rest } = (await values($)).later
  await change($, { choosing: '', notice: { id: '', text: '' }, ...(entry && { later: { ...rest, [id]: { ...entry, due } } }) })
  if (entry) await put($, 'later', { [id]: { ...entry, due } })
  await draw($)
}

// Opens the next session that needs the person, or whose reminder is due. From one of those to the one after it.
export async function jump($: EngineInterface): Promise<void> {
  const { notes, off } = await values($)
  // Pressed to choose it once more.
  if (recorder) return
  const list = notes.filter(n => (n.kind === 'ask' && !off.includes('ask')) || n.isReminder)
  const next = list[(list.findIndex(n => n.isCurrent) + 1) % list.length]
  if (!next || next.isCurrent) return
  // Each session on screen hears the shortcut. The first one acts.
  const now = await $.clock.now()
  const { value, version } = await $.store.get('jumped', { isVersioned: true })
  if (now - Number(value ?? 0) < TICK / 2 || !(await $.store.set('jumped', now, { ifVersion: version })).isSet) return
  await (next.isReminder ? pick($, next.id) : open($, next.id))
}

export async function ask($: EngineInterface, wanted: Pause, some: Note[]): Promise<void> {
  const ids = new Set(some.map(n => n.id))
  await change($, { notes: (await values($)).notes.map(n => (ids.has(n.id) ? { ...n, pause: wanted } : n)) })
  await put($, 'paused', Object.fromEntries(some.map(n => [n.id, wanted])))
  await letGo($, [...ids])
  await draw($)
  // A session that is not loaded, as after a restart of the app, resumes once it is open.
  if (wanted === 'resume') for (const n of some) if (!n.canPause) await open($, n.id)
}

export async function forget($: EngineInterface, id: string): Promise<void> {
  const { [id]: gone, ...rest } = (await values($)).later
  const undo = await kept($, id, gone?.title ?? '')
  await change($, { later: rest, choosing: '' })
  // Off the list, and not back in the bar.
  if (gone) await put($, 'dismissed', { [id]: gone.at })
  await put($, 'later', { [id]: undefined })
  if (gone) await offer($, undo)
  await draw($)
}

// Opens one from the list for later. It stays on there until it is taken off, or its next turn.
export async function pick($: EngineInterface, id: string): Promise<void> {
  const refusal = await unarchive($, id)
  await change($, { notice: { id: refusal ? id : '', text: refusal } })
  if (!refusal) await open($, id)
}

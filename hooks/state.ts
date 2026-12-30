import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Feature, Later, Menu, Note, Notice, Options, Places, Undo, View } from '../types'
import { OPTIONS } from './options'

// What this session's own bar is drawn from. The engine wants every value read and written in the file that declares it.
const notes = atom({ plugin: 'session-notifications', key: 'notes' } as const, [], { shape: 'notes-7' })
const isOpen = atom({ plugin: 'session-notifications', key: 'isOpen' } as const, false)
const view = atom({ plugin: 'session-notifications', key: 'view' } as const, '')
const later = atom({ plugin: 'session-notifications', key: 'later' } as const, {})
const notice = atom({ plugin: 'session-notifications', key: 'notice' } as const, { id: '', text: '' })
const folded = atom({ plugin: 'session-notifications', key: 'folded' } as const, [])
const limit = atom({ plugin: 'session-notifications', key: 'limit' } as const, '')
const options = atom({ plugin: 'session-notifications', key: 'options' } as const, OPTIONS)
// The project folders of the last week's sessions.
const folders = atom({ plugin: 'session-notifications', key: 'folders' } as const, [])
const places = atom({ plugin: 'session-notifications', key: 'places' } as const, {})
// The session whose time to come back is being chosen.
const choosing = atom({ plugin: 'session-notifications', key: 'choosing' } as const, '')
// The sessions ticked in this bar, to remove at once.
const picked = atom({ plugin: 'session-notifications', key: 'picked' } as const, [])
const undo = atom({ plugin: 'session-notifications', key: 'undo' } as const, { id: '', title: '' })
const menu = atom({ plugin: 'session-notifications', key: 'menu' } as const, { id: '', sub: '' })
const off = atom({ plugin: 'session-notifications', key: 'off' } as const, [])

export type Values = { notes: Note[]; isOpen: boolean; view: View; later: Later; notice: Notice; folded: string[]; limit: string; off: Feature[]; options: Options; folders: string[]; places: Places; choosing: string; picked: string[]; undo: Undo; menu: Menu }

export async function values($: EngineInterface): Promise<Values> {
  return {
    notes: await read($, notes),
    isOpen: await read($, isOpen),
    view: await read($, view),
    later: await read($, later),
    notice: await read($, notice),
    folded: await read($, folded),
    limit: await read($, limit),
    off: await read($, off),
    options: await read($, options),
    folders: await read($, folders),
    places: await read($, places),
    choosing: await read($, choosing),
    picked: await read($, picked),
    undo: await read($, undo),
    menu: await read($, menu),
  }
}

// Touches only what differs: every write draws the bar again.
// The scrolls of the list that have no answer yet: what ends the wait of each. The app has one at a time answered.
export const holds = new Set<() => void>()

export async function change($: EngineInterface, to: Partial<Values>): Promise<void> {
  const old = await values($)
  const isNew = (key: keyof Values) => to[key] !== undefined && JSON.stringify(to[key]) !== JSON.stringify(old[key])
  if (isNew('notes')) await update($, notes, () => to.notes!)
  if (isNew('isOpen')) await update($, isOpen, () => to.isOpen!)
  if (isNew('view')) {
    await update($, view, () => to.view!)
    for (const answer of holds) answer()
  }
  if (isNew('later')) await update($, later, () => to.later!)
  if (isNew('notice')) await update($, notice, () => to.notice!)
  if (isNew('folded')) await update($, folded, () => to.folded!)
  if (isNew('limit')) await update($, limit, () => to.limit!)
  if (isNew('off')) await update($, off, () => to.off!)
  if (isNew('options')) await update($, options, () => to.options!)
  if (isNew('folders')) await update($, folders, () => to.folders!)
  if (isNew('places')) await update($, places, () => to.places!)
  if (isNew('choosing')) await update($, choosing, () => to.choosing!)
  if (isNew('picked')) await update($, picked, () => to.picked!)
  if (isNew('menu')) await update($, menu, () => to.menu!)
  if (isNew('undo')) await update($, undo, () => to.undo!)
}

import type { Options, Places } from '../types'
import { byName, nameOfFolder } from './notes'

// Readable as a line and as a tint, on light and dark.
export const PALETTE: [string, string][] = [
  ['Red', '#e5484d'], ['Orange', '#f76b15'], ['Amber', '#e2a336'], ['Lime', '#8fb339'], ['Green', '#30a46c'], ['Teal', '#12a594'],
  ['Cyan', '#0797b9'], ['Blue', '#3b82f6'], ['Indigo', '#5b5bd6'], ['Purple', '#8e4ec6'], ['Pink', '#d6409f'], ['Brown', '#ad7f58'],
]

// A color as it was typed, as #rrggbb. Undefined if it is none.
export function hexFrom(text: string): string | undefined {
  const hex = text.trim().toLowerCase().replace(/^#/, '')
  if (/^[0-9a-f]{3}$/.test(hex)) return `#${[...hex].map(c => c + c).join('')}`
  return /^[0-9a-f]{6}$/.test(hex) ? `#${hex}` : undefined
}

// The color of each folder: the one that was chosen, or else one from the list. That one follows from its path, so that it stays the
// same when other folders come and go, unless two want the same. No folder has none of its own.
export function colorsOf(folders: string[], chosen: Record<string, string>): Record<string, string> {
  const taken = new Set<number>()
  const colors: Record<string, string> = {}
  for (const folder of [...folders].sort(byName({}))) {
    if (folder === '') continue
    let at = [...folder].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) >>> 0, 7) % PALETTE.length
    while (taken.size < PALETTE.length && taken.has(at)) at = (at + 1) % PALETTE.length
    taken.add(at)
    colors[folder] = PALETTE[at]![1]
  }
  // Not of one that is not asked for: it may be ignored.
  for (const folder of folders) if (chosen[folder]) colors[folder] = chosen[folder]!
  return colors
}

// What to color, if anything: by the name of a project for its header and its sessions, by folder for the buttons.
export type Paint = { header: (project: string) => string | undefined; rows: (project: string) => string | undefined; line: (project: string) => string | undefined; pills: (folder: string) => string | undefined }

export function paintOf(options: Options, folders: string[], places: Places): Paint {
  const colors = options.colorBy ? colorsOf(folders.filter(f => !options.ignored.includes(f)), options.folderColors) : {}
  // Two folders with one name are one project in the bar.
  const named = (project: string) => colors[folders.find(f => nameOfFolder(f, places) === project) ?? '?']
  const none = () => undefined
  return { header: options.colorHeader ? named : none, rows: options.colorRows ? named : none, line: named, pills: options.colorPills ? folder => colors[folder] : none }
}

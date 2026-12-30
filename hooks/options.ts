import type { Options } from '../types'

const title = (name: string) => name.charAt(0).toUpperCase() + name.slice(1)

export const OPTIONS: Options = { pauseAt: 0, remindAfter: 10, shortcut: 'ctrl+option+n', byProject: false, shown: 0, select: false, newChat: false, folderOrder: [], ignored: [], keepOrder: false, alert: 'circle', sortBy: 'folder', colorBy: false, colorHeader: true, colorRows: true, colorPills: true, folderColors: {} }

const MODIFIERS: Record<string, number> = { cmd: 256, command: 256, shift: 512, option: 2048, alt: 2048, opt: 2048, ctrl: 4096, control: 4096 }
// macOS numbers the keys by their place on the keyboard.
// shortcut: these are the places of a US layout, map them through the current layout once somebody uses AZERTY or the like.
const KEYS: Record<string, number> = {
  a: 0, s: 1, d: 2, f: 3, h: 4, g: 5, z: 6, x: 7, c: 8, v: 9, b: 11, q: 12, w: 13, e: 14, r: 15, y: 16, t: 17, o: 31, u: 32, i: 34, p: 35, l: 37, j: 38, k: 40, n: 45, m: 46,
  1: 18, 2: 19, 3: 20, 4: 21, 5: 23, 6: 22, 7: 26, 8: 28, 9: 25, 0: 29, space: 49, '.': 47, ',': 43, '/': 44, ';': 41, "'": 39, '[': 33, ']': 30, '\\': 42, '`': 50,
  f1: 122, f2: 120, f3: 99, f4: 118, f5: 96, f6: 97, f7: 98, f8: 100, f9: 101, f10: 109, f11: 103, f12: 111,
}

// The numbers macOS wants for a shortcut, or undefined if it is none. A letter needs more than Shift: it is for typing.
export function keyOf(shortcut: string): { code: number; modifiers: number } | undefined {
  const parts = shortcut.toLowerCase().split(/\s*\+\s*|\s+/).filter(Boolean)
  const name = parts.pop() ?? ''
  const code = KEYS[name]
  if (code === undefined || parts.some(p => !MODIFIERS[p])) return undefined
  const modifiers = [...new Set(parts.map(p => MODIFIERS[p]!))].reduce((sum, m) => sum + m, 0)
  return modifiers > 512 || modifiers === 256 || /^f\d/.test(name) ? { code, modifiers } : undefined
}

// Prints a line for each press of the shortcut, in whatever app that is. Mods get no keys from the desktop app, and this
// needs no permission: macOS tells it about this one shortcut and nothing else that is typed. It ends with its session.
const WAIT_FOR_KEY = `function run(argv) {
  ObjC.import('AppKit')
  ObjC.bindFunction('GetEventDispatcherTarget', ['void *', []])
  ObjC.bindFunction('RegisterEventHotKey', ['int', ['unsigned int', 'unsigned int', 'unsigned long long', 'void *', 'unsigned int', 'void *']])
  ObjC.bindFunction('ReceiveNextEvent', ['int', ['unsigned long', 'void *', 'double', 'bool', 'void *']])
  ObjC.bindFunction('getppid', ['int', []])
  $.NSApplication.sharedApplication.setActivationPolicy($.NSApplicationActivationPolicyProhibited)
  const key = $.NSMutableData.dataWithLength(8), event = $.NSMutableData.dataWithLength(8)
  if ($.RegisterEventHotKey(+argv[0], +argv[1], 1, $.GetEventDispatcherTarget(), 0, key.mutableBytes) !== 0) return
  // The kind of event to wait for: class 'keyb', number 5, a shortcut that was pressed.
  const kind = $.NSData.alloc.initWithBase64EncodedStringOptions('YnllawUAAAA=', 0)
  const parent = $.getppid()
  const line = $('pressed\\n').dataUsingEncoding($.NSUTF8StringEncoding)
  while ($.getppid() === parent)
    if ($.ReceiveNextEvent(1, kind.bytes, 10, true, event.mutableBytes) === 0) $.NSFileHandle.fileHandleWithStandardOutput.writeData(line)
}`
export const waitForKey = ({ code, modifiers }: { code: number; modifiers: number }) => ['/usr/bin/osascript', '-l', 'JavaScript', '-e', WAIT_FOR_KEY, String(code), String(modifiers)]

// The names of a shortcut's parts, in the order a Mac shows them.
const ORDER = [['ctrl', 4096], ['option', 2048], ['shift', 512], ['cmd', 256]] as const
const ESCAPE = 53
// Every shortcut there is, as its modifiers plus its key. Not Cmd with only a key: it would take Copy or Quit from every app.
const ALL = Array.from({ length: 16 }, (_, i) => ORDER.reduce((sum, [, m], bit) => sum + (i & (1 << bit) ? m : 0), 0)).flatMap(m =>
  Object.entries(KEYS).flatMap(([name, code]) => (/^f\d/.test(name) || (m > 512 && keyOf('ctrl+' + name)) ? [m + code] : [])),
)
export function shortcutOf(pressed: number): string {
  const name = Object.keys(KEYS).find(k => KEYS[k] === pressed % 256)
  return name && ALL.includes(pressed) ? [...ORDER.filter(([, m]) => pressed & m).map(([n]) => n), name].join('+') : ''
}
export const shownAs = (shortcut: string) => shortcut.split('+').map(title).join('+')

// Prints the shortcut that is pressed next, as a number, and ends. Holds all of them meanwhile, so that no app acts on it.
// Anything else that is typed goes where it always goes, and Escape ends it too.
const READ_KEY = `function run(argv) {
  ObjC.import('AppKit')
  ObjC.bindFunction('GetEventDispatcherTarget', ['void *', []])
  ObjC.bindFunction('RegisterEventHotKey', ['int', ['unsigned int', 'unsigned int', 'unsigned long long', 'void *', 'unsigned int', 'void *']])
  ObjC.bindFunction('ReceiveNextEvent', ['int', ['unsigned long', 'void *', 'double', 'bool', 'void *']])
  ObjC.bindFunction('GetEventParameter', ['int', ['unsigned long long', 'unsigned int', 'unsigned int', 'void *', 'unsigned long', 'void *', 'void *']])
  $.NSApplication.sharedApplication.setActivationPolicy($.NSApplicationActivationPolicyProhibited)
  const [key, event, id] = [0, 0, 0].map(() => $.NSMutableData.dataWithLength(8))
  for (const n of argv[0].split(' ').map(Number)) $.RegisterEventHotKey(n % 256, n - (n % 256), n * 2 ** 32 + 1, $.GetEventDispatcherTarget(), 0, key.mutableBytes)
  const kind = $.NSData.alloc.initWithBase64EncodedStringOptions('YnllawUAAAA=', 0)
  const number = data => parseInt(data.description.js.match(/0x(\\w{16})/)[1].match(/../g).reverse().join(''), 16)
  if ($.ReceiveNextEvent(1, kind.bytes, 10, true, event.mutableBytes) !== 0) return ''
  // '----' and 'hkid': which of them it was.
  $.GetEventParameter(number(event), 0x2d2d2d2d, 0x686b6964, $(), 8, $(), id.mutableBytes)
  return String(Math.floor(number(id) / 2 ** 32))
}`
export const readKey = ['/usr/bin/osascript', '-l', 'JavaScript', '-e', READ_KEY, [...ALL, ESCAPE].join(' ')]

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const MINUTE = 60_000
const UNITS: Record<string, number> = { m: MINUTE, h: 60 * MINUTE, d: 24 * 60 * MINUTE, w: 7 * 24 * 60 * MINUTE }
const MORNING = 9
const EVENING = 19

// This many days after `now`, at that time.
function dayAt(now: number, days: number, hours: number, minutes = 0): number {
  const date = new Date(now)
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, hours, minutes).getTime()
}

export function clockOf(at: number): string {
  const date = new Date(at)
  return `${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`
}

export function whenOf(at: number, now: number): string {
  if (at < dayAt(now, 1, 0) && at >= dayAt(now, 0, 0)) return `today ${clockOf(at)}`
  const date = new Date(at)
  return `${title(DAYS[date.getDay()]!)} ${date.getDate()} ${title(MONTHS[date.getMonth()]!)} ${clockOf(at)}`
}

// The times to choose from with one click.
export function choicesAt(now: number): [string, number][] {
  const toMonday = (8 - new Date(now).getDay()) % 7 || 7
  const all: [string, number][] = [
    [`Tonight ${EVENING}:00`, dayAt(now, 0, EVENING)],
    [`Tomorrow ${MORNING}:00`, dayAt(now, 1, MORNING)],
    [`Monday ${MORNING}:00`, dayAt(now, toMonday, MORNING)],
  ]
  return all.filter(([, at], i) => at > now + 30 * MINUTE && !(i === 2 && toMonday === 1))
}

// What somebody typed as a time: "16:30", "fri 10:00", "tomorrow", "3 jan 9:00", "2h". Undefined if it is none, is over, or
// is more than a year away.
export function dueFrom(text: string, now: number): number | undefined {
  const words = text.trim().toLowerCase().replace(/\s+/g, ' ')
  const span = /^(?:in )?(\d+(?:[.,]\d+)?) ?(?:(m)(?:in(?:ute)?s?)?|(h)(?:ours?|rs?)?|(d)(?:ays?)?|(w)(?:eeks?)?)$/.exec(words)
  const isSane = (at: number) => (at > now && at < now + 366 * UNITS.d! ? at : undefined)
  if (span) return isSane(now + Number(span[1]!.replace(',', '.')) * UNITS[(span[2] ?? span[3] ?? span[4] ?? span[5])!]!)

  const found = /^(?:(today|tonight|tomorrow)|(sun|mon|tue|wed|thu|fri|sat)[a-z]*|(\d{1,2}) (jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*)?(?: ?(?:at )?(\d{1,2})(?:[:.](\d{2}))?)?$/.exec(words)
  if (!found || !words) return undefined
  const [, near, weekday, date, month, h, m] = found
  const hours = h === undefined ? (near === 'tonight' ? EVENING : MORNING) : Number(h)
  const minutes = Number(m ?? 0)
  if (hours > 23 || minutes > 59) return undefined
  if (month) {
    const year = new Date(now).getFullYear()
    const [at, next] = [year, year + 1].map(y => new Date(y, MONTHS.indexOf(month), Number(date), hours, minutes))
    // The 31st of June would be the 1st of July.
    if (at!.getDate() !== Number(date) && next!.getDate() !== Number(date)) return undefined
    return isSane(at!.getTime() > now ? at!.getTime() : next!.getTime())
  }
  const days = weekday ? (DAYS.indexOf(weekday) - new Date(now).getDay() + 7) % 7 : near === 'tomorrow' ? 1 : 0
  const at = dayAt(now, days, hours, minutes)
  // A time or a weekday without more is the next one.
  return isSane(at > now || near ? at : dayAt(now, days + (weekday ? 7 : 1), hours, minutes))
}

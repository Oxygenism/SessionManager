import type { Elements, EngineInterface, Register } from 'claude-code'

import type { Feature, Item, Later, Menu, Note, Notice, Options, Pause, Undo } from '../types'
import { ask, bringBack, choose, dismiss, flip, fold, forget, open, pick, remind, setOption, record, show, showTab, toggle, typed } from './actions'
import { CHROME_LOGO, CLOCK, CLOCK_DOT, COG, CROSS, DOWN, LINK, OFF, ON, PAUSE, PLAY, RIGHT, STOP } from './icons'
import { BACKGROUND, MARKS, STILL } from './marks'
import { NO_MENU, act, openMenu, rename } from './menu'
import { treeFrom } from './notes'
import { choicesAt, whenOf, shownAs } from './options'
import { ROBOTS, dotsAgain, labelOf, leaving, robot } from './robots'
import { change, values } from './state'

type Ui = Pick<Elements['desktop'], 'Box' | 'Button' | 'Client' | 'Input' | 'Select' | 'Svg' | 'Text'>
// What every part of the bar is drawn from.
type Look = { ui: Ui; list: Note[]; hidden: Feature[]; shut: string[]; later: number; columns: number; now: number; choosing: string; told: Notice; undo: Undo; byProject: boolean; menu: Menu; max: number }
type Row = { n: Note; kids: Note[]; isKid: boolean }
type Drawn = ReturnType<typeof h> | false | Drawn[]

// The width of a small button.
const TOOL = 4.5

// How big a mark is: smaller when there is one line per session.
const sizeOf = (hidden: Feature[]) => (hidden.includes('line') ? { width: 26, height: 20 } : { width: 34, height: 26 })
// Its width in the units of a Box.
const cellsOf = (hidden: Feature[]) => sizeOf(hidden).width / 8
const COLOR = { ask: '#ff8a00', done: 'success', working: '#3b82f6', paused: 'inactive' }
const SETTINGS: [string, [Feature, string][]][] = [
  [
    'Show',
    [
      ['ask', 'Needs input'],
      ['done', 'Finished'],
      ['working', 'Working'],
    ],
  ],
  [
    'Details',
    [
      ['step', 'Current action'],
      ['progress', 'Task progress'],
      ['line', 'Project and summary'],
      ['usage', 'Usage'],
      ['tree', 'Group linked sessions'],
      ['chrome', 'Chrome button'],
    ],
  ],
  [
    'Controls',
    [
      ['pause', 'Pause and resume'],
      ['later', 'Later'],
      ['menu', 'Right-click menu'],
    ],
  ],
  [
    'Effects',
    [
      ['motion', 'Animations'],
      ['sound', 'Sound'],
    ],
  ],
]

const cut = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text)
const nameOf = (n: Note, max: number) => cut((n.isCurrent ? '[Current] ' : '') + n.title, max)
const isClearable = (n: Note) => (n.kind === 'ask' || n.kind === 'done') && !n.exit
// Removing a paused one would lose it: nothing would ever bring it back.
const canWait = (n: Note) => isClearable(n) || (n.pause === 'paused' && !n.exit)

// What a session is doing, or how it stands.
function stateOf(n: Note, { hidden, byProject, now }: Look): string {
  const project = hidden.includes('line') && !byProject && n.project
  const step = [!hidden.includes('step') && n.step, !hidden.includes('progress') && n.progress, n.stuck && `no change for ${n.stuck}`].filter(Boolean).join(' · ')
  if (n.isReminder) return ['reminder', n.pause && 'paused', project].filter(Boolean).join(' · ')
  const working = n.pause ? [n.pause === 'now' ? 'stopping' : 'pausing', step] : n.isBackground ? ['in background', step] : [step || 'working']
  const state = n.kind === 'working' ? working : [{ ask: n.isPermission ? 'needs permission' : 'needs input', done: n.isStopped ? 'stopped' : 'finished', paused: n.pause === 'resume' ? 'resuming' : n.until ? `paused until ${whenOf(n.until, now).replace('today ', '')}` : 'paused' }[n.kind]]
  return [...state, project].filter(Boolean).join(' · ')
}

// The small line under a title.
function lineOf(n: Note, { hidden, told, byProject, choosing }: Look): string {
  if (told.id === n.id && choosing !== n.id) return told.text
  if (hidden.includes('line')) return ''
  return [!byProject && n.project, n.detail, !hidden.includes('usage') && n.usage].filter(Boolean).join(' | ')
}

function iconButton({ Box, Button, Svg }: Ui, key: string, label: string, source: string, onPress: () => unknown) {
  return (
    // Without the outer Box a long text beside it squeezes the icon.
    <Box flexShrink={0}>
      <Button key={key} plain label={label} onPress={onPress}>
        <Box paddingX={1}>
          <Svg source={source} alt={label} width={18} height={18} />
        </Box>
      </Button>
    </Box>
  )
}

// A frame of its own (`isInteractive`): a plain picture stands still whenever the app is busy, as when a turn ends. It takes
// clicks though, and can't be in a button, so it goes under one: see `wideRow`.
function mark({ ui: { Box, Svg, Text }, hidden }: Look, n: Note) {
  const isStill = hidden.includes('motion')
  const size = sizeOf(hidden)
  // A session on a newer version may do something this one has no motion or robot for.
  const name = ROBOTS.find(r => r === n.robot)
  const back = ROBOTS.find(r => r === n.back)
  const [source, alt]: [string, string] =
    n.exit && !isStill
      ? [leaving(n.exit), n.exit === 'close' ? 'Robot leaving' : 'Robot in a box']
      : back && !isStill
        ? [dotsAgain(back), 'Going on']
        : name
          ? [robot(name, n.from ?? 0, isStill), labelOf(name)]
          : n.kind !== 'working'
            ? ['', '']
            : n.isBackground
            ? [BACKGROUND, 'In background']
            : [(isStill ? STILL : MARKS)[n.body] ?? MARKS.default, 'Working']
  const fit = source.replace('width="34" height="26"', `width="${size.width}" height="${size.height}"`)
  return (
    <Box width={cellsOf(hidden)} flexShrink={0} alignItems="center">
      {source ? <Svg source={fit} alt={alt} {...size} isInteractive /> : <Text color={COLOR[n.kind]}>●</Text>}
    </Box>
  )
}

function chromeButton($: EngineInterface, { ui: { Box, Button, Svg }, hidden }: Look, n: Note) {
  return (
    n.isChrome &&
    !hidden.includes('chrome') && (
      <Box flexShrink={0}>
        <Button key={`tab-${n.id}`} plain label="Show in Chrome" onPress={() => showTab($, n.tab)}>
          <Box paddingX={1} flexDirection="row" alignItems="center" gap="xs">
            <Svg source={CHROME_LOGO} alt="Show in Chrome" width={16} height={16} />
            <Svg source={LINK} alt="" width={14} height={14} />
          </Box>
        </Button>
      </Box>
    )
  )
}

// One button for what these sessions can do next: pause, stop at once what is still pausing, or resume.
function control($: EngineInterface, { ui, hidden }: Look, some: Note[], id: string, suffix = '') {
  const offers: [Pause, string, string, Note[]][] = [
    ['pause', 'Pause', PAUSE, some.filter(n => n.kind === 'working' && n.canPause && !n.pause)],
    ['now', 'Stop now', STOP, some.filter(n => n.kind === 'working' && n.pause === 'pause')],
    ['resume', 'Resume', PLAY, some.filter(n => n.kind === 'paused' && n.pause === 'paused')],
  ]
  return (
    offers
      // Switched off, a session that is paused already can still go on.
      .filter(([wanted, , , those]) => those.length > 0 && (wanted === 'resume' || !hidden.includes('pause')))
      .map(([wanted, label, source, those]) => iconButton(ui, `${wanted}-${id}`, label + suffix, source, () => ask($, wanted, those)))
  )
}

function foldButton($: EngineInterface, { ui: { Box, Button, Svg, Text }, shut, list }: Look, n: Note, kids: Note[]) {
  const isShut = shut.includes(n.id)
  // The list is sorted, so the first is the most urgent: folded, its color still shows.
  const color = kids[0] && isClearable(kids[0]) ? COLOR[kids[0].kind] : undefined
  return (
    <Box flexShrink={0}>
      <Button key={`fold-${n.id}`} plain label={`${isShut ? 'Show' : 'Hide'} ${kids.length} started from here`} onPress={() => fold($, n.id, list)}>
        <Box paddingX={1} flexDirection="row" alignItems="center" gap="xs">
          <Svg source={isShut ? RIGHT : DOWN} alt={isShut ? 'Show' : 'Hide'} width={14} height={14} />
          {isShut && (color ? <Text color={color}>{String(kids.length)}</Text> : <Text dimColor>{String(kids.length)}</Text>)}
        </Box>
      </Button>
    </Box>
  )
}

// One setting that is more than on or off, with what it is for in front of it.
function optionRow({ Box, Text }: Ui, label: string, control: Drawn) {
  return (
    <Box flexDirection="row" alignItems="center" gap="sm">
      <Box width={34} flexShrink={0}>
        <Text>{label}</Text>
      </Box>
      {control}
    </Box>
  )
}

function check({ Box, Button, Svg, Text }: Ui, key: string, label: string, isOn: boolean, onPress: () => unknown) {
  return (
    <Button key={key} plain label={`${label}: ${isOn ? 'on' : 'off'}`} onPress={onPress}>
      <Box flexDirection="row" alignItems="center" gap="sm">
        <Svg source={isOn ? ON : OFF} alt={isOn ? 'on' : 'off'} width={16} height={16} />
        <Text>{label}</Text>
      </Box>
    </Button>
  )
}

function settingsView($: EngineInterface, ui: Ui, hidden: Feature[], options: Options, isRecording: boolean) {
  const { Box, Button, Select, Text } = ui
  const choice = (key: 'pauseAt' | 'remindAfter' | 'shown', values: number[], unit: string, none = 'Off') => (
    <Select
      key={key}
      value={String(options[key])}
      options={[...new Set([0, ...values, options[key]])].sort((a, b) => a - b).map(v => ({ value: String(v), label: v === 0 ? none : `${v}${unit}` }))}
      onSelect={v => setOption($, { [key]: Number(v) })}
    />
  )
  return (
    <Box flexDirection="column" gap="sm">
      <Box flexDirection="row" alignItems="center">
        <Text weight="semibold">Settings</Text>
        <Box flexGrow={1} />
        {/* Not the key of the cog: the app would hand the focus over to that one, with a ring around it. */}
        <Button key="settings-done" plain label="Done" onPress={() => show($, '')} />
      </Box>
      <Box flexDirection="row" flexWrap="wrap" columnGap={5} rowGap="sm">
        {SETTINGS.map(([title, features]) => (
          <Box flexDirection="column" gap="xs">
            <Text dimColor size="footnote">
              {title}
            </Text>
            {features.map(([feature, label]) => check(ui, `show-${feature}`, label, !hidden.includes(feature), () => flip($, feature)))}
            {title === 'Details' && check(ui, 'show-byProject', 'Group by project', options.byProject, () => setOption($, { byProject: !options.byProject }))}
          </Box>
        ))}
      </Box>
      <Box flexDirection="column" gap="md">
        <Text dimColor size="footnote">
          Behavior
        </Text>
        {optionRow(ui, 'Sessions shown at once', choice('shown', [2, 3, 4, 5, 6, 8, 10], '', 'All'))}
        {optionRow(ui, 'Pause all near the 5-hour limit', choice('pauseAt', [80, 85, 90, 95], '%'))}
        {optionRow(ui, 'Stuck and waiting reminders', choice('remindAfter', [5, 10, 15, 30, 60], ' min'))}
        {optionRow(ui, 'Shortcut to the next session', isRecording ? (
          <Box flexDirection="row" alignItems="center" gap="sm">
            <Text>Press the keys…</Text>
            <Button key="shortcut" plain dimColor label="Cancel" onPress={() => record($)} />
          </Box>
        ) : (
          <Box flexDirection="row" alignItems="center" gap="sm">
            <Button key="shortcut" label={options.shortcut ? shownAs(options.shortcut) : 'Choose keys'} onPress={() => record($)} />
            {options.shortcut !== '' && <Button key="shortcut-off" plain dimColor label="Turn off" onPress={() => setOption($, { shortcut: '' })} />}
          </Box>
        ))}
      </Box>
    </Box>
  )
}

// A row that is one button as a whole, with smaller ones on its right end. `content` leaves room for those.
// `mark` shows through the button from below. The app only stacks a Box over what came before if that has an absolute one in
// it, so the one for the tools is there even without any.
function wideRow({ Box, Button }: Ui, key: string, label: string, onPress: () => unknown, content: Drawn, tools: Drawn, mark: Drawn = false, press: Drawn = false) {
  return (
    <Box flexDirection="column">
      <Box position="absolute" top={0} bottom={0} left={0} flexDirection="row" alignItems="center">
        {mark}
      </Box>
      <Box flexDirection="column">
        <Button key={key} plain label={label} onPress={onPress}>
          {content}
        </Button>
        {press}
        <Box position="absolute" top={0} bottom={0} right={0} flexDirection="row" alignItems="center">
          {tools}
        </Box>
      </Box>
    </Box>
  )
}

// The room a mark needs in the button over it.
function markRoom({ ui: { Box }, hidden }: Look) {
  return <Box width={cellsOf(hidden)} height={sizeOf(hidden).height / 20} flexShrink={0} />
}

// The times to choose from for one session, and a field for any other. `then` gets the time, or undefined for none.
function chooser($: EngineInterface, { Box, Button, Input, Text }: Ui, id: string, now: number, told: Notice, then: (due?: number) => Promise<void>) {
  const label = (text: string) => (
    <Box width={11} flexShrink={0}>
      <Text dimColor>{text}</Text>
    </Box>
  )
  return (
    <Box flexDirection="column" gap="xs">
      <Box flexDirection="row" alignItems="center" gap="xs">
        {label('Remind me')}
        <Box flexDirection="row" flexWrap="wrap" flexShrink={1} columnGap="xs" rowGap="xs">
          {choicesAt(now).map(([label, at], i) => (
            <Button key={`remind-${i}`} label={label} onPress={() => then(at)} />
          ))}
          <Button key="remind-none" label="No reminder" onPress={() => then()} />
        </Box>
      </Box>
      <Box flexDirection="row" alignItems="center" gap="xs">
        {label('or at')}
        <Input key="remind-at" placeholder="16:30, fri 10:00, 2h" submitLabel="Set" onSubmit={text => typed($, id, text, then)} />
      </Box>
      {told.id === id && <Text color="warning">{told.text}</Text>}
    </Box>
  )
}

// What was just removed, with a way back.
function undoLine($: EngineInterface, { Box, Button, Text }: Ui, undo: Undo) {
  return (
    <Box flexDirection="row" alignItems="center" gap={1}>
      <Text dimColor>{`Removed “${cut(undo.title, 32)}”`}</Text>
      <Button key="undo" plain label="Undo" onPress={() => bringBack($)} />
    </Box>
  )
}

// Rows under the name of their project. They are sorted, so the project of the first one comes first.
function perProject<T>({ Box, Text }: Ui, rows: T[], projectOf: (row: T) => string, gap: 0 | 'sm', draw: (some: T[]) => Drawn[], above?: string) {
  // One that goes on where the part above ended needs no name again.
  return [...new Set(rows.map(projectOf))].sort((a, b) => Number(b === above) - Number(a === above)).map(project => (
    <Box flexDirection="column" gap={gap}>
      {project !== above && (
        <Text dimColor size="footnote" weight="semibold">
          {project}
        </Text>
      )}
      {draw(rows.filter(r => projectOf(r) === project))}
    </Box>
  ))
}

function laterView($: EngineInterface, ui: Ui, kept: Later, { now, choosing, told, undo, byProject }: Pick<Look, 'now' | 'choosing' | 'told' | 'undo' | 'byProject'>) {
  const { Box, Button, Text } = ui
  const entries = Object.entries(kept).sort(([, a], [, b]) => (a.due ?? Infinity) - (b.due ?? Infinity) || b.at - a.at)
  const day = (at: number) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
  const projectOf = ([, a]: (typeof entries)[number]) => a.project || 'No folder'
  const draw = (some: typeof entries) =>
    some.map(([id, a]) => [
      wideRow(
        ui,
        `pick-${id}`,
        a.title,
        () => pick($, id),
        <Box flexDirection="row" width="100%">
          <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
            <Text wrap="truncate-end">{a.title}</Text>
            <Text dimColor size="footnote" wrap="truncate-end">
              {told.id === id && choosing !== id ? told.text : [a.due ? `Reminder ${whenOf(a.due, now)}` : day(a.at), !byProject && a.project, a.text].filter(Boolean).join(' | ')}
            </Text>
          </Box>
          <Box width={2 * TOOL} flexShrink={0} />
        </Box>,
        [
          iconButton(ui, `choose-${id}`, a.due ? 'Change the reminder' : 'Set a reminder', a.due ? CLOCK_DOT : CLOCK, () => choose($, id)),
          iconButton(ui, `forget-${id}`, 'Remove from this list', CROSS, () => forget($, id)),
        ],
      ),
      choosing === id && chooser($, ui, id, now, told, due => remind($, id, due)),
    ])
  // The first to come back on top, and then the last that was put away.
  return (
    <Box flexDirection="column" gap="sm">
      <Box flexDirection="row" alignItems="center">
        <Text weight="semibold">Later</Text>
        <Box flexGrow={1} />
        {undo.id !== '' && undoLine($, ui, undo)}
        <Button key="later-done" plain label="Done" onPress={() => show($, '')} />
      </Box>
      {entries.length === 0 && <Text dimColor>Nothing to look at later</Text>}
      {byProject ? perProject(ui, entries, projectOf, 'sm', draw) : draw(entries)}
    </Box>
  )
}

// The right end of the first line, in both forms of the bar.
// `extra` goes with the icons, which are as far apart as those in the rows below, so that they line up.
function menu($: EngineInterface, { ui, hidden, later }: Look, label: string, isFull = false, extra: Drawn = false) {
  const { Box, Button } = ui
  return (
    <Box flexDirection="row" alignItems="center">
      {/* The same switch as in the settings. */}
      {isFull && <Button key="compact" plain dimColor label={hidden.includes('line') ? 'Full' : 'Compact'} onPress={() => flip($, 'line')} />}
      <Button key="toggle" plain dimColor label={label} onPress={() => toggle($)} />
      {extra}
      {!hidden.includes('later') && iconButton(ui, 'later-view', later > 0 ? `Later: ${later}` : 'Later', later > 0 ? CLOCK_DOT : CLOCK, () => show($, 'later'))}
      {iconButton(ui, 'settings', 'Settings', COG, () => show($, 'settings'))}
    </Box>
  )
}

// One that comes back from the list for later may have been archived in the meantime.
async function openNote($: EngineInterface, n: Note): Promise<void> {
  if (n.isReminder) await pick($, n.id)
  else await open($, n.id)
}

const isAllOff = (off: Feature[]) => (['ask', 'done', 'working'] as const).every(kind => off.includes(kind))

function shortBar($: EngineInterface, look: Look) {
  const { ui, list, columns } = look
  const { Box, Button, Text } = ui
  const shown = list.slice(0, Math.max(1, Math.min(3, Math.floor((columns - 20) / 30))))
  const more = list.length - (look.undo.id === '' ? shown.length : Math.min(1, shown.length))
  return (
    <Box flexDirection="row" alignItems="center" gap={2}>
      {look.undo.id !== '' && undoLine($, ui, look.undo)}
      {list.length === 0 && look.undo.id === '' && <Text dimColor>{isAllOff(look.hidden) ? 'Notifications are off' : 'Nothing new'}</Text>}
      {(look.undo.id === '' ? shown : shown.slice(0, 1)).map(n => (
        <Box flexDirection="row" alignItems="center">
          {wideRow(
            ui,
            `open-${n.id}`,
            n.title,
            () => openNote($, n),
            <Box flexDirection="row" alignItems="center" gap="xs">
              {markRoom(look)}
              <Text>{nameOf(n, 26)}</Text>
            </Box>,
            false,
            mark(look, n),
          )}
          {chromeButton($, look, n)}
        </Box>
      ))}
      <Box flexGrow={1} />
      {menu($, look, more > 0 ? `+${more} more` : 'Details')}
    </Box>
  )
}

// Over the button of a row, which stays for the keyboard. It covers the button's own highlight, so it brings one.
function pressLayer({ ui: { Box, Client }, menu }: Look, id: string) {
  return (
    <Box key={`over-${id}`} position="absolute" top={0} bottom={0} left={0} right={0} overflow="hidden" hover={{ backgroundColor: '#8080801a' }}>
      {/* Higher than any row, and cut off by the Box: with "100%" the app makes it one line high, and nothing hears a click under that. */}
      <Client key={`press-${id}`} module="./press.tsx" props={{ id, isOpen: menu.id === id }} width="100%" height={3} />
    </Box>
  )
}

// What a right-click on a session offers, after the menu of the sidebar.
// shortcut: no New window or Continue in cloud, the app has no tool for those on another session, add them once it has.
function menuItems({ list, hidden, menu }: Look, n: Note): { items: Item[]; side: Item[]; text: string } {
  const line = { act: '', label: '' }
  const sub = (act: Menu['sub'], label: string, more: Partial<Item> = {}) => ({ act, label, note: '›', isOn: menu.sub === act, ...more })
  const items = [
    sub('open', 'Open in'),
    { act: 'rename', label: 'Rename' },
    line,
    { act: 'copy', label: 'Copy session ID' },
    !hidden.includes('tree') && sub('nest', 'Nest under'),
    { act: 'fork', label: 'Fork' },
    sub('send', 'Send findings to'),
    line,
    { act: 'archive', label: 'Archive' },
    // Not from within: the app would have to end this one first.
    !n.isCurrent && sub('delete', 'Delete', { isDanger: true }),
  ].filter(i => i !== false)
  if (menu.sub === 'open') {
    const split = n.isCurrent ? [] : [{ act: 'split', label: 'Split view' }, line]
    return { items, side: [...split, ...(menu.apps ?? []).map(([label]) => ({ act: `app:${label}`, label }))], text: '' }
  }
  const none = 'There is no other session in the bar.'
  // shortcut: all of them, without a search field, add one once the list gets longer than the window.
  const others = (verb: string, some: Note[]) => some.map(o => ({ act: `${verb}:${o.id}`, label: o.title, note: cut(o.project || 'No folder', 14) }))
  if (menu.sub === 'send') {
    const near = list.filter(o => menu.near?.includes(o.id))
    return { items, side: others('to', near), text: near.length > 0 ? '' : 'There is no other session of this project in the bar.' }
  }
  if (menu.sub === 'nest') {
    const groups = treeFrom(list)
    const root = groups.find(g => g.note === n || g.kids.includes(n))?.note
    const own = root !== n ? [{ act: 'under:', label: 'On its own' }, line] : []
    // Only sessions at the top: one can then never end up under itself.
    const side = [...own, ...others('under', groups.filter(g => g.note !== root).map(g => g.note))]
    return { items, side, text: side.length > 0 ? '' : none }
  }
  if (menu.sub === 'delete') return { items, side: [{ act: 'write', label: 'Write the request', isDanger: true }], text: 'Only Claude can ask the app to delete a session. This puts that request in your message box. Send it, and the app asks you to confirm.' }
  return { items, side: [], text: '' }
}

// Something that belongs to a row, under its title.
const underRow = (look: Look, content: Drawn) => (
  <look.ui.Box flexDirection="row" gap="xs">
    {markRoom(look)}
    <look.ui.Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
      {content}
    </look.ui.Box>
  </look.ui.Box>
)

function menuView($: EngineInterface, look: Look, n: Note) {
  const { Box, Button, Client, Input, Text } = look.ui
  if (look.menu.sub === 'sure' && look.menu.ask)
    return (
      <Box flexDirection="column" gap="xs">
        <Text weight="semibold">{`Send findings to ${look.menu.ask.title}?`}</Text>
        {n.project === 'No folder' && <Text color="warning">Both sessions have no folder, so check yourself that they are for the same project.</Text>}
        <Text dimColor>This session gets the prompt below as if you typed it. It then writes the report and sends it without asking you again. Both sessions use tokens.</Text>
        <Text wrap="wrap">{look.menu.ask.text}</Text>
        <Box flexDirection="row" alignItems="center" gap={1}>
          <Button key="menu-yes" label="Send" onPress={e => act($, 'yes', e.surface)} />
          <Button key="menu-cancel" plain dimColor label="Cancel" onPress={e => act($, 'close', e.surface)} />
        </Box>
      </Box>
    )
  if (look.menu.sub !== 'rename') return <Client key={`menu-${n.id}`} module="./card.tsx" props={{ ...menuItems(look, n), isLeft: look.menu.isLeft === true }} />
  return (
    <Box flexDirection="row" alignItems="center" gap={1}>
      <Input key="menu-title" value={n.title} submitLabel="Rename" onSubmit={text => rename($, n, text)} />
      <Button key="menu-cancel" plain dimColor label="Cancel" onPress={e => act($, 'close', e.surface)} />
    </Box>
  )
}

function rowView($: EngineInterface, look: Look, { n, kids, isKid }: Row) {
  const { ui, hidden, columns } = look
  const { Box, Text } = ui
  const width = cellsOf(hidden)
  const line = lineOf(n, look)
  const tools = [
    kids.length > 0 && foldButton($, look, n, kids),
    chromeButton($, look, n),
    ...control($, look, [n], n.id),
    canWait(n) && !hidden.includes('later') && iconButton(ui, `later-${n.id}`, 'Look at it later', CLOCK, () => choose($, n.id)),
    isClearable(n) && iconButton(ui, `dismiss-${n.id}`, 'Remove', CROSS, () => dismiss($, n)),
  ].filter(Boolean)
  // Those two are wider.
  const room = <Box width={TOOL * tools.length + (kids.length > 0 ? 1 : 0) + (n.isChrome ? 2 : 0)} flexShrink={0} />
  // The indent takes room from both halves, but the second has to start at the same place in every row.
  const step = width + 0.5
  const half = isKid ? Math.round((100 * (columns / 2 - 1.5 * step)) / (columns - 2 * step)) : 50
  return wideRow(
    ui,
    `open-${n.id}`,
    n.title,
    () => openNote($, n),
    <Box flexDirection="row" alignItems="center" gap="xs" width="100%">
      {isKid && markRoom(look)}
      {markRoom(look)}
      <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
        <Box flexDirection="row" gap={2}>
          <Box width={`${half}%`} flexShrink={0}>
            <Text dimColor={n.exit !== undefined} wrap="truncate-end">
              {nameOf(n, Math.floor(columns * 0.55))}
            </Text>
          </Box>
          <Box flexGrow={1} flexShrink={1} minWidth={0}>
            <Text dimColor wrap="truncate-end">
              {stateOf(n, look)}
            </Text>
          </Box>
          {room}
        </Box>
        {line && (
          <Box flexDirection="row">
            <Box flexGrow={1} flexShrink={1} minWidth={0}>
              <Text dimColor size="footnote" wrap="truncate-end">
                {line}
              </Text>
            </Box>
            {room}
          </Box>
        )}
      </Box>
    </Box>,
    tools,
    <Box flexDirection="row" gap="xs">
      {isKid && markRoom(look)}
      {mark(look, n)}
    </Box>,
    look.hidden.includes('menu') ? false : pressLayer(look, n.id),
  )
}

function fullBar($: EngineInterface, look: Look, used: string) {
  const { ui, list, hidden, shut, max } = look
  const { Box, Text } = ui
  const groups = hidden.includes('tree') ? list.map(note => ({ note, kids: [] as Note[] })) : treeFrom(list)
  const rows = groups.flatMap(({ note, kids }) => [{ n: note, kids, isKid: false, home: note.project }, ...(shut.includes(note.id) ? [] : kids.map(n => ({ n, kids: [], isKid: true, home: note.project })))])
  const isOpen = (n: Note) => (look.menu.id === n.id && !hidden.includes('menu')) || (look.choosing === n.id && canWait(n))
  const draw = (some: typeof rows) =>
    some.map(row => [rowView($, look, row), look.menu.id === row.n.id && !hidden.includes('menu') && underRow(look, menuView($, look, row.n)), look.choosing === row.n.id && canWait(row.n) && underRow(look, chooser($, ui, row.n.id, look.now, look.told, due => dismiss($, row.n, 'later', due)))])
  const gap = hidden.includes('line') ? 0 : 'sm'
  const part = (some: typeof rows, above?: string) => (look.byProject ? perProject(ui, some, r => r.home, gap, draw, above) : draw(some))
  // The most urgent ones on top, whatever their project.
  const first = rows.slice(0, max || rows.length)
  const rest = rows.slice(first.length)
  const isWhole = rest.some(r => isOpen(r.n))
  return (
    <Box flexDirection="column" gap={hidden.includes('line') ? 0 : 'sm'}>
      {/* On top: a long list scrolls, and takes everything under it out of sight. */}
      <Box flexDirection="row" alignItems="center">
        {look.undo.id !== '' ? undoLine($, ui, look.undo) : <Text dimColor>{[list.length === 1 ? '1 session' : `${list.length} sessions`, used].filter(Boolean).join(' · ')}</Text>}
        <Box flexGrow={1} />
        {menu($, look, 'Minimize', true, control($, look, list, 'all', ' all'))}
      </Box>
      {part(first)}
      {/* The app scrolls the bar once what is in it is higher than the bar. So these take no room and stick out below, and the
          ones above decide the height. An open menu needs that room. */}
      {rest.length > 0 && (
        <Box key="rest" flexDirection="column" height={isWhole ? undefined : 0}>
          {/* The room the app keeps under the bar does not count for what sticks out. In half lines. */}
          <Box flexDirection="column" flexShrink={0} gap={gap} paddingBottom={isWhole ? 0 : 1.4}>
            {part(rest, [...new Set(first.map(r => r.home))].at(-1))}
          </Box>
        </Box>
      )}
    </Box>
  )
}

export const bar: Register = on => {
  // Whether the app could not run the layer that hears a right-click. The button under it still opens the session.
  let isDeaf = false
  on('ui.fault', { component: 'AbovePrompt' }, (_, e, next) => {
    isDeaf = true
    return next(e)
  })
  on('ui.message', { component: 'AbovePrompt' }, async ($, e, next) => {
    const { id, isMenu, act: what } = (e.data ?? {}) as { id?: unknown; isMenu?: unknown; act?: unknown }
    if (typeof what === 'string') await act($, what, e.surface)
    const n = (await values($)).notes.find(n => n.id === id)
    if (n && isMenu === true) await openMenu($, n.id)
    else if (n) {
      await change($, { menu: NO_MENU })
      await openNote($, n)
    }
    return next(e)
  })
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const { notes, isOpen, view, later, notice, folded, limit, off, options, choosing, undo, menu } = await values($)
    const list = notes.filter(n => !off.includes(n.kind as Feature))
    const kept = off.includes('later') ? 0 : Object.keys(later).length
    // With everything switched off, an empty row stays where it can be switched on again. So does the way to the list for later.
    if (e.props.hasSurvey || (list.length === 0 && !isAllOff(off) && !view && kept === 0 && undo.id === '')) return next(e)

    const ui = $.ui.resolve(e as typeof e & { surface: 'desktop' })
    if (view === 'settings') return settingsView($, ui, off, options, choosing === 'shortcut')
    const now = await $.clock.now()
    if (view === 'later') return laterView($, ui, later, { now, choosing, told: notice, undo, byProject: options.byProject })
    const look: Look = { now, choosing, told: notice, undo, menu, max: options.shown, byProject: options.byProject, ui, list, hidden: isDeaf ? [...off, 'menu'] : off, shut: folded, later: kept, columns: e.props.bodyColumns }
    return isOpen && list.length > 0 ? fullBar($, look, off.includes('usage') ? '' : limit) : shortBar($, look)
  })
}

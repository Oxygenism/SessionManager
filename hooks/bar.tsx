import type { Elements, EngineInterface, Register } from 'claude-code'

import type { Feature, Item, Later, Menu, Note, Notice, Options, Pause, Places, Undo, View } from '../types'
import { ask, bringBack, choose, colorFolder, dismiss, flip, fold, forget, open, orderFolders, pick, remind, setOption, record, show, showTab, startIn, tick, toggle, typed, sortBy } from './actions'
import { PALETTE, colorsOf, paintOf } from './colors'
import type { Paint } from './colors'
import { circle, glow, CHROME_LOGO, CLOCK, CLOCK_DOT, COG, CROSS, DOWN, LINK, OFF, ON, PAUSE, PLAY, PLUS, RIGHT, STOP, swatch } from './icons'
import { BACKGROUND, MARKS, STILL } from './marks'
import { NO_MENU, act, openMenu, rename } from './menu'
import { byName, homeFrom, nameOfFolder, treeFrom } from './notes'
import { choicesAt, whenOf, shownAs } from './options'
import { ROBOTS, dotsAgain, labelOf, leaving, robot } from './robots'
import { change, values } from './state'

type Ui = Pick<Elements['desktop'], 'Box' | 'Button' | 'Client' | 'Input' | 'Select' | 'Svg' | 'Text'>
// What every part of the bar is drawn from.
type Look = { ui: Ui; list: Note[]; hidden: Feature[]; shut: string[]; later: number; columns: number; now: number; choosing: string; told: Notice; undo: Undo; byProject: boolean; menu: Menu; max: number; picked?: string[]; folders: string[]; places: Places; ignored: string[]; keepOrder: boolean; alert: Options['alert']; paint: Paint; here?: string }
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

// Lies over a row, exactly as a block of color with one row does: that is 3 pixels higher, and half a character and a pixel wider.
// See `tinted`. Compact rows touch: there two of these share the line between them.
const edgeOf = (hidden: Feature[]) => {
  const over = hidden.includes('line') ? -0.05 : -0.15
  return { position: 'absolute', top: over, bottom: over, left: -0.615, right: -0.615 } as const
}

// What marks the row of a session that alerted, until it is opened. The last one stands out the most. Each row has its own, also in a
// block of color. In a frame, as `mark` is.
function lightOf({ ui: { Box, Svg }, list, hidden, alert, paint }: Look, n: Note) {
  const isMarked = (one: Note) => one.isUnseen && !one.exit
  if (!isMarked(n) || alert === 'off') return false
  const isLast = !list.some(other => isMarked(other) && other.at > n.at)
  const isStill = hidden.includes('motion')
  return (
    <Box {...edgeOf(hidden)} flexDirection="row" alignItems="stretch">
      {/* Wider than any bar: the app makes it as wide as this box. */}
      <Svg source={alert === 'pulse' ? glow(n.kind === 'ask' ? '#ff8a00' : '#3f9e63', isLast, isStill) : circle(paint.line(n.project) ?? '#808080', isLast, isStill)} alt={isLast ? 'Alerted last' : 'Not opened yet'} width={4000} isInteractive />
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

// Which parts get the color of their folder, and which color each folder has.
function colorSettings($: EngineInterface, ui: Ui, options: Options, folders: string[], places: Places, choosing: string, told: Notice) {
  const { Box, Input, Select, Svg, Text } = ui
  const colors = colorsOf(folders, options.folderColors)
  return (
    <Box flexDirection="column" gap="sm">
      {optionRow(ui, 'Mark new alerts', (
        <Select
          key="alert"
          value={options.alert}
          options={[{ value: 'circle', label: 'Circling line' }, { value: 'pulse', label: 'Pulse' }, { value: 'off', label: 'Off' }]}
          onSelect={v => setOption($, { alert: v === 'pulse' || v === 'off' ? v : 'circle' })}
        />
      ))}
      {check(ui, 'show-colorBy', `Color by ${options.sortBy}`, options.colorBy, () => setOption($, { colorBy: !options.colorBy }))}
      {options.colorBy && <Box flexDirection="row" flexWrap="wrap" columnGap={3} rowGap="xs">
        {check(ui, 'show-colorHeader', options.byProject ? 'Header' : 'Header (with Group by project on)', options.colorHeader, () => setOption($, { colorHeader: !options.colorHeader }))}
        {check(ui, 'show-colorRows', 'Session background', options.colorRows, () => setOption($, { colorRows: !options.colorRows }))}
        {check(ui, 'show-colorPills', 'New chat buttons', options.colorPills, () => setOption($, { colorPills: !options.colorPills }))}
      </Box>}
      {options.colorBy && <Box flexDirection="row" flexWrap="wrap" columnGap={3} rowGap="xs">
        {[...folders].sort(byName(places)).map(folder => {
          const id = `color:${folder}`
          const chosen = options.folderColors[folder]
          const color = colors[folder]
          const isOwn = chosen && !PALETTE.some(([, hex]) => hex === chosen)
          return (
            <Box flexDirection="row" alignItems="center" gap="sm" minWidth={40}>
              <Box width={2} flexShrink={0}>
                {color && <Svg source={swatch(color)} alt="" width={14} height={14} />}
              </Box>
              <Box width={20} flexShrink={0}>
                <Text wrap="truncate-end">{nameOfFolder(folder, places)}</Text>
              </Box>
              <Select
                key={id}
                value={choosing === id ? 'own' : (chosen ?? '')}
                options={[{ value: '', label: folder ? 'Automatic' : 'None' }, ...PALETTE.map(([label, value]) => ({ value, label })), ...(isOwn ? [{ value: chosen, label: chosen }] : []), { value: 'own', label: 'Hex color…' }]}
                onSelect={v => (v === 'own' ? choose($, id) : colorFolder($, folder, v))}
              />
              {choosing === id && <Input key={`hex-${folder}`} placeholder="#3b82f6" value={color ?? ''} submitLabel="Set" onSubmit={text => colorFolder($, folder, text.trim() || '?')} />}
              {told.id === id && <Text color="warning">{told.text}</Text>}
            </Box>
          )
        })}
      </Box>}
    </Box>
  )
}

// What counts as a project, in which order they are, and which are ignored.
function projectSettings($: EngineInterface, ui: Ui, options: Options, folders: string[], places: Places, told: Notice) {
  const { Box, Button, Client, Select, Text } = ui
  const { pills } = paintOf(options, folders, places)
  const itemOf = (id: string) => ({ id, name: nameOfFolder(id, places), color: pills(id) ?? '' })
  const offered = offeredOf(folders, places)
  return (
    <Box flexDirection="column" gap="sm">
      {optionRow(ui, 'Headers, colors and new chats by', (
        <Box flexDirection="row" alignItems="center" gap="sm">
          <Select key="sortBy" value={options.sortBy} options={[{ value: 'folder', label: 'Folder' }, { value: 'environment', label: 'Environment' }]} onSelect={v => sortBy($, v)} />
          {told.id === 'sortBy' && <Text color="warning">{told.text}</Text>}
        </Box>
      ))}
      {check(ui, 'show-keepOrder', 'Keep sessions in the order below', options.keepOrder, () => setOption($, { keepOrder: !options.keepOrder }))}
      <Box flexDirection="row" alignItems="center" gap="sm">
        <Text dimColor size="footnote">
          Order: drag them
        </Text>
        {options.folderOrder.length > 0 && <Button key="order-reset" plain label="Sort by name" onPress={() => setOption($, { folderOrder: [] })} />}
      </Box>
      <Client key="order" module="./sort.tsx" props={{ items: offered.filter(f => !options.ignored.includes(f)).map(itemOf), ignored: offered.filter(f => options.ignored.includes(f)).map(itemOf) }} width="100%" />
    </Box>
  )
}

function settingsView($: EngineInterface, ui: Ui, at: View, hidden: Feature[], options: Options, folders: string[], places: Places, choosing: string, told: Notice) {
  const { Box, Button, Select, Text } = ui
  const isRecording = choosing === 'shortcut'
  const choice = (key: 'pauseAt' | 'remindAfter' | 'shown', values: number[], unit: string, none = 'Off') => (
    <Select
      key={key}
      value={String(options[key])}
      options={[...new Set([0, ...values, options[key]])].sort((a, b) => a - b).map(v => ({ value: String(v), label: v === 0 ? none : `${v}${unit}` }))}
      onSelect={v => setOption($, { [key]: Number(v) })}
    />
  )
  const pages: [View, string][] = [['settings', 'General'], ['projects', 'Projects'], ['colors', 'Colors']]
  return (
    <Box flexDirection="column" gap="sm">
      <Box flexDirection="row" alignItems="center" gap="md">
        <Text weight="semibold">Settings</Text>
        {pages.map(([p, label]) => (
          <Button key={`page-${p}`} plain dimColor={p !== at} label={p === at ? `${label}, open` : label} onPress={() => show($, p)}>
            <Text dimColor={p !== at} underline={p === at}>
              {label}
            </Text>
          </Button>
        ))}
        <Box flexGrow={1} />
        {/* Not the key of the cog: the app would hand the focus over to that one, with a ring around it. */}
        <Button key="settings-done" plain label="Done" onPress={() => show($, '')} />
      </Box>
      {at === 'projects' && projectSettings($, ui, options, folders, places, told)}
      {at === 'colors' && colorSettings($, ui, options, offeredOf(folders, places).filter(f => !options.ignored.includes(f)), places, choosing, told)}
      {at === 'settings' && (
        <Box flexDirection="row" flexWrap="wrap" columnGap={5} rowGap="sm">
          {SETTINGS.map(([title, features]) => (
            <Box flexDirection="column" gap="xs">
              <Text dimColor size="footnote">
                {title}
              </Text>
              {features.map(([feature, label]) => check(ui, `show-${feature}`, label, !hidden.includes(feature), () => flip($, feature)))}
              {title === 'Details' && check(ui, 'show-byProject', 'Group by project', options.byProject, () => setOption($, { byProject: !options.byProject }))}
              {title === 'Controls' && check(ui, 'show-select', 'Select several', options.select, () => setOption($, { select: !options.select }))}
              {title === 'Controls' && check(ui, 'show-newChat', 'New chat buttons', options.newChat, () => setOption($, { newChat: !options.newChat }))}
            </Box>
          ))}
        </Box>
      )}
      {at === 'settings' && (
        <Box flexDirection="column" gap="sm">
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
      )}
    </Box>
  )
}

// A row that is one button as a whole, with smaller ones on its right end. `content` leaves room for those.
// `mark` shows through the button from below. The app only stacks a Box over what came before if that has an absolute one in
// it, so the one for the tools is there even without any.
function wideRow({ Box, Button }: Ui, key: string, label: string, onPress: () => unknown, content: Drawn, tools: Drawn, mark: Drawn = false, press: Drawn = false, light: Drawn = false) {
  return (
    <Box flexDirection="column">
      {light}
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
      <Text dimColor>{undo.also?.length ? `Removed ${undo.also.length + 1} sessions` : `Removed “${cut(undo.title, 32)}”`}</Text>
      <Button key="undo" plain label="Undo" onPress={() => bringBack($)} />
    </Box>
  )
}

// What to do with the sessions that are ticked.
function pickedLine($: EngineInterface, { ui: { Box, Button, Text }, list }: Look, chosen: Note[]) {
  const all = list.filter(isClearable)
  return (
    <Box flexDirection="row" alignItems="center" gap={1}>
      <Text dimColor>{`${chosen.length} selected`}</Text>
      <Button key="picked-remove" label="Remove" onPress={() => dismiss($, chosen)} />
      {chosen.length < all.length && <Button key="picked-all" plain label="Select all" onPress={() => tick($, all.map(n => n.id))} />}
      <Button key="picked-none" plain dimColor label="Cancel" onPress={() => tick($, [])} />
    </Box>
  )
}

// How high the button of a folder is, in lines.
const PILL = 1.1

const pillOf = (color?: string) =>
  ({ borderStyle: 'round', borderColor: color ?? 'inactive', backgroundColor: color && `${color}40`, height: PILL, paddingX: 1, paddingY: 0, flexDirection: 'row', alignItems: 'center', gap: 'xs' }) as const

// Rows on a light tint of their folder's color, if it has one. Those of one project that follow each other share one block. `cut`:
// whether the block of the first one goes on from above, and that of the last one below. It has no round corners there.
function tinted<T>({ Box }: Ui, colorOf: Paint['rows'], rows: T[], projectOf: (row: T) => string, gap: 0 | 'sm', each: (row: T) => Drawn, cut = { top: false, bottom: false }): Drawn[] {
  const blocks: T[][] = []
  for (const row of rows) {
    const last = blocks.at(-1)
    if (last && projectOf(last[0]!) === projectOf(row)) last.push(row)
    else blocks.push([row])
  }
  return blocks.map((block, i) => {
    const color = colorOf(projectOf(block[0]!))
    if (!color) return block.map(each)
    const isFromAbove = cut.top && i === 0
    const isGoingOn = cut.bottom && i === blocks.length - 1
    // Only a Box with a border has round corners, so this one is there but cannot be seen.
    const drawn = (
      <Box
        flexDirection="column"
        flexShrink={0}
        gap={gap}
        borderStyle="round"
        borderColor="#00000000"
        backgroundColor={`${color}1f`}
        paddingX={0.5}
        paddingTop={isFromAbove ? 2 : 0.2}
        marginTop={isFromAbove ? -2 : 0}
        paddingBottom={isGoingOn ? 2 : 0.2}
        marginBottom={isGoingOn ? -2 : 0}
      >
        {/* The space between two rows, also between the last one above and the first one here. */}
        {isFromAbove && <Box />}
        {block.map(each)}
      </Box>
    )
    // The round corners stick out of this one, and are cut off.
    return isFromAbove || isGoingOn ? (
      <Box flexDirection="column" flexShrink={0} overflow="hidden">
        {drawn}
      </Box>
    ) : (
      drawn
    )
  })
}

// The name over the sessions of a project. It starts a chat there, unless two folders have that name.
function heading($: EngineInterface, { Box, Button, Svg, Text }: Ui, project: string, folders: string[], places: Places, gap: 0 | 'sm', color?: string) {
  const name = (
    <Text dimColor={!color} size="footnote" weight="semibold">
      {project}
    </Text>
  )
  const [folder, other] = folders.filter(f => nameOfFolder(f, places) === project)
  const isPlain = folder === undefined || other !== undefined
  const content = color ? (
    <Box {...pillOf(color)}>
      {name}
      {!isPlain && <Svg source={PLUS} alt="" width={14} height={14} />}
    </Box>
  ) : (
    <Box flexDirection="row" alignItems="center" gap="xs">
      {name}
      {!isPlain && <Svg source={PLUS} alt="" width={14} height={14} />}
    </Box>
  )
  // Closer to its own rows than to those of the project above.
  const near = color && gap === 0 ? 0 : -0.5
  if (isPlain) return color ? <Box flexDirection="row" marginBottom={near}>{content}</Box> : name
  // A button is a whole line high, more than this small text: without the margin the rows are too far below it.
  return (
    <Box flexDirection="row" marginBottom={near}>
      <Button key={`new-${folder}`} plain label={`New chat in ${project}`} onPress={() => startIn($, folder)}>
        {content}
      </Button>
    </Box>
  )
}

// What there is a button for: every folder, or only the environments. No folder is always there.
const offeredOf = (folders: string[], places: Places) => (Object.keys(places).length > 0 ? folders.filter(f => f === '' || places[f]) : folders)

// Sorts sessions by project as the person ordered those, and the ignored ones last.
function inOrder<T>(rows: T[], homeOf: (row: T) => string, { folders, places, ignored }: Pick<Look, 'folders' | 'places' | 'ignored'>): T[] {
  const names = [...folders.filter(f => !ignored.includes(f)), ...folders.filter(f => ignored.includes(f))].map(f => nameOfFolder(f, places))
  const at = (row: T) => (names.indexOf(homeOf(row)) + names.length + 1) % (names.length + 1)
  return [...rows].sort((a, b) => at(a) - at(b))
}

// A button for each folder, to start a chat in. The one of this session comes first. The row scrolls sideways.
function folderRow($: EngineInterface, { ui: { Box, Button, Svg, Text }, folders: all, places, ignored, paint, here }: Look) {
  const folders = offeredOf(all, places).filter(f => !ignored.includes(f))
  const pill = (key: string, folder: string) => (
    <Button key={key} plain label={`New chat in ${nameOfFolder(folder, places)}`} onPress={() => startIn($, folder)}>
      <Box {...pillOf(paint.pills(folder))}>
        <Text size="caption">{nameOfFolder(folder, places)}</Text>
        <Svg source={PLUS} alt="" width={12} height={12} />
      </Box>
    </Button>
  )
  return (
    // The scrollbar cannot be switched off: the padding pushes it below what the outer box shows.
    <Box flexDirection="column" overflow="hidden" flexShrink={0} height={PILL}>
      <Box key="folders" overflowX="scroll" flexShrink={0} paddingBottom={2}>
        <Box flexDirection="row" alignItems="center" gap="xs">
          {here !== undefined && pill('chat-here', here)}
          {here !== undefined && folders.length > 0 && <Text dimColor>|</Text>}
          {folders.map(f => pill(`chat-${f}`, f))}
        </Box>
      </Box>
    </Box>
  )
}

// Rows under the name of their project. They are sorted, so the project of the first one comes first.
function perProject<T>($: EngineInterface, ui: Ui, { folders, places, paint }: Pick<Look, 'folders' | 'places' | 'paint'>, rows: T[], projectOf: (row: T) => string, gap: 0 | 'sm', draw: (some: T[]) => Drawn[], above?: string) {
  const { Box } = ui
  // One that goes on where the part above ended needs no name again.
  return [...new Set(rows.map(projectOf))].map(project => (
    <Box flexDirection="column" gap={gap}>
      {project !== above && heading($, ui, project, folders, places, gap, paint.header(project))}
      {draw(rows.filter(r => projectOf(r) === project))}
    </Box>
  ))
}

function laterView($: EngineInterface, ui: Ui, kept: Later, { now, choosing, told, undo, byProject, folders, places, ignored, keepOrder, paint }: Pick<Look, 'now' | 'choosing' | 'told' | 'undo' | 'byProject' | 'folders' | 'places' | 'ignored' | 'keepOrder' | 'paint'>) {
  const { Box, Button, Text } = ui
  const byDate = Object.entries(kept).sort(([, a], [, b]) => (a.due ?? Infinity) - (b.due ?? Infinity) || b.at - a.at)
  const projectOf = ([, a]: (typeof byDate)[number]) => a.project || 'No folder'
  // Without the names, the first to come back is what counts.
  const entries = keepOrder && byProject ? inOrder(byDate, projectOf, { folders, places, ignored }) : byDate
  const day = (at: number) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
  const draw = (some: typeof entries) =>
    tinted(ui, paint.rows, some, projectOf, 'sm', ([id, a]) => [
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
      {byProject ? perProject($, ui, { folders, places, paint }, entries, projectOf, 'sm', draw) : draw(entries)}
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
            false,
            lightOf(look, n),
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
function pressLayer({ ui: { Box, Client }, menu, hidden }: Look, id: string) {
  return (
    <Box key={`over-${id}`} {...edgeOf(hidden)} paddingX={0} paddingY={0} overflow="hidden" borderStyle="round" borderColor="#00000000" hover={{ backgroundColor: '#8080801a' }}>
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
    sub('folder', 'Move to folder'),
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
  if (menu.sub === 'folder') {
    const known = (menu.folders ?? []).map(path => ({ act: `in:${path}`, label: path.split('/').at(-1)!, note: cut(path.split('/').at(-2) ?? '', 14) }))
    return { items, side: [...known, ...(known.length > 0 ? [line] : []), { act: 'pick', label: 'Other folder…' }], text: 'The app moves a session when a reply ends.' }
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
  const { ui, hidden, columns, picked } = look
  const { Box, Text } = ui
  const width = cellsOf(hidden)
  const line = lineOf(n, look)
  const tools = [
    kids.length > 0 && foldButton($, look, n, kids),
    chromeButton($, look, n),
    ...control($, look, [n], n.id),
    picked && isClearable(n) && iconButton(ui, `select-${n.id}`, picked.includes(n.id) ? 'Deselect' : 'Select', picked.includes(n.id) ? ON : OFF, () => tick($, picked.includes(n.id) ? picked.filter(id => id !== n.id) : [...picked, n.id])),
    canWait(n) && !hidden.includes('later') && iconButton(ui, `later-${n.id}`, 'Look at it later', CLOCK, () => choose($, n.id)),
    isClearable(n) && iconButton(ui, `dismiss-${n.id}`, 'Remove', CROSS, () => dismiss($, [n])),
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
    lightOf(look, n),
  )
}

function fullBar($: EngineInterface, look: Look, used: string) {
  const { ui, list, hidden, shut, max } = look
  const { Box, Text } = ui
  const groups = hidden.includes('tree') ? list.map(note => ({ note, kids: [] as Note[] })) : treeFrom(list)
  // The project with the most urgent session comes first, unless they keep an order. In a project, the newest session does.
  const homes = [...new Set((look.keepOrder ? inOrder(groups, g => g.note.project, look) : groups).map(g => g.note.project))]
  const newest = (a: Note, b: Note) => (look.byProject ? (b.born ?? 0) - (a.born ?? 0) : 0)
  groups.sort((a, b) => newest(a.note, b.note))
  for (const { kids } of groups) kids.sort(newest)
  const unsorted = groups.flatMap(({ note, kids }) => [{ n: note, kids, isKid: false, home: note.project }, ...(shut.includes(note.id) ? [] : kids.map(n => ({ n, kids: [], isKid: true, home: note.project })))])
  const rows = look.keepOrder ? inOrder(unsorted, r => r.home, look) : unsorted
  // By project before the list is cut in two, or a project in both parts is named twice.
  if (look.byProject) rows.sort((a, b) => homes.indexOf(a.home) - homes.indexOf(b.home))
  const isOpen = (n: Note) => (look.menu.id === n.id && !hidden.includes('menu')) || (look.choosing === n.id && canWait(n))
  const gap = hidden.includes('line') ? 0 : 'sm'
  const first = rows.slice(0, max || rows.length)
  const rest = rows.slice(first.length)
  // One block of color that starts above the fold and goes on under it.
  const isJoined = rest.length > 0 && rest[0]!.home === first.at(-1)!.home && look.paint.rows(rest[0]!.home) !== undefined
  const draw = (some: typeof rows) =>
    tinted(ui, look.paint.rows, some, r => r.home, gap, row => [rowView($, look, row), look.menu.id === row.n.id && !hidden.includes('menu') && underRow(look, menuView($, look, row.n)), look.choosing === row.n.id && canWait(row.n) && underRow(look, chooser($, ui, row.n.id, look.now, look.told, due => dismiss($, [row.n], 'later', due)))], { top: isJoined && some[0] === rest[0], bottom: isJoined && some.at(-1) === first.at(-1) })
  const part = (some: typeof rows, above?: string) => (look.byProject ? perProject($, ui, look, some, r => r.home, gap, draw, above) : draw(some))
  // One that went on in the meantime can't be removed any more.
  const chosen = list.filter(n => look.picked?.includes(n.id) && isClearable(n))
  const isWhole = rest.some(r => isOpen(r.n))
  return (
    <Box flexDirection="column" gap={hidden.includes('line') ? 0 : 'sm'}>
      {/* On top: a long list scrolls, and takes everything under it out of sight. */}
      <Box flexDirection="row" alignItems="center">
        {look.undo.id !== '' ? undoLine($, ui, look.undo) : chosen.length > 0 ? pickedLine($, look, chosen) : <Text dimColor>{[list.length === 1 ? '1 session' : `${list.length} sessions`, used].filter(Boolean).join(' · ')}</Text>}
        <Box flexGrow={1} />
        {menu($, look, 'Minimize', true, control($, look, list, 'all', ' all'))}
      </Box>
      <Box flexDirection="column" gap={isJoined ? 0 : gap}>
        <Box flexDirection="column" gap={gap}>
          {part(first)}
        </Box>
        {/* The app scrolls the bar once what is in it is higher than the bar. So these take no room and stick out below, and the
            ones above decide the height. An open menu needs that room. */}
        {rest.length > 0 && (
          <Box key="rest" flexDirection="column" height={isWhole ? undefined : 0}>
            {/* The room the app keeps under the bar does not count for what sticks out. In half lines. */}
            <Box flexDirection="column" flexShrink={0} gap={gap} paddingBottom={isWhole ? 0 : 1.4}>
              {part(rest, first.at(-1)?.home)}
              {look.here !== undefined && folderRow($, look)}
            </Box>
          </Box>
        )}
      </Box>
      {rest.length === 0 && look.here !== undefined && folderRow($, look)}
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
    const { id, isMenu, act: what, order, ignored } = (e.data ?? {}) as { id?: unknown; isMenu?: unknown; act?: unknown; order?: unknown; ignored?: unknown }
    if (Array.isArray(order) && Array.isArray(ignored)) await orderFolders($, order, ignored)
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
    const { notes, isOpen, view, later, notice, folded, limit, off, options, folders, places, choosing, picked, undo, menu } = await values($)
    const list = notes.filter(n => !off.includes(n.kind as Feature))
    const kept = off.includes('later') ? 0 : Object.keys(later).length
    // With everything switched off, an empty row stays where it can be switched on again. So does the way to the list for later.
    if (e.props.hasSurvey || (list.length === 0 && !isAllOff(off) && !view && kept === 0 && undo.id === '')) return next(e)

    const ui = $.ui.resolve(e as typeof e & { surface: 'desktop' })
    if (view === 'settings' || view === 'projects' || view === 'colors') return settingsView($, ui, view, off, options, folders, places, choosing, notice)
    const now = await $.clock.now()
    const paint = paintOf(options, folders, places)
    if (view === 'later') return laterView($, ui, later, { now, choosing, told: notice, undo, byProject: options.byProject, folders, places, ignored: options.ignored, keepOrder: options.keepOrder, paint })
    const look: Look = { now, choosing, told: notice, undo, menu, max: options.shown, picked: options.select ? picked : undefined, folders, places, ignored: options.ignored, keepOrder: options.keepOrder, alert: options.alert, paint, here: options.newChat ? homeFrom({ cwd: await $.session.cwd() }) : undefined, byProject: options.byProject, ui, list, hidden: isDeaf ? [...off, 'menu'] : off, shut: folded, later: kept, columns: e.props.bodyColumns }
    return isOpen && list.length > 0 ? fullBar($, look, off.includes('usage') ? '' : limit) : shortBar($, look)
  })
}

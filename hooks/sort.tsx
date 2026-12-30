import type { ClientModule } from 'claude-code'

// `color`: empty for none.
type Item = { id: string; name: string; color: string }
type Lists = { order: string[]; ignored: string[] }
// `given`: the lists that came from the bar. `held`: the one that is dragged, where the pointer is, where in the button it holds it,
// and how many rows the order has meanwhile: the ignored ones stay in their place under it.
type State = Lists & { given: string; held?: { id: string; x: number; y: number; dx: number; dy: number; rows: number } }

// In lines: how high a button is, how far apart two are, and the room for the text between the lists. In columns: the least width.
const HIGH = 1.1
const STEP = 1.45
const LABEL = 1.5
const WIDE = 23

// The folders as buttons in a grid, to drag into another order or to the ignored ones. All are as wide, so that the place under the
// pointer is known: a surface module cannot measure text.
// shortcut: for the mouse only, listen for keys once somebody needs that. A listener takes the keys from the prompt after each click.
const Sort: ClientModule<{ items: Item[]; ignored: Item[] }, State> = ({ items, ignored }, surface) => {
  const { Box, Text } = surface.elements
  const all = [...items, ...ignored]
  const lists = (): Lists => ({ order: items.map(i => i.id), ignored: ignored.map(i => i.id) })
  const given = JSON.stringify(lists())
  const grid = ({ order, held }: Pick<State, 'order' | 'held'>) => {
    const columns = surface.columns || 90
    const count = Math.max(1, Math.floor(columns / WIDE))
    return { count, wide: columns / count, below: (held?.rows ?? Math.max(1, Math.ceil(order.length / count))) * STEP + LABEL }
  }
  // The place of a button in its list, and back.
  const spot = (state: State, isIgnored: boolean, i: number) => {
    const { count, wide, below } = grid(state)
    return { left: (i % count) * wide, top: Math.floor(i / count) * STEP + (isIgnored ? below : 0) }
  }
  if (!surface.state) {
    const now: State = { given, ...lists() }
    let before = ''
    const drop = () => {
      now.held = undefined
      surface.setState(now)
      const { order, ignored } = now
      if (JSON.stringify({ order, ignored }) !== before) surface.post({ order, ignored })
    }
    surface.onPointer(({ type, button, x, y, fine }) => {
      const at = { x: fine?.x ?? x + 0.5, y: fine?.y ?? y + 0.5 }
      const { count, wide, below } = grid(now)
      const isIgnored = at.y >= below - LABEL / 2
      const column = Math.min(count - 1, Math.max(0, Math.floor(at.x / wide)))
      const slot = Math.max(0, Math.floor((at.y - (isIgnored ? below : 0)) / STEP)) * count + column
      if (type === 'down' && button === 'left') {
        const id = now[isIgnored ? 'ignored' : 'order'][slot]
        if (id === undefined) return
        const { left, top } = spot(now, isIgnored, slot)
        before = JSON.stringify({ order: now.order, ignored: now.ignored })
        // Room for one more, if it comes from the ignored ones.
        now.held = { id, ...at, dx: at.x - left, dy: at.y - top, rows: Math.max(1, Math.ceil((now.order.length + Number(isIgnored)) / count)) }
        surface.setState(now)
      } else if (now.held && type === 'move' && button === 'left') {
        const { id } = now.held
        Object.assign(now.held, at)
        const put = (list: string[], isHere: boolean) => {
          const others = list.filter(o => o !== id)
          return isHere ? [...others.slice(0, slot), id, ...others.slice(slot)] : others
        }
        now.order = put(now.order, !isIgnored)
        now.ignored = put(now.ignored, isIgnored)
        surface.setState(now)
        // Let go where the app did not see it: the button is up by now.
      } else if (now.held && (type === 'up' || (type === 'move' && button === undefined))) drop()
    })
    surface.setState(now)
  } else if (surface.state.given !== given && !surface.state.held) Object.assign(surface.state, { given, ...lists() })

  const state: State = surface.state ?? { given, ...lists() }
  const { held } = state
  const { count, wide, below } = grid(state)
  const pill = (id: string, left: number, top: number, isHeld: boolean) => {
    const item = all.find(i => i.id === id)
    if (!item) return false
    return (
      <Box
        position="absolute"
        left={left}
        top={top}
        width={wide - 1}
        height={HIGH}
        borderStyle="round"
        borderColor={isHeld ? 'claude' : item.color || 'inactive'}
        backgroundColor={isHeld ? 'userMessageBackground' : item.color ? `${item.color}40` : undefined}
        paddingX={0.6}
        paddingY={0}
        flexDirection="row"
        alignItems="center"
        gap="xs"
      >
        <Box flexShrink={0}>
          <Text dimColor size="caption">
            ⠿
          </Text>
        </Box>
        <Box flexShrink={1} minWidth={0}>
          <Text size="caption" wrap="truncate-end">
            {item.name}
          </Text>
        </Box>
      </Box>
    )
  }
  const list = (ids: string[], isIgnored: boolean) =>
    ids.map((id, i) => {
      const { left, top } = spot(state, isIgnored, i)
      // Of the one that is dragged: where it lands.
      return id === held?.id ? <Box position="absolute" left={left} top={top} width={wide - 1} height={HIGH} borderStyle="round" borderColor="#00000000" backgroundColor="#80808030" /> : pill(id, left, top, false)
    })
  return (
    // As high as it can get, however they are divided: the app takes away a module that keeps changing its height.
    <Box width="100%" height={(Math.ceil((all.length + 1) / count) + 1) * STEP + LABEL}>
      {list(state.order, false)}
      <Box position="absolute" left={0} top={below - LABEL + 0.2}>
        <Text dimColor size="footnote">
          Ignored: no button and no color
        </Text>
      </Box>
      {state.ignored.length === 0 && (
        <Box position="absolute" left={0} top={below}>
          <Text dimColor size="caption">
            Drag one here to ignore it
          </Text>
        </Box>
      )}
      {list(state.ignored, true)}
      {held && pill(held.id, held.x - held.dx, held.y - held.dy, true)}
    </Box>
  )
}

export default Sort

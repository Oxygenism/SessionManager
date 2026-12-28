import type { ClientModule } from 'claude-code'

import type { Item } from '../types'

// How long the mouse may be off the menu, and how long the menu stays when it is not known where the mouse went.
const AWAY = 700
const UNSURE = 8000
// Scrolling takes the menu from under a mouse that is still. A mouse that leaves by itself moved just before.
const MOVED = 250
// Sizes in lines and columns, to know what the mouse is on.
const ROW = 1.4
const LINE = 0.45
const EDGE = 0.3
const WIDTH = 26

type Props = { items: Item[]; side: Item[]; text: string; isLeft: boolean }
type State = { props: Props; isTouched: boolean; closeIn: (ms: number) => void }

// What is at this place.
function itemAt({ items, side }: Props, x: number, y: number): Item | undefined {
  let top = EDGE
  for (const item of x < WIDTH ? items : side) {
    const bottom = top + (item.label === '' ? LINE : ROW)
    if (y >= top && y < bottom) return item.label === '' ? undefined : item
    top = bottom
  }
}

// The right-click menu. It is drawn here and not in the bar, because only here it is known when the mouse leaves it: that
// closes it, as a click elsewhere does in the app. A mod does not hear those clicks, nor the mouse over a Button. So the
// mouse is read by a layer over the Buttons, and those are there for the keyboard.
const Card: ClientModule<Props, State> = (props, surface) => {
  const { Box, Button, Text } = surface.elements
  const { items, side, text, isLeft } = props
  const now = surface.state
  if (!now) {
    let stop = () => {}
    const closeIn = (ms: number) => {
      stop()
      stop = surface.every(ms, () => surface.post({ act: 'close' }))
    }
    const state: State = { props, isTouched: false, closeIn }
    let movedAt = 0
    let held: Item | undefined
    closeIn(UNSURE)
    surface.onPointer(({ type, button, x, y, fine }) => {
      if (type === 'leave') return closeIn(Date.now() - movedAt < MOVED ? AWAY : UNSURE)
      state.isTouched = true
      stop()
      if (type === 'move') movedAt = Date.now()
      if (button !== 'left' || type === 'move') return
      const item = itemAt(state.props, fine?.x ?? x + 0.5, fine?.y ?? y + 0.5)
      if (type === 'down') held = item
      else if (item && item.act === held?.act) surface.post({ act: item.act })
    })
    surface.setState(state)
  } else {
    // The mouse went from the row to somewhere that is not the menu.
    if (isLeft && !now.props.isLeft && !now.isTouched) now.closeIn(AWAY)
    now.props = props
  }
  const row = (item: Item, i: number) =>
    item.label === '' ? (
      <Box key={`line-${i}`} height={LINE} flexDirection="column" justifyContent="center">
        <Box height={0.06} backgroundColor="promptBorderShimmer" />
      </Box>
    ) : (
      <Box key={`row-${item.act}`} height={ROW} flexDirection="column">
        <Button key={`menu-${item.act}`} plain label={item.label} onPress={() => surface.post({ act: item.act })}>
          <Box flexDirection="row" alignItems="center" gap={2} height={ROW} paddingX={1} backgroundColor={item.isOn ? '#8080802b' : undefined}>
            <Box flexGrow={1} flexShrink={1} minWidth={0}>
              <Text wrap="truncate-end" color={item.isDanger ? 'error' : undefined}>
                {item.label}
              </Text>
            </Box>
            {item.note !== undefined && (
              <Box flexShrink={0}>
                <Text dimColor>{item.note}</Text>
              </Box>
            )}
          </Box>
        </Button>
        <Box position="absolute" top={0} bottom={0} left={0} right={0} hover={{ backgroundColor: '#8080801a' }} />
      </Box>
    )
  // Only sessions with their project, or a text, need the room.
  const isWide = text !== '' || side.some(i => i.note !== undefined)
  const card = (list: Item[], width: number) => (
    <Box flexDirection="column" borderStyle="round" borderColor="promptBorderShimmer" backgroundColor="userMessageBackgroundHover" paddingX="xs" paddingY={EDGE} width={width} flexShrink={0}>
      {list.map(row)}
      {text !== '' && list === side && (
        <Box paddingX={1} paddingY="xs">
          <Text dimColor wrap="wrap">
            {text}
          </Text>
        </Box>
      )}
    </Box>
  )
  return (
    <Box flexDirection="row" gap="xs" alignItems="flex-start">
      {card(items, WIDTH)}
      {(side.length > 0 || text !== '') && card(side, isWide ? 44 : WIDTH)}
    </Box>
  )
}

export default Card

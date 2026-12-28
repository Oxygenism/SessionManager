import type { ClientModule } from 'claude-code'

// Lies over a row of the bar and tells which mouse button was used on it: a Button only hears the left one.
// Also tells when the mouse leaves the row while its menu is open. Not when the row was scrolled away: the mouse is still then.
const Press: ClientModule<{ id: string; isOpen: boolean }, { isOpen: boolean }> = ({ id, isOpen }, surface) => {
  const { Box } = surface.elements
  if (surface.state) surface.state.isOpen = isOpen
  else {
    const now = { isOpen }
    let isDown = false
    let movedAt = 0
    surface.onPointer(({ type, button, ctrl, x, y }) => {
      if (type === 'move') movedAt = Date.now()
      else if (type === 'down') {
        // Ctrl and a click is a right-click too, on a Mac.
        const isMenu = button === 'right' || (button === 'left' && ctrl === true)
        isDown = button === 'left' && !isMenu
        if (isMenu) surface.post({ id, isMenu })
      } else if (type === 'up' && isDown) {
        isDown = false
        // Let go of outside the row: not a click, as with any button.
        const isInside = x >= 0 && y >= 0 && x <= surface.columns && y <= surface.rows
        if (isInside || surface.columns === 0) surface.post({ id, isMenu: false })
      } else if (type === 'leave' && now.isOpen && Date.now() - movedAt < 250) surface.post({ act: 'left' })
    })
    surface.setState(now)
  }
  return <Box width="100%" height="100%" />
}

export default Press

import type { ClientModule } from 'claude-code'

// Lies over a row of the bar and tells which mouse button was used on it: a Button only hears the left one.
// Also tells when the mouse leaves the row while its menu is open. Not when the row was scrolled away: the mouse is still then.
// It acts when the button goes down and lights the row up at once: the app takes a third of a second to show the session.
const Press: ClientModule<{ id: string; isOpen: boolean }, { isOpen: boolean; isLit: boolean }> = ({ id, isOpen }, surface) => {
  const { Box } = surface.elements
  if (surface.state) surface.state.isOpen = isOpen
  else {
    const now = { isOpen, isLit: false }
    let movedAt = 0
    surface.onPointer(({ type, button, ctrl }) => {
      if (type === 'move') movedAt = Date.now()
      else if (type === 'down') {
        // Ctrl and a click is a right-click too, on a Mac.
        const isMenu = button === 'right' || (button === 'left' && ctrl === true)
        // The second one of a double click lands on the same row.
        if (!isMenu && (button !== 'left' || now.isLit)) return
        surface.post({ id, isMenu })
        if (isMenu) return
        now.isLit = true
        surface.setState(now)
        const stop = surface.every(600, () => {
          stop()
          now.isLit = false
          surface.setState(now)
        })
      } else if (type === 'leave' && now.isOpen && Date.now() - movedAt < 250) surface.post({ act: 'left' })
    })
    surface.setState(now)
  }
  return <Box width="100%" height="100%" backgroundColor={surface.state?.isLit ? '#8080802b' : undefined} />
}

export default Press

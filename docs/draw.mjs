// Draws the pictures of the README from the mod's own drawings, so that they always match. The sessions in them are made up.
// Run after a change to a robot, mark or icon: node docs/draw.mjs (Node 24 or later, which reads TypeScript).
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'

import * as icons from '../hooks/icons.ts'
import { BACKGROUND, MARKS } from '../hooks/marks.ts'
import { ROBOTS, leaving, robot } from '../hooks/robots.ts'

const OUT = new URL('./images/', import.meta.url)
rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT)
const save = (name, svg) => writeFileSync(new URL(`${name}.svg`, OUT), svg.replace(/\n\s*/g, '\n'))
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif"

const alive = (name, from = 0) => robot(name, from, false)

// Puts a drawing inside another one. Styles apply to a whole file, so its names get a prefix of their own.
let count = 0
function inset(svg, x, y, width, height) {
  const id = `i${count++}`
  const names = [...svg.matchAll(/@keyframes (\w+)/g)].map(m => m[1])
  const own = svg
    .replace(/<style>([\s\S]*?)<\/style>/, (_, css) => {
      const named = names.reduce((text, n) => text.replaceAll(`@keyframes ${n}{`, `@keyframes ${id}${n}{`).replaceAll(`animation:${n} `, `animation:${id}${n} `), css)
      return `<style>${named.replace(/\.([a-zA-Z][\w-]*)(?=[^{}]*\{)/g, `.${id}$1`)}</style>`
    })
    .replace(/class="([^"]+)"/g, (_, all) => `class="${all.split(' ').map(c => id + c).join(' ')}"`)
    .replaceAll('id="m"', `id="${id}m"`)
    .replaceAll('url(#m)', `url(#${id}m)`)
  return own.replace(/^<svg ([^>]*?)width="\d+" height="\d+"/, `<svg $1x="${x}" y="${y}" width="${width}" height="${height}"`)
}

for (const name of ROBOTS) save(`robot-${name}`, alive(name))
for (const [body, svg] of Object.entries(MARKS)) save(`dots-${body}`, svg)
save('dots-background', BACKGROUND)
for (const how of ['close', 'later']) save(`exit-${how}`, leaving(how).replace(/(animation:\w+ )[\d.]+s both/g, '$13s infinite both'))
for (const [name, svg] of Object.entries({ later: icons.CLOCK, reminder: icons.CLOCK_DOT, remove: icons.CROSS, pause: icons.PAUSE, stop: icons.STOP, resume: icons.PLAY, settings: icons.COG, chrome: icons.CHROME_LOGO, fold: icons.DOWN })) save(`icon-${name}`, svg)

const text = (x, y, words, { fill, size = 14, weight = 400, anchor = 'start' }) =>
  `<text x="${x}" y="${y}" fill="${fill}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}">${words.replaceAll('&', '&amp;').replaceAll('<', '&lt;')}</text>`

// The line around a session nobody opened yet. Its own drawing styles every rect there is, and has no size.
const ring = (isLast, x, y, width, height) =>
  inset(icons.circle('#808080', isLast, false).replace('<style>rect{', '<style>.all,.run{').replace('<svg ', '<svg width="1" height="1" '), x, y, width, height)

// The title, in blocks like the robots.
const LETTERS = {
  a: ['', '', '.###.', '....#', '.####', '#...#', '.####'],
  c: ['', '', '.###.', '#...#', '#....', '#...#', '.###.'],
  e: ['', '', '.###.', '#...#', '#####', '#....', '.###.'],
  f: ['..##.', '.#..#', '.#...', '###..', '.#...', '.#...', '.#...'],
  i: ['..#..', '', '.##..', '..#..', '..#..', '..#..', '.###.'],
  n: ['', '', '####.', '#...#', '#...#', '#...#', '#...#'],
  o: ['', '', '.###.', '#...#', '#...#', '#...#', '.###.'],
  s: ['', '', '.####', '#....', '.###.', '....#', '####.'],
  t: ['.#...', '.#...', '###..', '.#...', '.#...', '.#..#', '..##.'],
  '-': ['', '', '', '.###.', '', '', ''],
}
const pixels = (word, x, y, size, fill) =>
  `<g fill="${fill}" shape-rendering="crispEdges">${[...word].flatMap((c, i) => LETTERS[c].flatMap((line, row) => [...line].flatMap((dot, col) => (dot === '#' ? `<rect x="${x + (i * 6 + col) * size}" y="${y + row * size}" width="${size}" height="${size}"/>` : [])))).join('')}</g>`

{
  const cast = ['wave', 'juggle', 'search', 'party', 'coffee', 'zen', 'tap']
  const width = 1200, size = 8, title = 'session-notifications'
  const step = 156, left = (width - step * cast.length + 26) / 2
  save(
    'hero',
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="400" viewBox="0 0 ${width} 400" font-family="${FONT}" role="img" aria-label="session-notifications: seven small robots that grow out of loading dots">
    <rect width="${width}" height="400" rx="18" fill="#164b46"/><path d="M0 318H${width}V382A18 18 0 0 1 ${width - 18} 400H18A18 18 0 0 1 0 382Z" fill="#0f3834"/>
    ${pixels(title, (width - (title.length * 6 - 1) * size) / 2, 52, size, '#ffb08f')}
    ${text(width / 2, 158, 'Every Claude session at a glance, right above your prompt', { fill: '#eef7f4', size: 25, anchor: 'middle' })}
    ${cast.map((name, i) => inset(alive(name, i % 2 ? 4 : 3), left + i * step, 228, 130, 100)).join('')}
    </svg>`,
  )
}

const THEMES = { light: { back: '#ffffff', edge: '#dedcd4', ink: '#1f1e1c', dim: '#73716a', card: '#f5f4ee', red: '#b3261e' }, dark: { back: '#262624', edge: '#42413d', ink: '#f3f1ea', dim: '#a3a199', card: '#30302d', red: '#f2857b' } }
const { CLOCK, CLOCK_DOT, COG, CROSS, DOWN, PAUSE, PLAY, CHROME_LOGO, LINK } = icons
const ROWS = [
  { alert: 'last', mark: alive('wave'), title: 'Teach the toaster to sing', state: 'needs permission', line: 'toaster-choir | permission prompt | ~4% of 5 h limit', tools: [CLOCK, CROSS] },
  { mark: alive('juggle'), title: 'Pick a name for the dragon', state: 'needs input', line: 'dragon-cave | Is it allowed to breathe fire indoors? | ~2% of 5 h limit', tools: [DOWN, CLOCK, CROSS] },
  { isKid: true, mark: alive('coffee'), title: 'Buy a bigger fire extinguisher', state: 'finished', line: 'dragon-cave | Ordered two, to be sure | ~3% of 5 h limit', tools: [CLOCK, CROSS] },
  { isKid: true, mark: MARKS.write, title: "[Current] Fireproof the dragon's bed", state: 'Writing bed-plan.md · 3 of 4', line: 'dragon-cave | 6 min | Choosing a blanket that does not burn | ~5% of 5 h limit', tools: [PAUSE] },
  { alert: 'older', mark: alive('party'), title: 'Count all the jellybeans', state: 'finished', line: 'snack-lab | Counted 4,213 of them. One is missing, and it was tasty | ~6% of 5 h limit', tools: [CLOCK, CROSS] },
  { mark: MARKS.search, title: 'Find the pirate treasure', state: 'Searching the web · 2 of 5', line: 'pirate-ship | 3 min | Following the dotted line | ~9% of 5 h limit', tools: ['chrome', PAUSE] },
  { mark: alive('tap'), title: 'Boil the perfect egg', state: 'Running a command · no change for 12 min', line: 'egg-timer | 14 min | Waiting for the water | ~1% of 5 h limit', tools: [PAUSE] },
  { mark: alive('zen'), title: 'Knit a scarf for a giraffe', state: 'paused', line: 'long-scarf | Row 212 of 900 is done | ~8% of 5 h limit', tools: [PLAY] },
]
// From the right end to the left, the way the bar lines its buttons up.
function tools(list, right, middle) {
  let x = right
  return [...list].reverse().map(tool => {
    if (tool === 'chrome') {
      x -= 52
      return inset(CHROME_LOGO, x + 8, middle - 8, 16, 16) + inset(LINK, x + 28, middle - 7, 14, 14)
    }
    x -= 34
    return inset(tool, x + 8, middle - 9, 18, 18)
  }).join('')
}
for (const [theme, { back, edge, ink, dim, card, red }] of Object.entries(THEMES)) {
  const frame = (width, height, label, body) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="${FONT}" role="img" aria-label="${label}">
    <rect x=".5" y=".5" width="${width - 1}" height="${height - 1}" rx="12" fill="${back}" stroke="${edge}"/>${body}</svg>`
  const width = 880, top = 50
  // Compact has no second line: smaller marks, and the project goes behind the state.
  for (const isCompact of [false, true]) {
    const row = isCompact ? 29 : 46, [w, h] = isCompact ? [26, 20] : [34, 26]
    save(
      `bar-${isCompact ? 'compact-' : ''}${theme}`,
      frame(width, top + ROWS.length * row + 10, `The ${isCompact ? 'compact' : 'expanded'} bar with eight made-up sessions`, [
        text(18, 30, `${ROWS.length} sessions · 42% of 5 h limit used`, { fill: dim, size: 13.5 }),
        text(width - 214, 30, isCompact ? 'Full' : 'Compact', { fill: dim, size: 13.5, anchor: 'end' }),
        text(width - 128, 30, 'Minimize', { fill: dim, size: 13.5, anchor: 'end' }),
        tools([PAUSE, CLOCK_DOT, COG], width - 12, 25),
        ...ROWS.map((r, i) => {
          const y = top + i * row
          // One that was started from another session stands under it, one mark further in.
          const x = 14 + (r.isKid ? w + 6 : 0)
          const state = isCompact ? `${r.state} · ${r.line.split(' | ')[0]}` : r.state
          return (r.alert ? ring(r.alert === 'last', 6, y - 1, width - 12, row - (isCompact ? 1 : 2)) : '') + inset(r.mark, x, y + (isCompact ? 3 : 8), w, h) + text(x + w + 10, y + 18, r.title, { fill: ink }) + text(width / 2 + 10, y + 18, state, { fill: dim }) + (isCompact ? '' : text(x + w + 10, y + 35, r.line, { fill: dim, size: 12 })) + tools(r.tools, width - 12, y + (isCompact ? 13 : 21))
        }),
      ].join('\n')),
    )
  }
  // The menu of one row, with the sessions it can go under next to it. A line without a name divides.
  const list = (x, y, wide, items) => {
    let at = y + 6
    const rows = items.map(([label, note = '', { isOn, fill = ink } = {}]) => {
      const from = at
      at += label ? 28 : 9
      if (!label) return `<path d="M${x + 1} ${from + 4.5}H${x + wide - 1}" stroke="${edge}"/>`
      return (isOn ? `<rect x="${x + 4}" y="${from}" width="${wide - 8}" height="28" rx="5" fill="#808080" fill-opacity=".17"/>` : '') + text(x + 14, from + 19, label, { fill }) + text(x + wide - 14, from + 19, note, { fill: dim, anchor: 'end' })
    })
    return `<rect x="${x}" y="${y}" width="${wide}" height="${at - y + 6}" rx="8" fill="${card}" stroke="${edge}"/>${rows.join('')}`
  }
  const picked = ROWS.find(r => r.title.includes('pirate'))
  save(
    `menu-${theme}`,
    frame(width, 354, 'The right-click menu of a made-up session, with Nest under open', [
      inset(picked.mark, 14, 14, 34, 26) + text(58, 24, picked.title, { fill: ink }) + text(width / 2 + 10, 24, picked.state, { fill: dim }) + text(58, 41, picked.line, { fill: dim, size: 12 }) + tools(picked.tools, width - 12, 27),
      list(58, 54, 210, [['Open in', '›'], ['Move to folder', '›'], ['Rename'], [''], ['Copy session ID'], ['Nest under', '›', { isOn: true }], ['Fork'], ['Send findings to', '›'], [''], ['Archive'], ['Delete', '›', { fill: red }]]),
      list(276, 54, 340, ROWS.filter(r => !r.isKid && r !== picked).map(r => [r.title, r.line.split(' | ')[0]])),
    ].join('\n')),
  )
  save(
    `bar-small-${theme}`,
    frame(width, 48, 'The collapsed bar with three made-up sessions', [
      ...ROWS.filter(r => !r.isKid).slice(0, 3).map((r, i) => (r.alert ? ring(r.alert === 'last', 8 + i * 226, 5, 222, 38) : '') + inset(r.mark, 14 + i * 226, 11, 34, 26) + text(54 + i * 226, 29, r.title, { fill: ink })),
      text(width - 88, 29, `+${ROWS.length - 3} more`, { fill: dim, size: 13.5, anchor: 'end' }),
      tools([CLOCK_DOT, COG], width - 12, 24),
    ].join('\n')),
  )
}

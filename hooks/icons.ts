// An image cannot take the theme's colors: this gray reads on light and dark.
const GRAY = '#808080'
const svg = (size: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="-8 -8 16 16">${body}</svg>`
const TEETH = [0, 45, 90, 135, 180, 225, 270, 315].map(a => `<path d="M0-5.4V-6.9" stroke-width="2.4" transform="rotate(${a})"/>`).join('')
export const COG = svg(18, `<g fill="none" stroke="${GRAY}" stroke-width="1.5" stroke-linecap="round"><circle r="5"/><circle r="1.9"/>${TEETH}</g>`)
export const ON = svg(16, '<rect x="-7" y="-7" width="14" height="14" rx="3.5" fill="#d97757"/><path d="M-3.4 .2-1 2.7 3.6-2.6" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>')
export const OFF = svg(16, `<rect x="-6.3" y="-6.3" width="12.6" height="12.6" rx="3" fill="none" stroke="${GRAY}" stroke-width="1.4"/>`)

const glyph = (path: string) => svg(18, `<path d="${path}" fill="${GRAY}" stroke="${GRAY}" stroke-width="1.2" stroke-linejoin="round"/>`)
export const PAUSE = glyph('M-4-4.8H-2V4.8H-4ZM2-4.8H4V4.8H2Z')
export const PLAY = glyph('M-3.2-5 5 0-3.2 5Z')
export const STOP = glyph('M-4-4H4V4H-4Z')
export const CROSS = svg(18, `<path d="M-3.8-3.8 3.8 3.8M3.8-3.8-3.8 3.8" stroke="${GRAY}" stroke-width="1.7" stroke-linecap="round"/>`)
const clock = `<g fill="none" stroke="${GRAY}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle r="5.8"/><path d="M0-3.2V0L2.3 1.6"/></g>`
export const CLOCK = svg(18, clock)
// With something on the list. The mask keeps a little room around the dot, whatever is behind it.
export const CLOCK_DOT = svg(18, `<mask id="m"><path d="M-8-8H8V8H-8Z" fill="#fff"/><circle cx="4.9" cy="-4.9" r="4"/></mask><g mask="url(#m)">${clock}</g><circle cx="4.9" cy="-4.9" r="2.7" fill="#d97757"/>`)

// Chrome's logo: three colored thirds around a blue dot.
const third = (color: string, angle: number) => `<path d="M0 0L-6.06-3.5A7 7 0 0 1 6.06-3.5Z" fill="${color}" transform="rotate(${angle})"/>`
export const CHROME_LOGO = svg(14, `${third('#ea4335', 0)}${third('#fbbc04', 120)}${third('#34a853', 240)}<circle r="3.5" fill="#fff"/><circle r="2.7" fill="#4285f4"/>`)

const chevron = (path: string) => svg(14, `<path d="${path}" fill="none" stroke="${GRAY}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>`)
export const DOWN = chevron('M-4-2 0 2 4-2')
export const RIGHT = chevron('M-2-4 2 0-2 4')
export const swatch = (color: string) => svg(14, `<circle r="5.5" fill="${color}"/>`)
export const PLUS = svg(14, `<path d="M-5 0H5M0-5V5" stroke="${GRAY}" stroke-width="1.4" stroke-linecap="round"/>`)
export const LINK = svg(14, `<path d="M-1-5.5H-4A1.5 1.5 0 0 0-5.5-4V4A1.5 1.5 0 0 0-4 5.5H4A1.5 1.5 0 0 0 5.5 4V1M2-5.5H5.5V-2M5.2-5.2-.5 .5" fill="none" stroke="${GRAY}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>`)
// Behind a whole row. The app makes these as wide and high as the box they are in, so all sizes in them are parts of that. The
// corners are those of the app's round boxes: 12 pixels, as measured.
// `glow` goes up and down like a light on a dimmer. In `circle` a line goes round along the edge. The last alert is the brightest
// and the fastest.
const behind = (css: string, still: string, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg"><style>${css}@media(prefers-reduced-motion:reduce){*{animation:none!important}${still}}</style>${body}</svg>`
export const glow = (color: string, isLast: boolean, isStill: boolean) =>
  behind(
    `rect{opacity:${isLast ? 0.2 : 0.1}${isStill ? '' : `;animation:dim ${isLast ? 1.6 : 3.2}s ease-in-out infinite alternate`}}@keyframes dim{from{opacity:.04}to{opacity:${isLast ? 0.26 : 0.15}}}`,
    '',
    `<rect width="100%" height="100%" rx="12" fill="${color}"/>`,
  )
export const circle = (color: string, isLast: boolean, isStill: boolean) =>
  behind(
    `rect{x:1px;y:1px;width:calc(100% - 2px);height:calc(100% - 2px);rx:11px;fill:none;stroke:${color};stroke-width:2px}.all{opacity:.25}.run{opacity:${isLast ? 1 : 0.55}${isStill ? '' : `;stroke-linecap:round;stroke-dasharray:22 78;animation:run ${isLast ? 3.5 : 8}s linear infinite`}}@keyframes run{to{stroke-dashoffset:-100}}`,
    '.run{stroke-dasharray:none}',
    '<rect class="all"/><rect class="run" pathLength="100"/>',
  )

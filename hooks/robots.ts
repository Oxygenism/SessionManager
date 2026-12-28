// What a robot stands for.
export type RobotKind = 'permission' | 'ask' | 'done' | 'paused' | 'stuck'

// The robots the dots turn into, in blocks of a grid of 26 by 20.
const ORANGE = '#d97757', GRAY = '#8b8983', PALE = '#b3968b', DARK = '#2b1d18', ASK = '#ff8a00', GREEN = '#3f9e63'
const INTRO = 1.1
const box = (x: number, y: number, w: number, h: number, fill = ORANGE, more = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${more}/>`
// Holds each pose until the next one, like the frames of a sprite.
const frames = (name: string, poses: Record<number, string>) => `@keyframes ${name}{${Object.entries(poses).map(([at, css]) => `${at}%{${css};animation-timing-function:step-end}`).join('')}}`
const smooth = (name: string, poses: Record<string, string>) => `@keyframes ${name}{${Object.entries(poses).map(([at, css]) => `${at.split(',').map(p => `${p}%`).join()}{${css}}`).join('')}}`
const move = (x: number, y: number) => `transform:translate(${x}px,${y}px)`

const DOTS: Record<3 | 4, [number, number, number][]> = {
  3: [[3.2, 10, 1.75], [9.9, 10.1, 1.25], [16.7, 10, 1.7]],
  4: [[5.2, 5.4, 1.9], [15, 5, 1.9], [5.2, 15.2, 1.9], [15, 14.8, 1.9]],
}

// What is different per state: the resting pose, the marks beside it, and the loop.
type State = {
  kind: RobotKind
  label: string
  // How long one round of its loop takes, in seconds.
  loop: number
  css: (delay: number) => string
  // What is drawn beside it, or behind it with `isBehind`.
  mark: string
  isBehind?: boolean
  // Sits or lies: no legs under it.
  isDown?: boolean
  // Higher than that, for one that floats, and what is on the ground below it.
  lift?: number
  under?: string
  lap?: boolean
  eyes?: string
  skin?: string
  hand?: boolean
  droop?: boolean
}
const STATES = {
  // Jumps up and down: it can't go on without a yes.
  jump: {
    loop: 1.5,
    kind: 'permission',
    label: 'Robot jumping, exclamation mark',
    mark: `<g class="mark">${box(21, 2, 3, 6, ASK)}${box(21, 9.5, 3, 2.5, ASK)}</g>`,
    css: (d: number) => `
      .all{animation:hop 1.5s ${d}s infinite}.squash{animation:squash 1.5s ${d}s infinite}.arms{animation:up 1.5s ${d}s infinite}.mark{animation:bang 1.5s ${d}s infinite}
      ${frames('hop', { 0: move(0, 0), 8: move(0, -3), 14: move(0, -6), 20: move(0, -7), 30: move(0, -6), 36: move(0, -3), 42: move(0, 0), 50: move(0, -3), 56: move(0, -5), 66: move(0, -3), 72: move(0, 0), 100: move(0, 0) })}
      ${frames('squash', { 0: 'transform:scale(1.08,.8)', 8: 'transform:none', 42: 'transform:scale(1.08,.8)', 50: 'transform:none', 72: 'transform:scale(1.08,.8)', 80: 'transform:none', 100: 'transform:none' })}
      ${frames('up', { 0: move(0, 0), 8: move(0, -2), 42: move(0, 1), 50: move(0, -2), 72: move(0, 0), 100: move(0, 0) })}
      ${frames('bang', { 0: move(0, 0), 14: move(0, -1), 36: move(0, 0), 52: move(0, -1), 70: move(0, 0), 100: move(0, 0) })}`,
  },
  // Sways from side to side: it wants to know something.
  sway: {
    loop: 2,
    kind: 'ask',
    label: 'Robot swaying, question mark',
    mark: `<g class="mark">${box(19, 2, 4, 2, ASK)}${box(22, 3, 2, 4, ASK)}${box(20.5, 6, 2, 3, ASK)}${box(20.5, 10, 2, 2, ASK)}</g>`,
    css: (d: number) => `
      .squash{animation:sway 2s ${d}s infinite}.eyes{animation:look 2s ${d}s infinite}.mark{transform-origin:21px 12px;animation:tilt 2s ${d}s infinite}
      ${frames('sway', { 0: 'transform:none', 10: 'transform:skewX(-5deg)', 20: 'transform:skewX(-10deg)', 38: 'transform:skewX(-5deg)', 48: 'transform:none', 58: 'transform:skewX(5deg)', 68: 'transform:skewX(10deg)', 86: 'transform:skewX(5deg)', 96: 'transform:none', 100: 'transform:none' })}
      ${frames('look', { 0: move(0, 0), 10: move(1, 0), 48: move(0, 0), 58: move(-1, 0), 96: move(0, 0), 100: move(0, 0) })}
      ${frames('tilt', { 0: 'transform:none', 10: 'transform:rotate(6deg)', 20: 'transform:rotate(11deg)', 38: 'transform:rotate(6deg)', 48: 'transform:none', 58: 'transform:rotate(-6deg)', 68: 'transform:rotate(-11deg)', 86: 'transform:rotate(-6deg)', 96: 'transform:none', 100: 'transform:none' })}`,
  },
  // Flat on the floor, asleep.
  nap: {
    loop: 3,
    kind: 'done',
    label: 'Robot asleep on the floor',
    isDown: true,
    eyes: box(4.5, 13, 3, 1, DARK) + box(10.5, 13, 3, 1, DARK),
    mark: [[17.5, 8, 3], [20.5, 4, 4]].map(([x, y, s], i) => `<path class="z z${i}" d="M${x} ${y}h${s}l-${s} ${s}h${s}" fill="none" stroke="${GREEN}" stroke-width="1.2"/>`).join(''),
    css: (d: number) => `
      .squash{animation:breathe 3s ${d}s infinite}.z{animation:drift 3s ${d}s infinite backwards}.z1{animation-delay:${d + 0.7}s}
      ${frames('breathe', { 0: 'transform:none', 20: 'transform:scale(1.02,1.05)', 35: 'transform:scale(1.03,1.1)', 60: 'transform:scale(1.02,1.05)', 75: 'transform:none', 100: 'transform:none' })}
      ${frames('drift', { 0: `opacity:0;${move(-1, 3)}`, 10: `opacity:1;${move(-1, 2)}`, 25: `opacity:1;${move(0, 1)}`, 45: `opacity:1;${move(0, 0)}`, 65: `opacity:.6;${move(1, -1)}`, 78: `opacity:0;${move(1, -2)}`, 100: 'opacity:0' })}`,
  },
  // Lifts an arm and waves: over here!
  wave: {
    loop: 1.6,
    kind: 'permission',
    hand: true,
    label: 'Robot waving, exclamation mark',
    mark: `<g class="mark">${box(21, 2, 3, 6, ASK)}${box(21, 9.5, 3, 2.5, ASK)}</g>`,
    css: (d: number) => `
      .ar{animation:raise 1.6s ${d}s infinite}.hand{animation:wave 1.6s ${d}s infinite}.squash{animation:bob 1.6s ${d}s infinite}.mark{animation:bang 1.6s ${d}s infinite}
      ${frames('raise', { 0: move(0, 0), 8: move(0, -2), 16: move(0, -4), 66: move(0, -2), 74: move(0, 0), 100: move(0, 0) })}
      ${frames('wave', { 0: 'opacity:0', 16: `opacity:1;${move(1, 0)}`, 26: `opacity:1;${move(-0.5, 0)}`, 36: `opacity:1;${move(1, 0)}`, 46: `opacity:1;${move(-0.5, 0)}`, 56: `opacity:1;${move(1, 0)}`, 66: 'opacity:0', 100: 'opacity:0' })}
      ${frames('bob', { 0: 'transform:none', 16: 'transform:scale(1,1.06)', 66: 'transform:none', 74: 'transform:scale(1.04,.94)', 82: 'transform:none', 100: 'transform:none' })}
      ${frames('bang', { 0: move(0, 0), 16: move(0, -1), 36: move(0, 0), 56: move(0, -1), 74: move(0, 0), 100: move(0, 0) })}`,
  },
  // Rattles like an alarm clock, in short bursts.
  alarm: {
    loop: 1.8,
    kind: 'permission',
    label: 'Robot rattling like an alarm, exclamation mark',
    mark: `<g class="mark">${box(21, 2, 3, 6, ASK)}${box(21, 9.5, 3, 2.5, ASK)}</g>`,
    css: (d: number) => `
      .all{animation:rattle 1.8s ${d}s infinite}.arms{animation:flap 1.8s ${d}s infinite}.mark{transform-box:fill-box;transform-origin:50% 50%;animation:ring 1.8s ${d}s infinite}
      ${frames('rattle', { 0: move(0, 0), ...Object.fromEntries([4, 8, 12, 16, 20, 24, 28, 32, 36, 40].map((p, k) => [p, move(k % 2 ? 0 : 1, k % 4 === 1 ? -1 : 0)])), 44: move(0, 0), 100: move(0, 0) })}
      ${frames('flap', { 0: move(0, 0), 4: move(0, -3), 12: move(0, -1), 20: move(0, -3), 28: move(0, -1), 36: move(0, -3), 44: move(0, 0), 100: move(0, 0) })}
      ${frames('ring', { 0: 'transform:none', 4: 'transform:scale(1.15)', 12: 'transform:scale(.9)', 20: 'transform:scale(1.15)', 28: 'transform:scale(.9)', 36: 'transform:scale(1.15)', 44: 'transform:none', 100: 'transform:none' })}`,
  },
  // Looks left, right and up, and there its question bounces.
  search: {
    loop: 3.2,
    kind: 'ask',
    label: 'Robot looking around, question mark',
    mark: `<g class="mark">${box(19, 2, 4, 2, ASK)}${box(22, 3, 2, 4, ASK)}${box(20.5, 6, 2, 3, ASK)}${box(20.5, 10, 2, 2, ASK)}</g>`,
    css: (d: number) => `
      .eyes{animation:seek 3.2s ${d}s infinite}.all{animation:lean 3.2s ${d}s infinite}.mark{transform-box:fill-box;transform-origin:50% 100%;animation:idea 3.2s ${d}s infinite}
      ${frames('seek', { 0: move(0, 0), 8: move(-1, 0), 28: move(0, 0), 34: move(1, 0), 54: move(1, -1), 60: move(1, -1), 90: move(0, 0), 100: move(0, 0) })}
      ${frames('lean', { 0: move(0, 0), 12: move(-1, 0), 28: move(0, 0), 38: move(1, 0), 54: move(0, 0), 60: move(0, -2), 64: move(0, 0), 100: move(0, 0) })}
      ${frames('idea', { 0: 'transform:none', 56: 'transform:scale(.9)', 60: 'transform:scale(1.15)', 66: 'transform:none', 100: 'transform:none' })}`,
  },
  // Sits and bounces its question on its head.
  juggle: {
    loop: 1.2,
    kind: 'ask',
    label: 'Robot bouncing a question mark on its head',
    isDown: true,
    mark: `<g class="mark">${box(7, 4, 4, 1.5, ASK)}${box(9.5, 5, 1.5, 2, ASK)}${box(8, 6.5, 2, 2, ASK)}${box(8, 9.5, 2, 1.5, ASK)}</g>`,
    css: (d: number) => `
      .mark{animation:toss 1.2s ${d}s infinite}.squash{animation:nudge 1.2s ${d}s infinite}.eyes{animation:follow 1.2s ${d}s infinite}.arms{animation:lift 1.2s ${d}s infinite}
      ${frames('toss', { 0: move(0, 0), 10: move(0, -2), 20: move(0, -3), 32: move(0, -4), 52: move(0, -3), 62: move(0, -2), 72: move(0, 0), 82: move(0, 1), 92: move(0, 0), 100: move(0, 0) })}
      ${frames('nudge', { 0: 'transform:none', 72: 'transform:scale(1.02,.96)', 82: 'transform:scale(1.05,.88)', 92: 'transform:none', 100: 'transform:none' })}
      ${frames('follow', { 0: move(0, 0), 20: move(0, -1), 62: move(0, 0), 100: move(0, 0) })}
      ${frames('lift', { 0: move(0, 0), 10: move(0, -1), 32: move(0, -2), 62: move(0, -1), 72: move(0, 0), 100: move(0, 0) })}`,
  },
  // Its own little dance: step, step, kick, with music.
  dance: {
    loop: 1.6,
    kind: 'done',
    label: 'Robot dancing to music',
    mark: ([[20, 3], [22.5, 8]] as [number, number][]).map(([x, y], k) => `<g class="note n${k}">${box(x, y, 1, 4, GREEN)}${box(x, y, 2, 1, GREEN)}${box(x - 1, y + 3, 2, 1.5, GREEN)}</g>`).join(''),
    css: (d: number) => `
      .all{animation:step 1.6s ${d}s infinite}.squash{animation:groove 1.6s ${d}s infinite}.al{animation:left 1.6s ${d}s infinite}.ar{animation:right 1.6s ${d}s infinite}
      .k0,.k1{animation:kickl 1.6s ${d}s infinite}.k2,.k3{animation:kickr 1.6s ${d}s infinite}.eyes{animation:look 1.6s ${d}s infinite}.note{animation:sing 1.6s ${d}s infinite}.n1{animation-delay:${d - 0.8}s}
      ${frames('step', { 0: move(0, 0), 12: move(1, -1), 25: move(2, 0), 37: move(2, -1), 50: move(2, 0), 62: move(1, -1), 75: move(0, 0), 87: move(0, -1), 100: move(0, 0) })}
      ${frames('groove', { 0: 'transform:skewX(6deg)', 12: 'transform:none', 25: 'transform:skewX(-6deg)', 37: 'transform:scale(1.04,.92)', 50: 'transform:skewX(-6deg)', 62: 'transform:none', 75: 'transform:skewX(6deg)', 87: 'transform:scale(1.04,.92)', 100: 'transform:skewX(6deg)' })}
      ${frames('left', { 0: move(0, -3), 12: move(0, -1), 25: move(0, 1), 62: move(0, -1), 75: move(0, -3), 100: move(0, -3) })}
      ${frames('right', { 0: move(0, 1), 12: move(0, -1), 25: move(0, -3), 62: move(0, -1), 75: move(0, 1), 100: move(0, 1) })}
      ${frames('kickl', { 0: move(0, 0), 25: move(-1, -1), 37: move(0, 0), 50: move(-1, -1), 62: move(0, 0), 100: move(0, 0) })}
      ${frames('kickr', { 0: move(1, -1), 12: move(0, 0), 75: move(1, -1), 87: move(0, 0), 100: move(1, -1) })}
      ${frames('look', { 0: move(-1, 0), 12: move(0, 0), 25: move(1, 0), 62: move(0, 0), 75: move(-1, 0), 100: move(-1, 0) })}
      ${frames('sing', { 0: `opacity:.4;${move(-1, 2)}`, 12: `opacity:1;${move(0, 1)}`, 30: `opacity:1;${move(0, 0)}`, 50: `opacity:1;${move(1, -1)}`, 65: `opacity:.4;${move(0, -2)}`, 78: 'opacity:0', 100: 'opacity:0' })}`,
  },
  // Cheers with both arms up while confetti comes down behind it.
  party: {
    loop: 2.4,
    kind: 'done',
    label: 'Robot cheering under confetti',
    isBehind: true,
    mark: ([[1, 1, GREEN], [6, 4, '#5aa9e6'], [12, 1, ASK], [18, 5, GREEN], [21, 2, '#e4b43c'], [23, 8, '#5aa9e6']] as [number, number, string][]).map(([x, y, c], k) => `<g class="bit b${k}">${box(x, y, 1.5, 1.5, c)}</g>`).join(''),
    css: (d: number) => `
      .all{animation:cheer 1.2s ${d}s infinite}.arms{animation:hands 1.2s ${d}s infinite}.squash{animation:squash 1.2s ${d}s infinite}.bit{animation:fall 2.4s ${d}s infinite}${[0, 1.3, 0.6, 1.8, 1, 0.3].map((t, k) => `.b${k}{animation-delay:${(d - t).toFixed(1)}s}`).join('')}
      ${frames('cheer', { 0: move(0, 0), 12: move(0, -2), 22: move(0, -3), 34: move(0, -2), 44: move(0, 0), 100: move(0, 0) })}
      ${frames('hands', { 0: move(0, -2), 12: move(0, -4), 44: move(0, -3), 60: move(0, -4), 76: move(0, -3), 90: move(0, -2), 100: move(0, -2) })}
      ${frames('squash', { 0: 'transform:scale(1.05,.88)', 12: 'transform:none', 44: 'transform:scale(1.05,.88)', 54: 'transform:none', 90: 'transform:scale(1.05,.88)', 100: 'transform:scale(1.05,.88)' })}
      ${frames('fall', { 0: `opacity:0;${move(0, -3)}`, 8: `opacity:1;${move(0, -2)}`, 20: `opacity:1;${move(1, 1)}`, 34: `opacity:1;${move(0, 4)}`, 48: `opacity:1;${move(-1, 7)}`, 62: `opacity:1;${move(0, 10)}`, 76: 'opacity:0', 100: 'opacity:0' })}`,
  },
  // Sits down with something hot.
  coffee: {
    loop: 4.8,
    kind: 'done',
    label: 'Robot having a coffee',
    isDown: true,
    mark: `<g class="cup">${box(18, 13, 5, 5, '#6fbf8f')}${box(23, 14, 1.5, 1, '#6fbf8f')}${box(24, 15, 1, 1, '#6fbf8f')}${box(23, 16, 1.5, 1, '#6fbf8f')}${box(19, 13, 3, 1, '#5b3a29')}</g><g class="steam">${box(19, 9, 1, 2, GRAY)}${box(20, 7, 1, 2, GRAY)}${box(22, 10, 1, 2, GRAY)}${box(21, 8, 1, 2, GRAY)}</g>`,
    css: (d: number) => `
      .steam{animation:steam 1.6s ${d}s infinite}.cup,.ar{animation:sip 4.8s ${d}s infinite}.eyes{transform-box:fill-box;transform-origin:50% 60%;animation:enjoy 4.8s ${d}s infinite}
      ${frames('steam', { 0: `opacity:.35;${move(0, 1)}`, 25: `opacity:.7;${move(0, 0)}`, 50: `opacity:.7;${move(1, -1)}`, 75: `opacity:.3;${move(0, -2)}`, 100: `opacity:.35;${move(0, 1)}` })}
      ${frames('sip', { 0: move(0, 0), 46: move(-1, -1), 50: move(-2, -2), 72: move(-1, -1), 76: move(0, 0), 100: move(0, 0) })}
      ${frames('enjoy', { 0: 'transform:none', 18: 'transform:scaleY(.4)', 21: 'transform:none', 50: 'transform:scaleY(.4)', 72: 'transform:none', 100: 'transform:none' })}`,
  },
  // Stopped where it stood.
  frozen: {
    loop: 4.8,
    kind: 'paused',
    label: 'Robot standing still, pause sign',
    skin: PALE,
    mark: `<g class="mark">${box(20, 3, 2, 7, GRAY)}${box(23, 3, 2, 7, GRAY)}</g>`,
    css: (d: number) => `
      .mark{animation:blink 2.4s ${d}s infinite}.eyes{transform-box:fill-box;transform-origin:50% 50%;animation:wink 4.8s ${d}s infinite}
      ${frames('blink', { 0: 'opacity:1', 55: 'opacity:.3', 95: 'opacity:1', 100: 'opacity:1' })}
      ${frames('wink', { 0: 'transform:none', 60: 'transform:scaleY(.4)', 64: 'transform:none', 100: 'transform:none' })}`,
  },
  // Floats with its eyes closed until it may go on.
  zen: {
    loop: 4,
    kind: 'paused',
    label: 'Robot meditating in the air, pause sign',
    isDown: true,
    skin: PALE,
    eyes: box(4.5, 12, 3, 1, DARK) + box(10.5, 12, 3, 1, DARK),
    under: `<g class="shadow">${box(4, 18.5, 10, 1, GRAY, 'opacity=".45"')}</g>`,
    lift: -4,
    lap: true,
    mark: `<g class="mark">${box(20, 3, 2, 7, GRAY)}${box(23, 3, 2, 7, GRAY)}</g>`,
    css: (d: number) => `
      .all{animation:float 4s ${d}s infinite}.shadow{transform-box:fill-box;transform-origin:50% 50%;animation:shade 4s ${d}s infinite}
      ${frames('float', { 0: move(0, 0), 15: move(0, -1), 35: move(0, -2), 60: move(0, -1), 80: move(0, 0), 100: move(0, 0) })}
      ${frames('shade', { 0: 'transform:none', 15: 'transform:scaleX(.85)', 35: 'transform:scaleX(.7)', 60: 'transform:scaleX(.85)', 80: 'transform:none', 100: 'transform:none' })}`,
  },
  // Switched off: it hangs forward, and only a small light still blinks.
  off: {
    loop: 5.2,
    kind: 'paused',
    label: 'Robot switched off, pause sign',
    skin: PALE,
    droop: true,
    eyes: box(5, 13, 1, 1, '#7a625a') + box(12, 13, 1, 1, '#7a625a'),
    mark: `<g class="mark">${box(20, 3, 2, 7, GRAY)}${box(23, 3, 2, 7, GRAY)}</g><g class="light">${box(8, 16, 2, 1, '#ffd98a')}</g>`,
    css: (d: number) => `
      .light{animation:pulse 2.6s ${d}s infinite}.squash{animation:sag 5.2s ${d}s infinite}
      ${frames('pulse', { 0: 'opacity:1', 20: 'opacity:.15', 100: 'opacity:.15' })}
      ${frames('sag', { 0: 'transform:scale(1.03,.9)', 40: 'transform:scale(1.04,.87)', 80: 'transform:scale(1.03,.9)', 100: 'transform:scale(1.03,.9)' })}`,
  },
  // Taps its foot next to an hourglass: this step takes long.
  tap: {
    loop: 4,
    kind: 'stuck',
    label: 'Robot waiting next to an hourglass',
    mark: `<g class="glass">${box(18, 3, 6, 1, '#8a6a4a')}${box(18, 11, 6, 1, '#8a6a4a')}${box(19, 4, 4, 2, '#cfd6da')}${box(20, 6, 2, 3, '#cfd6da')}${box(19, 9, 4, 2, '#cfd6da')}<g class="s0">${box(19, 5, 4, 1, ASK)}${box(20, 6, 2, 1, ASK)}</g><g class="s1">${box(20, 6, 2, 1, ASK)}${box(20, 10, 2, 1, ASK)}</g><g class="s2">${box(19, 10, 4, 1, ASK)}${box(20, 9, 2, 1, ASK)}</g></g>`,
    css: (d: number) => `
      .glass{transform-box:fill-box;transform-origin:50% 50%;animation:turn 4s ${d}s infinite}.s1,.s2{opacity:0}.s0{animation:one 4s ${d}s infinite}.s1{animation:two 4s ${d}s infinite}.s2{animation:three 4s ${d}s infinite}.k3{animation:foot 4s ${d}s infinite}.eyes{animation:peek 4s ${d}s infinite}
      ${frames('one', { 0: 'opacity:1', 28: 'opacity:0', 100: 'opacity:1' })}${frames('two', { 0: 'opacity:0', 28: 'opacity:1', 56: 'opacity:0', 100: 'opacity:0' })}${frames('three', { 0: 'opacity:0', 56: 'opacity:1', 100: 'opacity:0' })}
      ${smooth('turn', { '0,86': 'transform:none', '98,100': 'transform:rotate(180deg)' })}
      ${frames('foot', { 0: move(0, 0), 8: move(0, -1), 14: move(0, 0), 20: move(0, -1), 26: move(0, 0), 32: move(0, -1), 38: move(0, 0), 60: move(0, -1), 66: move(0, 0), 72: move(0, -1), 78: move(0, 0), 100: move(0, 0) })}
      ${frames('peek', { 0: move(1, 0), 44: move(0, 0), 56: move(1, 0), 100: move(1, 0) })}`,
  },
} satisfies Record<string, State>

export type Robot = keyof typeof STATES
export const ROBOTS = Object.keys(STATES) as Robot[]
export const robotsOf = (kind: RobotKind) => ROBOTS.filter(name => STATES[name].kind === kind)
export const labelOf = (name: Robot) => STATES[name].label

// How long the change from the dots takes, and then the first rounds: where the loop is back at its first frame, the
// drawing without the change can take over unseen.
const introOf = (s: State) => INTRO + (s.isDown ? 0.35 : 0)
export function changeTime(name: Robot): number {
  const s: State = STATES[name]
  return Math.round((introOf(s) + Math.ceil(2 / s.loop) * s.loop) * 1000)
}

const drawn = new Map<string, string>()
function once(key: string, make: () => string): string {
  const known = drawn.get(key) ?? make()
  drawn.set(key, known)
  return known
}
export const robot = (name: Robot, from: 0 | 3 | 4, isStill: boolean) => once(`${name} ${from} ${isStill}`, () => draw(STATES[name], isStill ? 0 : from, isStill))
// The other way round: the robot turns back into three dots, which then wait for what the session does.
export const dotsAgain = (name: Robot) => once(`${name} back`, () => draw(STATES[name], 3, false, true))
export const BACK_TIME = 1500

const HOP = `.hop{animation:hop 1.2s ${BACK_TIME / 1000}s infinite}.h1{animation-delay:${BACK_TIME / 1000 + 0.15}s}.h2{animation-delay:${BACK_TIME / 1000 + 0.3}s}${smooth('hop', { '0,40,100': 'transform:none', 20: move(0, -2.5) })}`

function draw(s: State, from: 0 | 3 | 4, isStill: boolean, isBack = false): string {
  // Played backwards, what came last goes first.
  const play = (name: string, length: number, start = 0) => `animation:${name} ${length}s ${isBack ? `${Math.max(0, BACK_TIME / 1000 - start - length).toFixed(2)}s reverse` : `${start.toFixed(2)}s`} both`
  // The dots run together, become a block, and that grows arms, legs and eyes.
  const intro = !from ? '' : `
    .dot{${play('gather', INTRO)}}${DOTS[from].map(([x, y], i) => `.d${i}{--x:${(9 - x).toFixed(1)}px;--y:${(14 - y).toFixed(1)}px}`).join('')}
    ${smooth('gather', { 0: 'opacity:1;transform:none', 12: 'opacity:1;transform:scale(1.25)', 40: 'opacity:1;transform:translate(var(--x),var(--y)) scale(1.9)', '41,100': 'opacity:0;transform:translate(var(--x),var(--y)) scale(1.9)' })}
    .body{${play('grow', INTRO)}}${smooth('grow', { '0,38': 'opacity:0;transform:scale(.3,.4)', 40: 'opacity:1;transform:scale(.45,.7)', 55: 'opacity:1;transform:scale(1.12,.8)', 66: 'opacity:1;transform:scale(.95,1.1)', '76,100': 'opacity:1;transform:none' })}
    .arm{${play('reach', INTRO)}}${smooth('reach', { '0,60': 'transform:scaleX(0)', 74: 'transform:scaleX(1.3)', '82,100': 'transform:none' })}
    .wake{${play('open', INTRO)}}${smooth('open', { '0,72': 'transform:scaleY(0)', '82,100': 'transform:none' })}
    .legs{${play('stand', INTRO)}}${smooth('stand', { '0,56': 'transform:scaleY(0)', '72,100': 'transform:none' })}
    ${s.skin ? `.skin{${play('pale', 0.4, INTRO)}}${smooth('pale', { 0: `fill:${ORANGE}`, 100: `fill:${s.skin}` })}` : ''}
    .marks{${play('show', 0.3, INTRO)}}${smooth('show', { 0: 'opacity:0;transform:scale(.2)', 70: 'opacity:1;transform:scale(1.2)', 100: 'opacity:1;transform:none' })}
    ${s.isDown ? `.down{${play('lie', 0.35, INTRO)}}${smooth('lie', { 0: move(0, -2 - (s.lift ?? 0)), 60: move(0, 0.6), 100: move(0, 0) })}` : ''}
    ${s.isDown || s.eyes ? `.up{${play('gone', 0.1, INTRO + 0.1)}}.set{${play('come', 0.1, INTRO + 0.1)}}${smooth('gone', { 0: 'opacity:1', 100: 'opacity:0' })}${smooth('come', { 0: 'opacity:0', 100: 'opacity:1' })}` : ''}`
  const skin = (x: number, y: number, w: number, h: number) => box(x, y, w, h, s.skin, s.skin ? 'class="skin"' : '')
  const open = box(5, 11, 1, 2, DARK) + box(12, 11, 1, 2, DARK)
  const legs = `<g class="legs">${[4, 6, 11, 13].map((x, k) => `<g class="k${k}">${skin(x, 17, 1, 2)}</g>`).join('')}</g>`
  // Whoever needs the person goes on. The others come to rest after a minute: a list full of them would draw all day.
  const loop = isBack ? HOP : s.css(from ? introOf(s) : 0).replaceAll('infinite', s.kind !== 'permission' && s.kind !== 'ask' ? String(Math.ceil(60 / s.loop)) : 'infinite')
  const css = `
    .all,.squash,.body,.legs,.arm,.wake,.marks,.dot,.z{transform-box:fill-box}.squash,.body{transform-origin:50% 100%}${s.droop ? '.squash{transform:scale(1.03,.9)}' : ''}.legs{transform-origin:50% 0}.arm.l{transform-origin:100% 50%}.arm.r{transform-origin:0 50%}.wake,.marks,.dot{transform-origin:50% 50%}
    .dot,.up{opacity:0}
    ${isStill ? '' : `${intro}${loop}
    @media(prefers-reduced-motion:reduce){*{animation:none!important}}`}`
  // On the floor there are no legs under it, so everything sits two units lower. `lift` is for one that floats.
  const y = s.isDown ? 2 + (s.lift ?? 0) : 0
  const marks = `<g class="marks" shape-rendering="${s === STATES.nap ? 'auto' : 'crispEdges'}">${s.mark}</g>`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="34" height="26" viewBox="0 0 26 20" shape-rendering="crispEdges"><style>${css.replace(/\s+/g, ' ')}</style>
${from ? `<g shape-rendering="auto">${DOTS[from].map(([x, cy, r], i) => `<g class="hop h${i}"><circle class="dot d${i}" cx="${x}" cy="${cy}" r="${r}" fill="${ORANGE}"/></g>`).join('')}</g>` : ''}
${s.isBehind ? marks : ''}${s.under ? `<g class="marks">${s.under}</g>` : ''}<g class="all"><g transform="translate(0 ${y})"><g class="down">${s.isDown ? (from ? `<g class="up">${legs}</g>` : '') : legs}
<g class="squash"><g class="body"><g class="arms"><g class="arm l"><g class="al">${skin(1, 13, 2, 2)}</g></g><g class="arm r"><g class="ar">${skin(15, 13, 2, 2)}${s.hand ? `<g class="hand" opacity="0">${skin(15, 11, 2, 2)}</g>` : ''}</g></g></g>${skin(3, 9, 12, 8)}${s.lap ? `<g class="set">${box(2, 16, 6, 2, '#9c8076')}${box(10, 16, 6, 2, '#9c8076')}</g>` : ''}
<g class="eyes"><g class="wake">${s.eyes ? `<g class="up">${open}</g><g class="set">${s.eyes}</g>` : open}</g></g></g></g></g></g></g>
${s.isBehind ? '' : marks}</svg>`
}

// How a robot leaves the bar, and how long that takes.
export const EXIT_TIME = { close: 1000, later: 1300 }
export type Exit = keyof typeof EXIT_TIME
const BOX = '#c49a6c', FOLD = '#a97f52'
const PIECES = [[4, 10], [8, 9], [13, 10], [3, 14], [9, 13], [14, 14], [6, 17], [12, 17]] as const
const EXITS: Record<Exit, { css: string; behind: string; front: string; hand: string }> = {
  // Waves, and falls apart.
  close: {
    hand: `<g class="hand">${box(15, 11, 2, 2)}</g>`,
    behind: '',
    front: PIECES.map(([x, y], i) => `<g class="bit p${i}">${box(x, y, 2, 2)}</g>`).join(''),
    css: `
      .all{animation:pop 1s both}.ar{animation:raise 1s both}.hand{animation:wave 1s both}.bit{animation:burst 1s both}
      ${PIECES.map(([x, y], i) => `.p${i}{--x:${((x - 8) * 0.9).toFixed(1)}px;--y:${((y - 15) * 0.9).toFixed(1)}px}`).join('')}
      ${frames('raise', { 0: move(0, 0), 6: move(0, -2), 12: move(0, -4), 100: move(0, -4) })}
      ${frames('wave', { 0: 'opacity:0', 12: `opacity:1;${move(1, 0)}`, 22: `opacity:1;${move(-0.5, 0)}`, 32: `opacity:1;${move(1, 0)}`, 42: `opacity:1;${move(-0.5, 0)}`, 100: `opacity:1;${move(-0.5, 0)}` })}
      ${smooth('pop', { '0,46': 'opacity:1;transform:none', 54: 'opacity:1;transform:scale(1.08,.84)', 62: 'opacity:1;transform:scale(1.04,1.08)', '62.1,100': 'opacity:0;transform:none' })}
      ${smooth('burst', { '0,62': 'opacity:0;transform:none', 62.1: 'opacity:1;transform:none', 80: 'opacity:1;transform:translate(var(--x),var(--y))', 100: 'opacity:0;transform:translate(calc(var(--x)*1.3),calc(var(--y)*1.3 + 2px)) scale(.4)' })}`,
  },
  // Hops into a box, to be looked at later.
  later: {
    hand: '',
    behind: `<g class="box">${box(1, 11, 16, 3, FOLD)}</g>`,
    front: `<g class="box">${box(0.5, 12, 17, 7.5, BOX)}${box(7.5, 12, 3, 7.5, FOLD)}</g><g class="flap fl">${box(0.5, 10.5, 8.5, 1.5, BOX)}</g><g class="flap fr">${box(9, 10.5, 8.5, 1.5, BOX)}</g>`,
    css: `
      .flap,.box{transform-box:view-box}.all{animation:hopin 1.3s both}.box{animation:arrive 1.3s both}.flap{animation:shut 1.3s both}.fl{transform-origin:.5px 12px;--r:-95deg}.fr{transform-origin:17.5px 12px;--r:95deg}.box{transform-origin:9px 19.5px}
      ${smooth('arrive', { 0: 'opacity:0;transform:translateY(8px)', 16: 'opacity:1;transform:translateY(-1px)', '22,82': 'opacity:1;transform:none', 88: 'opacity:1;transform:scale(1.05,.9)', 100: 'opacity:1;transform:none' })}
      ${smooth('hopin', { 0: 'opacity:1;transform:none', 12: 'opacity:1;transform:scale(1.05,.85)', 34: 'opacity:1;transform:translateY(-8px)', 40: 'opacity:1;transform:translateY(-8px)', 58: 'opacity:1;transform:scale(.86,.62)', '66,100': 'opacity:0;transform:scale(.86,.62)' })}
      ${smooth('shut', { 0: 'opacity:0;transform:rotate(var(--r))', '16,64': 'opacity:1;transform:rotate(var(--r))', '80,100': 'opacity:1;transform:none' })}`,
  },
}
export const leaving = (how: Exit) =>
  once(how, () => {
    const { css, behind, front, hand } = EXITS[how]
    return `<svg xmlns="http://www.w3.org/2000/svg" width="34" height="26" viewBox="0 0 26 20" shape-rendering="crispEdges"><style>${`.all,.bit{transform-box:fill-box;transform-origin:50% 100%}${css}@media(prefers-reduced-motion:reduce){*{animation-duration:1ms!important}}`.replace(/\s+/g, ' ')}</style>
${behind}<g class="all">${[4, 6, 11, 13].map(x => box(x, 17, 1, 2)).join('')}${box(1, 13, 2, 2)}<g class="ar">${box(15, 13, 2, 2)}${hand}</g>${box(3, 9, 12, 8)}${box(5, 11, 1, 2, DARK)}${box(12, 11, 1, 2, DARK)}</g>${front}</svg>`
  })

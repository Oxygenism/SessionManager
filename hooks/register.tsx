import type { EngineInterface, Register } from 'claude-code'

import type { Pause } from '../types'
import { bar } from './bar'
import { jump } from './actions'
import { CHROME, PLAN_TOOL, activityFrom, planAfter, progressOf, tabFrom } from './notes'
import type { Activity, Plan } from './notes'
import { keyOf, waitForKey } from './options'
import { move, moving } from './menu'
import { holds, values } from './state'
import { LISTEN, PERIOD, TICK, begin, draw, follow, halt, hasNoJob, heed, keepArchived, look, markStopped, optionsOf, pauseOf, publish, release, report, reveal, requestFor, spend } from './store'
import type { Sound } from './store'

// How long after its last action in Chrome a session still counts as using it.
const CHROME_REST = 30 * TICK
// A little longer than the app waits for an answer. Not much: a session whose reply ends in this time stays busy for a minute more.
const HOLD = 150
const MOVE_TOOL = 'mcp__ccd_directory__change_directory'
const SOUND = { ask: 'Submarine', done: 'Glass' }
// Who may wake a paused session: the person, by typing in it, here or in Remote Control. Not a job that ends, a schedule,
// another session or the app, whose messages come as `sdk`.
const PERSON = ['composer', 'bridge']
const RESUME = 'Continue where you left off. I paused this session: a subagent or command that was cut off may need to be started again.'

async function play($: EngineInterface, sound: Sound): Promise<void> {
  if (sound) await $.process.run(['/usr/bin/afplay', '-v', '0.5', `/System/Library/Sounds/${SOUND[sound]}.aiff`])
}

export const register: Register = (on, options) => {
  bar(on, options)

  let plan: Plan = []
  let job: Activity | undefined
  let running: (Activity & { isAgent: boolean })[] = []
  // The turn that runs now, if any.
  let turnId: string | undefined
  // The last turn that was cut off.
  let cut: string | undefined
  let pause: Pause | undefined
  let isResuming = false
  let isChrome = false
  let tab = ''
  let chromeAt = 0
  let host: string | undefined
  // What this session had cost at the last reading.
  let cost = 0
  let told = ''
  // Whether a subagent did something since that was told.
  let isMoving = false
  // How often the timer found nothing running since the last turn.
  let idle = 0
  // What the engine says: a turn or a subagent runs, or a prompt waits for the person.
  let isActive = false
  // How often that changed.
  let states = 0
  // Whether the app draws this session now.
  let isShown = false
  // Set once the session starts. `wake`: something changed here. `listen`: starts or ends the listener, if that is due.
  let wake = () => {}
  let listen = () => {}
  // Starts or ends the wait for the shortcut.
  let bind = async () => {}

  on('tool.call', async ($, e, next) => {
    // A subagent's calls are not the session's own.
    if (e.agentId !== undefined) {
      isMoving = true
      return next(e)
    }
    if (e.tool === MOVE_TOOL) moving.isAsked = true
    const call = e as unknown as Record<string, unknown>
    const activity = { ...activityFrom(e.tool, call), isAgent: e.tool === 'Agent' }
    // Between two steps in Chrome it is still at work there.
    if (e.tool !== PLAN_TOOL) isChrome = e.tool.startsWith(CHROME)
    if (isChrome) tab = tabFrom(call) || tab
    if (e.tool === PLAN_TOOL) plan = planAfter(plan, call)
    if (call.run_in_background === true) job = activity
    running = [...running, activity]
    wake()
    try {
      const result = await next(e)
      // A first visit opens a tab, and only the answer says which.
      if (e.tool.startsWith(CHROME) && !tab) tab = tabFrom(result)
      if (e.tool.startsWith(CHROME)) chromeAt = await $.clock.now()
      if (e.tool === `${CHROME}tabs_close_mcp`) {
        isChrome = false
        tab = ''
      }
      return result
    } finally {
      running = running.filter(a => a !== activity)
      if (pause === 'pause' && host && turnId !== undefined && running.every(a => a.isAgent)) {
        pause = 'paused'
        cut = turnId
        void halt($, host, turnId)
          .catch(() => {})
          .then(wake)
      } else wake()
    }
  })

  on('prompt.submit', async ($, e, next) => {
    // Read again: just started, this session does not know yet that it is paused.
    if (host && !e.isMeta && PERSON.includes(e.origin?.kind ?? '') && (await pauseOf($, host)) === 'paused') {
      pause = undefined
      await release($, host)
    }
    return next(e)
  })

  on('session.measure', async ($, e, next) => {
    const spent = (e.cost?.usd ?? cost) - cost
    if (host && (spent > 0 || e.changed.includes('rateLimits'))) {
      cost += spent
      await spend($, host, Math.max(0, spent), e.rateLimits)
    }
    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId !== undefined) return next(e)
    turnId = e.turnId
    // Here and not on the timer: a turn that fails at once is over before that looks.
    isResuming = false
    if (host) pause = await pauseOf($, host).catch(() => pause)
    if (host) await markStopped($, host, false).catch(() => {})
    if (pause === 'paused') {
      // A job that ended wakes its session. What it said stays in the conversation for later.
      cut = turnId
      await $.turn.abort({ turnId: cut }).catch(() => {})
    } else if (host && pause === 'resume') {
      pause = undefined
      await release($, host)
    }
    wake()
    return next(e)
  })

  on('session.state', ($, e, next) => {
    isActive = e.status !== 'idle'
    listen()
    const mine = ++states
    if (host) void report($, e.status, () => mine !== states, sound => void play($, sound)).catch(() => {})
    return next(e)
  })

  on('session.attach', async ($, e, next) => {
    const result = await next(e)
    isShown = true
    listen()
    void bind().catch(() => {})
    // What changed while it was not on screen.
    if (host) {
      await look($)
      await heed($)
    }
    void reveal($).catch(() => {})
    return result
  })

  on('session.detach', async ($, e, next) => {
    const result = await next(e)
    isShown = (await $.session.surfaces()).length > 0
    listen()
    void bind().catch(() => {})
    // It may have finished while the person was looking at it.
    if (host) await heed($).catch(() => {})
    return result
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) {
      // Not when it was this mod that cut it off, to pause.
      const isStopped = e.isAborted && pause === undefined && turnId !== cut
      plan = []
      running = []
      turnId = undefined
      isChrome = false
      // The app only moves a session at rest, and tries for seven seconds. The list goes back to the top, just this once.
      if (moving.isAsked) for (const answer of holds) answer()
      moving.isAsked = false
      if (isStopped && host) await markStopped($, host, true).catch(() => {})
      wake()
    }
    return next(e)
  })

  // The engine takes the bar to be 15 lines high, always. In a lower one it finds nothing to scroll, and the app puts the list
  // back at the top as soon as it hears so. Until then the list stays where the person left it, so the answer waits. The app
  // gives up on an answer after a minute or two, and then leaves the list alone. The settings and the Later list are as high as
  // what is in them: there the answer is right.
  on('ui.scroll', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.origin.kind !== 'person' || (await optionsOf($)).shown === 0 || (await values($)).view !== '') return next(e)
    const wait = $.process.spawn({ argv: ['sleep', String(HOLD)] })
    let answer = () => {}
    const asked = new Promise<void>(done => (answer = done))
    holds.add(answer)
    await Promise.race([asked, (async () => { for await (const _ of wait); })().catch(() => {})])
    holds.delete(answer)
    void wait.return(undefined as never).catch(() => {})
    return next(e)
  })

  on('session.start', async ($, e, next) => {
    // A claude started by a command of a session inherits that session's id, but is not it.
    const isInner = Boolean(await $.env.get('CLAUDE_CODE_CHILD_SESSION'))
    const me = isInner ? undefined : await $.env.get('CLAUDE_CODE_HOST_SESSION_ID')
    host = me
    begin(me ?? '')
    // Started or reloaded: what came before is not counted.
    cost = (await $.session.usage().catch(() => undefined))?.cost?.usd ?? 0
    // Set by the desktop app alone: terminal sessions neither scan nor draw.
    if (me) {
      let isChecking = false
      let isAgain = false
      // `isDue`: from the timer, so the other sessions are looked after too.
      const check = async (isDue: boolean): Promise<void> => {
        if (isChecking) {
          isAgain = true
          return
        }
        isChecking = true
        try {
          const before = turnId
          pause = await pauseOf($, me)
          // Running all the same. One that started during the read is not meant: the person may just have resumed.
          if (pause === 'paused' && before !== undefined && before === turnId && before !== cut) {
            cut = before
            await $.turn.abort({ turnId: before }).catch(() => {})
          }
          // A command gets to finish, unless it has to stop now. A subagent does not: it would go on for long.
          // Not again while the end of its last command is already doing that.
          const isStopping = turnId !== undefined && turnId === cut
          if (!isStopping && (pause === 'now' || (pause === 'pause' && running.every(a => a.isAgent)))) {
            pause = 'paused'
            cut = turnId
            pause = await halt($, me, turnId)
          }
          if (pause === 'resume' && turnId !== undefined) {
            pause = undefined
            isResuming = false
            await release($, me)
          } else if (pause === 'resume' && !isResuming) {
            isResuming = true
            void $.prompt.submit({ text: RESUME, asUser: true }).catch(() => (isResuming = false))
          }
          const asked = await requestFor($, me)
          if (asked?.folder) void move($, me, asked.folder).catch(() => {})
          // It waits for a turn that runs.
          else if (asked) void $.prompt.submit({ text: asked.text, asUser: true }).catch(() => {})
          if (isChrome && running.length === 0 && (await $.clock.now()) - chromeAt > CHROME_REST) isChrome = false
          const isOver = turnId === undefined && running.length === 0
          if (!isOver) idle = 0
          else if (isDue) idle++
          // A scan came after its last turn: a job that still runs would have been seen.
          if (job && idle > 1 && (await hasNoJob($))) job = undefined
          const task = plan.find(i => i.status === 'in_progress')?.content ?? ''
          const now = isOver ? job : (running.at(-1) ?? { step: 'Thinking', body: 'think' as const })
          const text = await publish($, me, now && { step: now.step, body: now.body, task, isBackground: false, canPause: true, isChrome, tab: isChrome ? tab : '', progress: progressOf(plan) }, isOver, told, isMoving)
          isMoving = false
          const isNew = text !== told
          told = text
          if (isDue) await play($, await follow($, isNew))
          else if (isNew) await draw($)
        } catch {
          // The next period tries again.
        } finally {
          isChecking = false
          listen()
          void bind().catch(() => {})
          if (isAgain) {
            isAgain = false
            wake()
          }
        }
      }

      let isResting = false
      let isMissed = false
      // At once, and then at most three times a second: steps that follow each other quickly go out together.
      wake = () => {
        if (isResting) {
          isMissed = true
          return
        }
        isResting = true
        void check(false)
          .then(() => $.clock.sleep(300))
          .catch(() => {})
          .then(() => {
            isResting = false
            if (!isMissed) return
            isMissed = false
            wake()
          })
      }

      let ear: ReturnType<typeof $.process.spawn> | undefined
      // A listener is a small process, and hearing costs time too: only a session on screen, or one that can be paused or
      // resumed, has one. The others look once per period.
      listen = () => {
        const isNeeded = isShown || isActive || turnId !== undefined || pause !== undefined || job !== undefined
        if (isNeeded === (ear !== undefined)) return
        if (!isNeeded) {
          void ear?.return(undefined as never).catch(() => {})
          ear = undefined
          return
        }
        const mine = $.process.spawn({ argv: LISTEN })
        ear = mine
        void (async () => {
          for await (const _ of mine) {
            if (isActive || turnId !== undefined || pause !== undefined) wake()
            if (isShown) {
              await look($)
              void bind().catch(() => {})
            }
          }
        })()
          .catch(() => {})
          .then(() => {
            if (ear === mine) ear = undefined
          })
      }
      let bound = ''
      let keys: ReturnType<typeof $.process.spawn> | undefined
      // Only a session on screen waits for it: one is enough, and it takes 45 MB.
      bind = async () => {
        const key = isShown ? keyOf((await optionsOf($)).shortcut) : undefined
        const wanted = key ? `${key.code} ${key.modifiers}` : ''
        if (wanted === bound) return
        bound = wanted
        void keys?.return(undefined as never).catch(() => {})
        keys = undefined
        if (!key) return
        const mine = $.process.spawn({ argv: waitForKey(key) })
        keys = mine
        void (async () => {
          for await (const _ of mine) await jump($).catch(() => {})
        })()
          .catch(() => {})
          .then(() => {
            if (keys !== mine) return
            keys = undefined
            bound = ''
          })
      }
      isShown = (await $.session.surfaces()).length > 0
      listen()
      await keepArchived($).catch(() => {})
      void $.clock
        .sleep(TICK)
        .then(() => check(true))
        .catch(() => {})
      $.clock.every(PERIOD, () => check(true))
    }

    return next(e)
  })
}

export type Kind = 'ask' | 'done' | 'working' | 'paused'
// Asked for: 'pause' (once the running command is done), 'now' and 'resume'. 'paused' is what the session makes of it.
export type Pause = 'pause' | 'now' | 'paused' | 'resume'
// What the app's working mark tells apart.
export type Body = 'default' | 'think' | 'search' | 'read' | 'code' | 'write'
// `robot`: which one shows this state, the same in every session. The rest is what is moving in this bar
// alone: it grows out of `from` dots, was the robot `back` and turns into dots, or is on its way out.
// `stuck`: for how long it has been at the same step. `until`: when a pause for the 5-hour limit ends.
// `isStopped`: its last turn did not finish, the person cut it off.
export type Note = { id: string; title: string; project: string; kind: Kind; at: number; step: string; body: Body; detail: string; isBackground: boolean; isCurrent: boolean; pause?: Pause; canPause: boolean; isChrome?: boolean; tab?: string; parent?: string; usage?: string; isPermission?: boolean; robot?: string; from?: 3 | 4; back?: string; exit?: 'close' | 'later'; progress?: string; stuck?: string; until?: number; isReminder?: boolean; isStopped?: boolean }
// What was put away to look at later, by session. `at` is when, `due` when it comes back by itself, if it does.
export type Later = Record<string, { title: string; project: string; text: string; at: number; kind?: 'ask' | 'done'; due?: number }>
// What the bar has to say under the session `id`.
export type Notice = { id: string; text: string }
// What the person can switch off in the expanded row.
export type Feature = Exclude<Kind, 'paused'> | 'step' | 'progress' | 'line' | 'usage' | 'tree' | 'chrome' | 'menu' | 'pause' | 'later' | 'motion' | 'sound'
// The settings that are more than on or off. `pauseAt`: percent of the 5-hour limit, `remindAfter`: minutes; 0 is off.
// `shortcut`: such as ctrl+option+n, or empty. `shown`: how many sessions the expanded bar shows before you scroll, 0 is as many as fit.
export type Options = { pauseAt: number; remindAfter: number; shortcut: string; byProject: boolean; shown: number }
// What the last × removed, to bring back: until when it was dealt with before, and its place on the list for later.
export type Undo = { id: string; title: string; dismissed?: number; later?: Later[string] }
// All that a bar shows, worked out by one session for the others. `at` is when one last scanned.
// The open right-click menu: of which session, and which part of it. `near`: the sessions of the same project. `ask`: what is
// sent once the person says yes, word for word.
export type Menu = { id: string; sub: '' | 'open' | 'nest' | 'send' | 'sure' | 'rename' | 'delete'; apps?: [string, string][]; near?: string[]; ask?: { title: string; text: string }; isLeft?: boolean }
// A line of that menu, or one that only divides, without a label.
export type Item = { act: string; label: string; note?: string; isDanger?: boolean; isOn?: boolean }
export type Board = { at: number; isOpen: boolean; view: '' | 'settings' | 'later'; off: Feature[]; folded: string[]; later: Later; limit: string; options: Options; notes: Note[] }

declare module 'claude-code' {
  interface PluginState {
    'session-notifications': { notes: Shaped<Note[]>; isOpen: boolean; view: '' | 'settings' | 'later'; later: Later; notice: Notice; off: Feature[]; folded: string[]; limit: string; options: Options; choosing: string; undo: Undo; menu: Menu }
  }
}

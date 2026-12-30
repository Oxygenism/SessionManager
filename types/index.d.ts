export type Kind = 'ask' | 'done' | 'working' | 'paused'
// Asked for: 'pause' (once the running command is done), 'now' and 'resume'. 'paused' is what the session makes of it.
export type Pause = 'pause' | 'now' | 'paused' | 'resume'
// What the app's working mark tells apart.
export type Body = 'default' | 'think' | 'search' | 'read' | 'code' | 'write'
// `robot`: which one shows this state, the same in every session. The rest is what is moving in this bar
// alone: it grows out of `from` dots, was the robot `back` and turns into dots, or is on its way out.
// `stuck`: for how long it has been at the same step. `until`: when a pause for the 5-hour limit ends.
// `isStopped`: its last turn did not finish, the person cut it off.
export type Note = { id: string; title: string; project: string; kind: Kind; at: number; step: string; body: Body; detail: string; isBackground: boolean; isCurrent: boolean; pause?: Pause; canPause: boolean; isChrome?: boolean; tab?: string; parent?: string; usage?: string; isPermission?: boolean; robot?: string; from?: 3 | 4; back?: string; exit?: 'close' | 'later'; progress?: string; stuck?: string; until?: number; isReminder?: boolean; isStopped?: boolean; born?: number; isUnseen?: boolean }
// What was put away to look at later, by session. `at` is when, `due` when it comes back by itself, if it does.
export type Later = Record<string, { title: string; project: string; text: string; at: number; kind?: 'ask' | 'done'; due?: number }>
// What the bar has to say under the session `id`.
export type Notice = { id: string; text: string }
// What the person can switch off in the expanded row.
export type Feature = Exclude<Kind, 'paused'> | 'step' | 'progress' | 'line' | 'usage' | 'tree' | 'chrome' | 'menu' | 'pause' | 'later' | 'motion' | 'sound'
// The settings that are more than on or off. `pauseAt`: percent of the 5-hour limit, `remindAfter`: minutes; 0 is off.
// `newChat`: a row of folders to start a chat in, `folderOrder`: those that were put in an order, `ignored`: those without a button
// or a color. `keepOrder`: the sessions are in that order too.
// `alert`: how the sessions that alerted stand out until they are opened.
// `sortBy`: what the headers, the colors and those buttons are: project folders, or the environments saved in the app.
// `colorBy`: a color for each folder, on the parts that `colorHeader`, `colorRows` and `colorPills` say. `folderColors`: those that were chosen.
// `select`: a box in each row, to remove several at once. `shortcut`: such as ctrl+option+n, or empty. `shown`: how many sessions the expanded bar shows before you scroll, 0 is as many as fit.
export type Options = { pauseAt: number; remindAfter: number; shortcut: string; byProject: boolean; shown: number; select: boolean; newChat: boolean; folderOrder: string[]; ignored: string[]; keepOrder: boolean; alert: 'circle' | 'pulse' | 'off'; sortBy: 'folder' | 'environment'; colorBy: boolean; colorHeader: boolean; colorRows: boolean; colorPills: boolean; folderColors: Record<string, string> }
// The names of the environments, by folder. Empty when sorting by folder.
export type Places = Record<string, string>
// What the last × removed, to bring back: until when it was dealt with before, and its place on the list for later.
// `also`: the others that went with it.
export type Undo = { id: string; title: string; dismissed?: number; later?: Later[string]; also?: Undo[] }
// All that a bar shows, worked out by one session for the others. `at` is when one last scanned.
// The open right-click menu: of which session, and which part of it. `near`: the sessions of the same project. `ask`: what is
// sent once the person says yes, word for word. `folders`: where the session can move to.
export type Menu = { id: string; sub: '' | 'open' | 'folder' | 'nest' | 'send' | 'sure' | 'rename' | 'delete'; apps?: [string, string][]; near?: string[]; folders?: string[]; ask?: { title: string; text: string }; isLeft?: boolean }
// A line of that menu, or one that only divides, without a label.
export type Item = { act: string; label: string; note?: string; isDanger?: boolean; isOn?: boolean }
// `projects` and `colors` are the other pages of the settings.
export type View = '' | 'settings' | 'projects' | 'colors' | 'later'
export type Board = { at: number; isOpen: boolean; view: View; off: Feature[]; folded: string[]; later: Later; limit: string; options: Options; folders: string[]; places: Places; notes: Note[] }

declare module 'claude-code' {
  interface PluginState {
    'session-notifications': { notes: Shaped<Note[]>; isOpen: boolean; view: View; later: Later; notice: Notice; off: Feature[]; folded: string[]; limit: string; options: Options; folders: string[]; places: Places; choosing: string; picked: string[]; undo: Undo; menu: Menu }
  }
}

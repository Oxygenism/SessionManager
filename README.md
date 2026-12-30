<p align="center">
  <img src="docs/images/hero.svg" width="100%" alt="session-notifications: seven small robots that grow out of loading dots">
</p>

<p align="center">
  <b>A mod for the Claude desktop app on macOS.</b><br>
  One bar above the prompt with every session that is working, finished, paused or waiting for you.<br>
  <a href="#install">Install</a> · <a href="#who-is-who">Who is who</a> · <a href="#what-the-buttons-do">Buttons</a> · <a href="#right-click-menu">Menu</a> · <a href="#settings">Settings</a> · <a href="#what-it-reads-and-runs">Privacy</a>
</p>

<p align="center">
  <a href="https://mods4claude.com/mods/oxygenism-sessionmanager-session-notifications"><img src="https://mods4claude.com/badge/oxygenism-sessionmanager-session-notifications.svg" alt="Listed on mods4claude"></a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/bar-dark.svg">
  <img src="docs/images/bar-light.svg" width="100%" alt="The expanded bar with eight sessions. Two of them are indented under the session that started them">
</picture>

Sessions that were started from another one sit under it, and the arrow folds them away. `[Current]` is the one you are in.

Too big? **Compact** leaves one line per session, and **Full** brings the second one back:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/bar-compact-dark.svg">
  <img src="docs/images/bar-compact-light.svg" width="100%" alt="The same eight sessions with one line each">
</picture>

Still too big? **Minimize** the bar to a single line:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/bar-small-dark.svg">
  <img src="docs/images/bar-small-light.svg" width="100%" alt="The same bar on one line, with the three most urgent sessions">
</picture>

<sub>Drawn with the mod's own pictures. The sessions are made up, although somebody should look into that dragon.</sub>

## Install

You need a Mac, the Claude desktop app and Claude Code 2.1.275 or later. In Terminal:

```bash
claude plugin install session-notifications --marketplace Oxygenism/SessionManager
```

Answer `y` when it asks to add the marketplace. Then restart the Claude app and open a session in the Code tab.

Without Terminal: click **+** next to the prompt box, then **Plugins** and **Add marketplace**, fill in `Oxygenism/SessionManager`, and add **session-notifications**.

> [!IMPORTANT]
> This is an unofficial hobby project. It reads files of the Claude app that are not a public API, so an app update can leave the bar empty or wrong. It also claims one shortcut for your whole Mac, **Ctrl+Option+N**, which you can change or [turn off](#jump-to-whoever-needs-you).

<details>
<summary>Update or remove it</summary>

```bash
claude plugin marketplace update oxygenism
```

```bash
claude plugin update session-notifications@oxygenism
```

```bash
claude plugin uninstall session-notifications@oxygenism
```

Restart the app after each of these.

</details>

## Who is who

A working session shows moving dots. When it stops, the dots run together and grow into a robot. Each state has its own robots; a session gets one of them, and keeps it until something changes.

### Needs you

| <img src="docs/images/robot-jump.svg" width="130" alt="Robot jumping, exclamation mark"> | <img src="docs/images/robot-wave.svg" width="130" alt="Robot waving, exclamation mark"> | <img src="docs/images/robot-alarm.svg" width="130" alt="Robot rattling like an alarm, exclamation mark"> |
| :---: | :---: | :---: |
| **Needs permission**<br>jumps | **Needs permission**<br>waves | **Needs permission**<br>rattles |
| <img src="docs/images/robot-sway.svg" width="130" alt="Robot swaying, question mark"> | <img src="docs/images/robot-search.svg" width="130" alt="Robot looking around, question mark"> | <img src="docs/images/robot-juggle.svg" width="130" alt="Robot bouncing a question mark on its head"> |
| **Has a question**<br>sways | **Has a question**<br>looks around | **Has a question**<br>keeps it in the air |

### Finished

| <img src="docs/images/robot-nap.svg" width="130" alt="Robot asleep on the floor"> | <img src="docs/images/robot-dance.svg" width="130" alt="Robot dancing to music"> | <img src="docs/images/robot-party.svg" width="130" alt="Robot cheering under confetti"> | <img src="docs/images/robot-coffee.svg" width="130" alt="Robot having a coffee"> |
| :---: | :---: | :---: | :---: |
| naps | dances | throws a party | has a coffee |

A session you stop yourself shows as "stopped". It gets the sleeping robot and makes no sound.

### Paused or stuck

| <img src="docs/images/robot-frozen.svg" width="130" alt="Robot standing still, pause sign"> | <img src="docs/images/robot-zen.svg" width="130" alt="Robot meditating in the air, pause sign"> | <img src="docs/images/robot-off.svg" width="130" alt="Robot switched off, pause sign"> | <img src="docs/images/robot-tap.svg" width="130" alt="Robot waiting next to an hourglass"> |
| :---: | :---: | :---: | :---: |
| **Paused**<br>stands still | **Paused**<br>meditates | **Paused**<br>switched off | **Working, but stuck**<br>10 minutes at the same step |

### Working

The dots move the way they do in the app, so you can see what a session is busy with.

| <img src="docs/images/dots-think.svg" width="78" alt="Dots, thinking"> | <img src="docs/images/dots-search.svg" width="78" alt="Dots, searching"> | <img src="docs/images/dots-read.svg" width="78" alt="Dots, reading"> | <img src="docs/images/dots-write.svg" width="78" alt="Dots, writing"> | <img src="docs/images/dots-code.svg" width="78" alt="Dots, running a command"> | <img src="docs/images/dots-default.svg" width="78" alt="Dots, anything else"> | <img src="docs/images/dots-background.svg" width="78" alt="One blue dot"> |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| thinks | searches | reads | writes | runs a command | anything else | in background |

"In background" means the turn is over, but a command or subagent still runs.

### Leaving

| <img src="docs/images/exit-close.svg" width="130" alt="Robot that waves and falls apart"> | <img src="docs/images/exit-later.svg" width="130" alt="Robot that hops into a box"> |
| :---: | :---: |
| removed with **×** | put away for later |

## What the buttons do

Click a row to open that session, or right-click it for [more](#right-click-menu). The rest sits at the end of the row, or on the top line for all sessions.

| | Button | What happens |
| :---: | --- | --- |
| <img src="docs/images/icon-remove.svg" width="22" alt=""> | **Remove** | Takes the notification away. The session itself stays in the sidebar. **Undo** is there for 8 seconds |
| <img src="docs/images/icon-later.svg" width="22" alt=""> | **Later** | Puts the session away and asks when to bring it back: tonight, tomorrow, Monday, or a time you type, such as `16:30`, `fri 10:00`, `3 jan 9:00` or `2h`. A paused session stays paused, and is back at that time or once it is resumed |
| <img src="docs/images/icon-reminder.svg" width="22" alt=""> | **Later, with a dot** | There is something on that list. Click it on the top line to see it |
| <img src="docs/images/icon-pause.svg" width="22" alt=""> | **Pause** | Lets the running command finish, then stops the session. A paused session uses no tokens |
| <img src="docs/images/icon-stop.svg" width="22" alt=""> | **Stop now** | While a session is pausing: cuts off the running command too |
| <img src="docs/images/icon-resume.svg" width="22" alt=""> | **Resume** | Tells the session to go on where it left off. Typing in it works as well |
| <img src="docs/images/icon-chrome.svg" width="22" alt=""> | **Show in Chrome** | Brings the tab this session works in to the front |
| <img src="docs/images/icon-fold.svg" width="22" alt=""> | **Fold** | Hides the sessions that were started from this one. They are indented under it |
| <img src="docs/images/icon-settings.svg" width="22" alt=""> | **Settings** | See [below](#settings) |

### Right-click menu

Right-click a session in the expanded bar, or hold Ctrl and click:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/menu-dark.svg">
  <img src="docs/images/menu-light.svg" width="100%" alt="The menu under a session: Open in, Rename, Copy session ID, Nest under, Fork, Send findings to, Archive and Delete. Nest under is open and lists the other sessions">
</picture>

| Item | What happens |
| --- | --- |
| **Open in** | Opens the session in split view, or its folder in Finder, Terminal, iTerm2, VS Code, Cursor or PhpStorm, as far as you have them |
| **Move to folder** | Gives the session another project folder: one that other sessions worked in this week, or one you pick. The app moves it when a reply in that session ends, so an idle one moves after its next reply. Not for a session in a worktree |
| **Rename** | Changes the title, in the app too |
| **Copy session ID** | Copies the ID of the conversation |
| **Nest under** | Puts the session under another one, or on its own again. Only in the bar: the sidebar keeps its own order. Not there when "Group linked sessions" is off |
| **Fork** | Copies the conversation and opens the copy as a new session, named "… (fork)". Both work in the same folder |
| **Send findings to** | Asks this session to send another one of the same project a report: what it did, what it found and how it knows, what it did not check, and what is still open. You see the exact prompt first, and nothing goes out until you press **Send**. The report is written after that, and you don't get to approve it. It costs a turn. Not for a paused session |
| **Archive** | The same as in the sidebar, so it can clean up the session's worktree |
| **Delete** | Puts a request in your message box. Nothing is deleted until you send it and confirm in the app. Not there for the session you are in |

The menu closes when you move the mouse away from it. The app does the work, so it may ask you first or refuse. The row then says why.

For **Send findings to**, the same project means the same folder, or a worktree of it. A folder elsewhere with the same name doesn't count. Sessions without a folder are offered to each other, with a warning.

### Jump to whoever needs you

**Ctrl+Option+N** opens the next session that needs you, from any app: permission first, then questions, then reminders that are due. When nobody needs you, nothing happens.

It works while a session with the bar is on screen in the Claude app. While it is on, other apps don't get that key. To change it, click it in the settings and press the new keys: Ctrl or Option with a key, Cmd and Shift with a key, or a function key. Escape, or ten seconds without a key, keeps the old one. **Turn off** removes it. Letters are named by their place on a US keyboard.

### Don't run into the 5-hour limit

The top line shows how much of your plan's 5-hour limit is used, and each row about how much of that is its own. Choose a percentage in the settings, and all working sessions pause once you get there. A minute after the limit resets, they go on by themselves.

<details>
<summary>The fine print about pausing and the limit</summary>

- Pausing cuts off an answer that is being written, and stops the session's subagents. Commands in background run on.
- Only you can wake a paused session. Messages from the app, a schedule or another session don't.
- After a restart of the app, a paused session is opened first and resumes once it is loaded.
- Pausing at the limit is off at first, and happens once per 5 hours: a session you resume yourself is left alone. If the weekly limit is used up too, the sessions wait for that one.
- The app has to be open for this. If it opens more than 12 hours after the reset, the sessions stay paused.
- Usage per session is an estimate, not a bill. The app only knows the percentage of the whole account, so it is shared out by what each session is estimated to cost. Use elsewhere, such as claude.ai, is counted with it. Without a Claude plan, nothing is shown.

</details>

## Settings

The cog opens them. They apply to all sessions.

| Setting | What it does | At first |
| --- | --- | --- |
| Needs input, Finished, Working | Lists sessions in that state, with their sound | on |
| Current action, Task progress | What a session does, and how far it is, such as "2 of 5" | on |
| Project and summary | The second line of each row | on |
| Usage | The share of the 5-hour limit | on |
| Group linked sessions | Puts sessions under the one that started them | on |
| Group by project | Lists the sessions per project, the Later list too. The project with the most urgent session comes first, and in a project the newest session does. Click a project's name to start a new chat there | off |
| Chrome button, Pause and resume, Later | Shows those buttons | on |
| Select several | A box in each row that you can remove. Tick some and remove them at once, with one **Undo** for all of them | off |
| New chat buttons | A row at the bottom with a button for each project folder of the last week, and one for no folder, to start a new chat there. The folder of the session you are in comes first. The row scrolls sideways. You set its order on the Projects page of the settings: drag the folders to where you want them, or to Ignored | off |
| Right-click menu | Without it, a right-click does nothing | on |
| Ignored | On the Projects page: a folder you drag there gets no new chat button and no color. Its sessions stay in the bar | none |
| Keep sessions in the order below | On the Projects page: the sessions follow your order of the projects, also when one lower down needs your input. Ignored ones come last | off |
| Headers, colors and new chats by | Whether those are project folders, or the environments you saved in the app. With environments, a session gets the name of the environment of its folder, and only the environments have a new chat button. If two are for the same folder, the bar shows one of them, and a new chat gets the one you used last | Folder |
| Mark new alerts | On the Colors page: marks each session that finished, asked or came back, until you open it. The session on screen is marked too, until you press its row, reply or go to another session. **Circling line** goes round its row, in the color of its project, or in gray if that has none. **Pulse** is a light behind its row that slowly goes up and down, orange for needs input and green for finished. The last alert is the brightest and moves the fastest. With animations off, nothing moves | Circling line |
| Color by folder | On the Colors page: a color for each project folder, on the headers, the background of the sessions and the new chat buttons. You switch each of those three on or off, and pick a color per folder from a list or as hex. A folder without one gets a color by itself | off |
| Animations | Without them, dots and robots stand still. "Reduce motion" in macOS does the same. Six moving robots take about 5% of one processor core | on |
| Sound | Plays when a session finishes, needs input or comes back | on |
| Sessions shown at once | With a number, from 2 to 10, the bar is as high as that many sessions, and you scroll for the rest. The most urgent ones are on top. Grouped by project, the project with the most urgent session comes first. The app also has its own limit, of about 15 lines or half the window, so a small screen can show fewer | All |
| Pause all near the 5-hour limit | Pauses at 80, 85, 90 or 95% | off |
| Stuck and waiting reminders | The hourglass, and a second sound for a question that waits | 10 min |
| Shortcut to the next session | See [above](#jump-to-whoever-needs-you) | Ctrl+Option+N |

## What it reads and runs

Everything stays on your Mac. The mod makes no network connections of its own and collects nothing.

**It reads**

- the app's own session records in `~/Library/Application Support/Claude/claude-code-sessions`: title, folder, times, and the summary the app makes after each turn
- `~/.claude/sessions/<pid>.json`, for whether a session is busy. It never reads the `.key` files next to those
- the names and folders of the environments you saved in the app, which the app itself gives it

**Fork** is the only thing that touches a conversation file: it copies the one in `~/.claude/projects` and leaves the original as it is. For **Send findings to**, the mod only passes on the prompt you approved. Claude writes the report and sends it to the other session.

<details>
<summary><b>It runs these macOS programs</b></summary>

| Program | What for |
| --- | --- |
| `pgrep`, `ps` | Finding commands of Claude that still run in background |
| `notifyutil` | Telling the other sessions that something changed. This signal stays inside macOS and holds no data |
| `pkill` | Once an hour, ending listeners of this mod that a crashed session left behind |
| `open` | Going to a session or to Chrome, starting a new chat in a folder, and opening a session's folder in another app |
| `find`, `uuidgen`, `sh`, `sed` | **Fork**: finding the conversation, and copying it under a new ID |
| `afplay` | The sounds |
| `sleep` | Only with a number at "Sessions shown at once": keeping the list where you scrolled it. A session you scroll in can have several at once. Each ends after two and a half minutes at most, or when the session closes |
| `osascript` | Showing a Chrome tab. It reads the numbers of the open tabs, not their titles or addresses. macOS asks you once whether Claude may control Chrome |
| `osascript` | **Move to folder**: the window of macOS to pick a folder in |
| `osascript` | Waiting for the shortcut, one for each session on screen. macOS only tells it about that one key, so it sees nothing else you type. It takes about 45 MB of memory |
| `osascript` | Choosing a new shortcut. For ten seconds at most, macOS tells it about every possible shortcut, but not about what you type |

</details>

## Good to know

- The bar only shows in the desktop app. In a terminal session the mod does nothing.
- It works together with [Busy Clawd](https://github.com/samyin999/busy-clawd), a fan-made mod by samyin999: a small Clawd who acts out what Claude is doing. He stands on top of the bar, and moves along when you open or minimize it. To add him: `claude plugin install busy-clawd --marketplace samyin999/busy-clawd`
- A session reports what it does itself, so its steps and its pause button appear from its first turn after installing.
- A command that never ends, such as a dev server, keeps its session "in background".
- A long command looks the same as one that hangs. The hourglass can't tell them apart.
- The bar shows the same in every session: with the Later list or the settings open, they stay open when you go to another one.
- With a number at "Sessions shown at once", the list can go back to the top a few minutes after you scroll.
- A notification goes away by itself when the session works again, when you archive it, and after a week.

## Development

```bash
claude plugin validate .
```

```bash
claude plugin test .
```

| File | What is in it |
| --- | --- |
| `hooks/register.tsx` | What a session does itself: its steps, pausing, listening to the others, the timer |
| `hooks/store.ts` | What the sessions share. One scans and leaves the result on a board, the others only read that |
| `hooks/state.ts` | The values the bar of one session is drawn from |
| `hooks/bar.tsx`, `hooks/actions.ts` | The drawing, and what its buttons do |
| `hooks/menu.ts`, `hooks/card.tsx`, `hooks/press.tsx` | The right-click menu: what it does, how it looks, and hearing the click |
| `hooks/notes.ts`, `hooks/options.ts` | The logic without side effects, and the settings, times and shortcut |
| `hooks/colors.ts`, `hooks/sort.tsx` | The colors of the projects, and dragging them into order |
| `hooks/icons.ts`, `hooks/marks.ts`, `hooks/robots.ts` | Icons, dots and robots |
| `docs/draw.mjs` | Draws the pictures on this page from those three files: `node docs/draw.mjs`, with Node 24 or later |

## Not affiliated

This project is not made, endorsed or sponsored by Anthropic or Google. Claude, its mascot and its working animation belong to Anthropic; Chrome and its logo belong to Google. They are here to show what the mod works with. The [MIT license](LICENSE) covers the code of this project, not those names and designs.

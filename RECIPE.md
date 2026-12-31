# TODO

Your Markdown checklist beside the terminal: a panel on the left of the window that shows a `TODO.md` by its headings. Tick, add, edit and drag tasks, and press ▶ to hand one to a coding agent, in the project the task is tagged with. A button in the tab bar shows and hides the panel; a small popup adds a task from anywhere.

![TODO](preview.png)

## What you see

- **Tab-bar button**, left of the tabs: a checklist icon and "TODO", 28px high, 12.5px text, radius 7. The theme's `selected` background while the panel is shown.
- **Panel**, left of the terminal, 340px wide (260 to 700):
  - A 32px header: "TODO", the number of open tasks in `dim`, then 26px icon buttons: target agent (robot), fold or unfold all (only with two or more sections), show or hide done tasks, delete all done tasks (trash, only when there are any to delete), new section.
  - Sections, one per heading: a 26px row with the title, its open count and a chevron. 11.5px, `dim`.
  - Tasks: 30px rows, 13px text, a 15px checkbox, one line cut off at the end (the whole text is the tooltip). Subtasks are indented by 14px a level. Done tasks are `dim` and struck through. A task in progress (`- [/]` in the file) has a dot in its checkbox, in the theme's `working` color. Tags follow the text at 11.5px in `accent`; a project tag shows only its folder.
  - "Add a task" at the end of each section and "New section" at the end of the list.
- **No file yet**: "File not found: …" with two rows, "Choose a file…" and "Create this file". With broken settings, the panel names the file and the mistake.
- **Quick add**: a popup 520px wide, 60px from the top, with a field, the sections as chips and a hint line.
- **Task menu**: a 240px popup: Edit, Send to the agent, Mark as done, Mark as not in progress (only on such a task), Move to section, Delete.

All colors come from the theme.

## How it behaves

- A click on a checkbox ticks it. A double click edits the task: Enter or leaving the field saves, Esc cancels. A right click opens the menu.
- Drag a task onto another to put it before or after (a 2px `accent` line shows where), or onto a section's title to move it to that section's end. Its subtasks go with it.
- "Add a task" turns into a field. Enter adds and keeps it open for the next one; Esc closes it.
- The trash button in the header deletes all done tasks, in every section and also when they are hidden, with their subtasks and notes. The first click only asks: for 4 seconds the button is in the theme's `blocked` color with the number of tasks ("3?"), and a second click deletes. A done task with an unfinished subtask stays.
- A click on a section's title folds it. Folded sections and "show done" are remembered.
- ▶ appears on an open task under the pointer. It sends the task, its section, the list's path and the project folder to an agent:
  - With a project tag whose folder exists: an agent working in that folder. If there is none, a new one starts there in a new tab of the project's space, or in a new space.
  - Otherwise: the agent picked with the robot button, else the focused one, else one in this space, else the first.
- Once the task is on its way, its `[ ]` becomes `[/]`: in progress. The message asks the agent to change that to `[x]` when done, or back to `[ ]` if it stops early. When sending fails, nothing is marked. A click on the checkbox ticks the task; the menu can take the mark off.
- The robot button picks the next running agent; its tooltip says where tasks go.
- Agent status is not drawn. It only matters when several agents work in the project: an idle or done one is preferred to a working or blocked one, after the picked and focused ones.
- Quick add: ↑ and ↓ or a click pick the section, Enter adds and stays open, Esc closes. It remembers the last section.
- The list redraws within about a second when the file changes on disk.

| Key | Action |
|---|---|
| `ctrl-shift-a` | `mod.open:todo`, quick add |
| `ctrl-shift-d` | `layout.toggle:todo-panel`, show or hide the panel |

Tooltips show the keys bound in the person's `keys.json`, whatever they are.

## Built from

One mod, `mods/todo/`, with `place: "none"`: it does not dock itself. It has three roles, by `props.part`, and two as an overlay:

| Role | Where |
|---|---|
| `"panel"` | the panel |
| `"button"` | the tab-bar button; toggles the node with the id `todo-panel` |
| `"sidebar"` (default) | the same list with a small header, for a block in a sidebar |
| overlay | quick add; with `props.menu: "task"`, the task menu |

**Layout.** Add both nodes to the person's own layout (clone a shipped one first). In a clone of `main`, the panel is the first child of the row `sheet`:

```json
{ "id": "todo-panel", "type": "column", "size": { "px": 340 }, "min": 260, "max": 700, "padding": [1, 0],
  "children": [
    { "id": "todo", "type": "block", "content": { "mod": "todo", "props": { "part": "panel" } } } ] }
```

The button goes left of the tabs: replace the block `tabs` with this row, which holds it.

```json
{ "id": "tab-bar", "type": "row", "size": { "px": 46 }, "resizable": false,
  "children": [
    { "id": "todo-button", "type": "block", "size": { "px": 92 }, "window_drag": true,
      "content": { "mod": "todo", "props": { "part": "button" } } },
    { "id": "tabs", "type": "block", "window_drag": true, "content": { "mod": "sheet-tabs" } } ] }
```

**Settings**, `mods/todo/config.json`, all optional. Ask the person for the list's path and where their projects are:

```json
{ "file": "~/notes/TODO.md", "projects": ["~/projects"], "agent": "claude", "language": "en" }
```

- `file` (default `~/TODO.md`): the list. `projects` (default none): folders whose subfolders a tag can name; with `~/projects`, both `#web-app` and `#projects/web-app` mean `~/projects/web-app`. `agent` (default `claude`): a key of Herdr's program table. `language`: `en` or `uk`.

**Files.** `main.js` (the panel and button), `menu.js`, `quick.js`, `core.js` (settings, file, agents), `text.js` (parsing and line edits), `config.js` (reading the settings), `strings.js` (words by language). The last three import nothing from Herdr. The icons are Lucide SVGs.

**From Herdr.** `readTextFile`, `writeTextFile`, `watchFolder`, `pickFiles`, `agents`, `knownAgents`, `panes`, `spaces`, `focused`, `layout`, `keys`, `shared`, `openOverlay`, `notify`; the commands `layout.toggle`, `tab.new`, `space.new`. It runs `test -d` for project folders and `hc send` to deliver a task. No network.

**Optional.** `skill/SKILL.md` teaches Claude Code to add and tick tasks in the same list; it goes to `~/.claude/skills/todo/`.

## Watch out

- The list may change while the person edits: read it, change only the lines concerned and write with the old text as `expected`; when that is refused, try again on the new text. If a line has moved and several tasks have the same text, refuse instead of guessing.
- Keep the rest of the file byte for byte: other text, blank lines, tabs in subtasks. Headings and checkboxes inside code fences are not tasks.
- Broken settings must stop the mod, not send it to the default file.
- `watchFolder` on the home folder is too much: a list right in `~` is read every 5 seconds instead, and so is one in a folder too big to watch.
- An agent's folder is its pane's live `cwd`; a space's `folder` is only where its next terminal starts.
- A new mod does not appear in a shipped layout by itself, and docking gives it a random id that a key cannot name. Hence the nodes above.
- "TODO: choose the file" and "TODO: read the file again" in the command palette need the panel on screen.
- Copy the folder rather than symlinking it: saves in a symlinked mod do not reload.
- If the name `todo` is taken, change the folder, `MOD` in `config.js`, and `todo` in `mod.json`, `keys.json` and the layout nodes.
- Local files and spaces on this computer only. Checking project folders needs `test`, so tags do not find projects on Windows without WSL. Files up to 1 MiB.

## Done when

- `herdr-app check` passes on `mods/todo`.
- Without `config.json` and `~/TODO.md`, the panel offers to choose or create the file; creating it shows one empty section.
- Saving `config.json` with another `file` shows that list without a restart. `"file": "TODO.md"` shows an error, and nothing is written.
- Ticking a task changes only its `[ ]` in the file. A tick made in an editor shows in the panel.
- Dragging a task with tab-indented subtasks to another section keeps the subtasks under it.
- ▶ on a task tagged with an existing project starts an agent in that folder when none is there, with the task as its first message.
- After ▶ the task has `[/]` in the file and a dot in its checkbox.
- The button and `ctrl-shift-d` show and hide the panel; `ctrl-shift-a` adds a task while a terminal has focus.

---
name: todo
description: >
  The person's own TODO list, a Markdown file shown live in the TODO panel of
  their Herdr window. Use when they ask, in any language, to add, note,
  remember or record a task or follow-up ("add to my todo", "remind me to",
  "додай в TODO", "запиши завдання"), to show, tick off or reorganize their
  tasks, when a task sent from the TODO panel is finished, and at the end of
  work that left concrete follow-ups worth keeping.
---

# The TODO list

The list's path is `file` in `~/.config/herdr-app/mods/todo/config.json`
(`~/TODO.md` when the file or the key is missing). Read that first; below, "the
list" is that file. The panel redraws within a second of a change.

## Format

```markdown
## Today
- [ ] task
  - [ ] subtask (two spaces deeper)
- [x] done task

## Ideas
- [ ] another task
```

- A section is a heading. A task is `- [ ] text`; done is `- [x] text`;
  in progress (sent to an agent from the panel) is `- [/] text`.
- Keep everything else in the file exactly as it is: blank lines, other text,
  the order of sections and tasks. Never rewrite the whole file from memory.

## Adding a task

1. Read the list first; it may have changed since you last saw it.
2. Pick the section that fits by topic. When nothing fits or you are unsure,
   ask, or use the first section. Create a new `## section` only when the
   person asks for one.
3. Insert `- [ ] <task>` right after the last task of that section, using the
   Edit tool on that one spot.
4. Write the task in the language the list is written in, short and concrete:
   one action per task, no trailing period.
5. Tag it with its project (see "Project tags").
6. Tell them in one line what was added and where.

## Project tags

Tags are written as in Obsidian: `#word` or nested `#group/word`, no spaces.
`projects` in `config.json` lists the folders that hold the person's projects.
A task that belongs to one of them ends with `#<root>/<folder>`: the last part
of the root's path, then the project's folder name exactly as on disk. With
`"projects": ["~/work"]`, a task for `~/work/web-app`:

```markdown
- [ ] Fix the login redirect #work/web-app
```

- Tag only when the folder exists and the project is clear. When a task could
  belong to two projects, ask; when it has no project folder, or `projects` is
  empty, leave it untagged.
- Sections are topic groups; the tag, not the section, names the project.
- Keep tags the person wrote (`#incident/open`, `#idea`) as they are.
- The panel understands a plain `#<folder>` too, and tells the agent the project
  folder when a task is sent. Work on such a task in that folder, by its
  `AGENTS.md` if there is one.

## Follow-ups found while working

At the end of your answer, list concrete follow-ups, such as remaining work on
the task or larger ideas, and ask whether to add them to the list. Add them
only after the person says yes, unless their own instructions say to add some
kinds without asking; then list what you added. Never fill the list with vague
or speculative items.

## Finishing a task from the panel

A task sent from the panel arrives as "Do this task from my TODO list
(section “…”): <task>", or the same in Ukrainian ("Виконай завдання з мого
TODO-списку…"), with the list's path. When it is really done, change its
`- [/]` (in progress; `- [ ]` if the mark is missing) to `- [x]` on that one
line. If you stop with it only partly done, change it back to `- [ ]` and say
what remains; you may add the remaining steps as subtasks under it.

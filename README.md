# TODO for Herdr

A panel in your [Herdr](https://herdr.dev) window for a Markdown checklist: any `TODO.md`, an Obsidian note included. Tick, add, edit and drag tasks, or send one to a coding agent with ▶: it is then marked as in progress (`- [/]` in the file) until the agent ticks it.

![TODO](preview.png)

Українською: [README.uk.md](README.uk.md). How it looks and works in detail: [RECIPE.md](RECIPE.md).

## Install

Ask your agent:

> Read ~/.config/herdr-app/AGENTS.md, then add this mod: https://github.com/q7r/herdr-todo. My list is `~/notes/TODO.md`.

By hand:

1. Copy `mods/todo/` to `~/.config/herdr-app/mods/todo/`.
2. Create `config.json` there (see Settings), or choose the file in the panel later.
3. Merge `keys.json` into `~/.config/herdr-app/keys.json`.
4. Add the panel and its button to your layout: the nodes are in [RECIPE.md](RECIPE.md#built-from). Herdr's own layouts are read-only, so clone one first: `herdr-app do layout.clone '{"name":"main","as":"my-main"}'`, then `layout.switch`.
5. Optional: copy `skill/` to `~/.claude/skills/todo/`, and Claude Code can add and tick tasks in the same list.

Quick add works without step 4.

## Settings

`~/.config/herdr-app/mods/todo/config.json`; saving it applies at once. Every key is optional. Start from [config.example.json](mods/todo/config.example.json).

| Key | Default | What it does |
|---|---|---|
| `file` | `"~/TODO.md"` | The list: an absolute path or `~/...`. Also: command palette, "TODO: choose the file" (while the panel is shown) |
| `projects` | `[]` | Folders that hold your projects. With `["~/projects"]`, a task tagged `#web-app` or `#projects/web-app` is sent to an agent working in `~/projects/web-app` |
| `agent` | `"claude"` | Who gets the tasks: a program key Herdr knows, such as `"codex"` |
| `language` | `"en"` | `"en"` or `"uk"`: the panel and the message to the agent. Command palette titles are English |

Keep a copy of `config.json` when you replace the mod's folder.

## The list

```markdown
## Today
- [ ] Fix the login redirect #web-app
  - [ ] a subtask
- [x] a done task
```

Headings are sections. Everything else in the file stays as it is.

## What it touches

It reads and writes the list file and its own `config.json`, checks that project folders exist (`test -d`), and sends tasks to agents with `hc send` or starts one in a new tab. No network use.

## License

[Apache 2.0](LICENSE). Icons: [Lucide](https://lucide.dev) (ISC License).

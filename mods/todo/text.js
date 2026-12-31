// The TODO text: parsing and line edits. No herdr or gpui imports, so that
// tests/ can run it in plain Node (make test).
// "/" is a task in progress, as Obsidian themes and plugins write it.
export const TASK = /^(\s*)([-*+]) \[( |x|X|\/)\] (.*)$/;
export const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;

// Obsidian tags: #word, #nested/tag; at least one non-digit, so "#12" is not a tag.
const TAG = /(^|\s)#((?=[\p{L}\p{N}_\-/]*[\p{L}_\-/])[\p{L}\p{N}_\-/]+)/gu;

/** A task's text without its tags, and the tags ("work/web-app"). */
export function splitTags(text) {
  const tags = [];
  const title = text.replace(TAG, (_m, pre, tag) => { tags.push(tag); return pre; }).replace(/\s+/g, " ").trim();
  return { title: title || text, tags };
}

const baseName = (dir) => dir.slice(dir.lastIndexOf("/") + 1);

/** The project folders a task's tags may name, best first. With the root "~/work":
 *  #work/<folder>, then a plain #<folder> (the panel shows both the same).
 *  A plain tag can be any word: check that the folder exists. */
export function projectsOf(text, roots) {
  const { tags } = splitTags(text);
  const under = (root, folder) => `${root === "/" ? "" : root}/${folder}`;
  const full = tags.flatMap((t) => {
    const m = /^([^/]+)\/([^/]+)$/.exec(t);
    return m ? roots.filter((r) => baseName(r) === m[1]).map((r) => under(r, m[2])) : [];
  });
  const plain = tags.filter((t) => !t.includes("/")).flatMap((t) => roots.map((r) => under(r, t)));
  return [...full, ...plain];
}

/** A tag as the panel shows it: a project's without its root ("work/x" is "x"). */
export function shortTag(tag, roots) {
  const root = roots.map(baseName).find((name) => name && tag.startsWith(`${name}/`));
  return root ? tag.slice(root.length + 1) : tag;
}

/** Which lines are inside a fenced code block (its fences included): not tasks or headings.
 *  For such a line, the line after the block's closing fence (Infinity if never closed); else 0. */
function fenced(lines) {
  const ends = lines.map(() => 0);
  let fence = null, start = 0;
  lines.forEach((l, i) => {
    const m = /^\s*(`{3,}|~{3,})(.*)$/.exec(l);
    if (!fence) {
      if (!m || (m[1][0] === "`" && m[2].includes("`"))) return;
      fence = m[1];
      start = i;
    } else if (m && m[1][0] === fence[0] && m[1].length >= fence.length && !m[2].trim()) {
      fence = null;
      ends.fill(i + 1, start, i + 1);
    }
  });
  return fence ? ends.fill(Infinity, start) : ends;
}

export function parse(text) {
  const lines = text.split("\n");
  const code = fenced(lines);
  const sections = [{ title: "", line: -1, tasks: [] }];
  let cur = sections[0];
  lines.forEach((raw, i) => {
    if (code[i]) return;
    const h = HEADING.exec(raw);
    if (h) { cur = { title: h[2], line: i, tasks: [] }; sections.push(cur); return; }
    const t = TASK.exec(raw);
    // Shown indent: a tab is one level, like two spaces.
    if (t) cur.tasks.push({ line: i, text: t[4], done: /x/i.test(t[3]), doing: t[3] === "/",
      indent: t[1].replace(/\t/g, "  ").length });
  });
  return sections.filter((s) => s.line >= 0 || s.tasks.length > 0);
}

/** Reads the text, applies edit(lines) and writes it with the old text as the expected one.
 *  write rejects when somebody changed the file meanwhile: then the edit is applied again
 *  to the new text. False when edit returns null (what it was asked to change is gone). */
export async function applyEdit(read, write, edit, tries = 3) {
  for (;;) {
    const old = (await read()) ?? "";
    const lines = edit(old.split("\n"));
    if (!lines) return false;
    const text = lines.join("\n");
    if (text === old) return true;
    try { await write(text, old); return true; }
    catch (e) { if (--tries <= 0) throw e; }
  }
}

const prefixOf = (l) => /^\s*/.exec(l)[0];

/** Indent in columns; a tab goes to the next multiple of 4, as in Markdown. */
function indentOf(l) {
  let n = 0;
  for (const c of prefixOf(l)) n += c === "\t" ? 4 - (n % 4) : 1;
  return n;
}

/** Where a task stands now: its line if unchanged, else the only line with the same text.
 *  -1 when it is gone or several lines match: better to refuse than to edit the wrong one. */
export function findTask(lines, task) {
  const code = fenced(lines);
  const same = (i) => !code[i] && TASK.exec(lines[i] ?? "")?.[4] === task.text;
  if (same(task.line)) return task.line;
  const found = lines.flatMap((_l, i) => same(i) ? [i] : []);
  return found.length === 1 ? found[0] : -1;
}

/** A task and the more indented lines under it (its subtasks and notes): [start, end).
 *  A code block is taken whole, blank lines too: cut in half, its other fence would swallow
 *  what follows. One that is never closed is not: it would take the rest of the file. */
function block(lines, at, code = fenced(lines)) {
  const base = indentOf(lines[at]);
  let end = at + 1;
  while (end < lines.length && lines[end].trim() !== "" && indentOf(lines[end]) > base)
    end = code[end] && code[end] !== Infinity ? code[end] : end + 1;
  return [at, end];
}

/** The blocks of done tasks, [start, end) from the top. A done task with an open or
 *  in-progress subtask stays (its done subtasks do not), so no unfinished work is lost. */
function doneBlocks(lines) {
  const code = fenced(lines);
  const markAt = (i) => code[i] ? null : TASK.exec(lines[i])?.[3] ?? null;
  const found = [];
  for (let i = 0; i < lines.length; i++) {
    if (!/x/i.test(markAt(i) ?? "")) continue;
    const [, end] = block(lines, i, code);
    const open = lines.slice(i, end).some((_l, k) => /[ /]/.test(markAt(i + k) ?? ""));
    if (open) continue;
    found.push([i, end]);
    i = end - 1;
  }
  return found;
}

/** How many done tasks ops.removeDone would delete, subtasks included. */
export function countRemovable(text) {
  const lines = text.split("\n");
  const code = fenced(lines);
  return doneBlocks(lines).reduce((n, [a, b]) =>
    n + lines.slice(a, b).filter((l, k) => !code[a + k] && TASK.test(l)).length, 0);
}

/** Where a section's next task goes: after its last non-blank line; -1 if the section
 *  (found by title) is gone. */
function sectionEnd(lines, section) {
  const code = fenced(lines);
  const heading = (i) => code[i] ? null : HEADING.exec(lines[i] ?? "");
  let start = -1;
  if (section.line >= 0) {
    const isIt = (i) => heading(i)?.[2] === section.title;
    start = isIt(section.line) ? section.line : lines.findIndex((_l, i) => isIt(i));
    if (start < 0) return -1;
  }
  let at = start + 1;
  for (let i = start + 1; i < lines.length && !heading(i); i++) if (lines[i].trim() !== "") at = i + 1;
  return at;
}

/** Changes a task's mark from one to another; with any other mark it stays as it is. */
const mark = (task, from, to) => (lines) => {
  const i = findTask(lines, task);
  if (i < 0) return null;
  const m = TASK.exec(lines[i]);
  if (m[3] === from) lines[i] = `${m[1]}${m[2]} [${to}] ${m[4]}`;
  return lines;
};

export const ops = {
  /** Open to in progress; a task ticked meanwhile stays done. */
  start: (task) => mark(task, " ", "/"),
  /** In progress back to open. */
  stop: (task) => mark(task, "/", " "),
  toggle: (task) => (lines) => {
    const i = findTask(lines, task);
    if (i < 0) return null;
    const m = TASK.exec(lines[i]);
    lines[i] = `${m[1]}${m[2]} [${/x/i.test(m[3]) ? " " : "x"}] ${m[4]}`;
    return lines;
  },
  rename: (task, text) => (lines) => {
    const i = findTask(lines, task);
    if (i < 0) return null;
    const m = TASK.exec(lines[i]);
    lines[i] = `${m[1]}${m[2]} [${m[3]}] ${text}`;
    return lines;
  },
  remove: (task) => (lines) => {
    const i = findTask(lines, task);
    if (i < 0) return null;
    const [a, b] = block(lines, i);
    lines.splice(a, b - a);
    return lines;
  },
  /** Deletes every done task with its subtasks and notes; see doneBlocks for what stays. */
  removeDone: () => (lines) => {
    for (const [a, b] of doneBlocks(lines).reverse()) lines.splice(a, b - a);
    return lines;
  },
  add: (section, text) => (lines) => {
    const at = sectionEnd(lines, section);
    if (at < 0) return null;
    lines.splice(at, 0, `- [ ] ${text}`);
    return lines;
  },
  addSection: (title) => (lines) => {
    while (lines.length && lines[lines.length - 1].trim() === "") lines.pop();
    lines.push("", `## ${title}`, "");
    return lines;
  },
  /** Moves a task with its subtasks before or after another task, or to a section's end.
   *  Onto itself or its own subtask: nothing changes. */
  move: (task, to) => (lines) => {
    const i = findTask(lines, task);
    if (i < 0) return null;
    const [a, b] = block(lines, i);
    // The target is found before the task is cut out, while line numbers still hold.
    let at, prefix = "";
    if (to.section) {
      at = sectionEnd(lines, to.section);
      if (at < 0) return null;
    } else {
      const j = findTask(lines, to.task);
      if (j < 0) return null;
      if (j >= a && j < b) return lines;
      prefix = prefixOf(lines[j]);
      at = to.after ? block(lines, j)[1] : j;
    }
    // Swap the task's own indent for the target's; what is deeper stays as written (tabs too).
    // Blank lines and less indented ones can only be inside a code block.
    const own = prefixOf(lines[a]), base = indentOf(lines[a]);
    const moved = lines.slice(a, b).map((l) => l.trim() === "" ? l : prefix + (l.startsWith(own)
      ? l.slice(own.length) : " ".repeat(Math.max(0, indentOf(l) - base)) + l.trimStart()));
    lines.splice(a, b - a);
    lines.splice(at >= b ? at - (b - a) : at, 0, ...moved);
    return lines;
  },
};

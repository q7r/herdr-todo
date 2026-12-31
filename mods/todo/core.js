// The settings, the TODO file on disk and sending a task to an agent.
// Parsing and line edits are in text.js, settings in config.js, words in strings.js.
// Shared by the panel (main.js), the task menu (menu.js) and quick add (quick.js).
import { svg } from "gpui-kit";
import { readTextFile, writeTextFile, agents, knownAgents, panes, spaces, focused, hc, exec, run, notify, shared, setShared,
  home, appHome, keys, pickFiles } from "herdr";
import { applyEdit, ops, projectsOf, shortTag as shorten } from "./text.js";
import { MOD, DEFAULTS, parseConfig, withFile, dirOf } from "./config.js";
import { STRINGS } from "./strings.js";

export { TASK, HEADING, splitTags, parse, findTask, countRemovable, ops } from "./text.js";
export { MOD } from "./config.js";

// The settings as last read; loadConfig() fills them before anything touches the list.
let config = null;
const configPath = () => `${appHome()}/mods/${MOD}/config.json`;

/** Reads config.json. Returns what is wrong with it, or null. */
export async function loadConfig() {
  try {
    config = parseConfig(await readTextFile(configPath()), home());
    return null;
  } catch (e) {
    config = null; // never fall back to another file
    return tr().badConfig(configPath(), e?.message ?? e);
  }
}

/** The words in the chosen language. */
export const tr = () => STRINGS[config?.language ?? DEFAULTS.language];
/** The list's path; null until the settings are read, or when they are broken. */
export const listFile = () => config?.file ?? null;
export const shortTag = (tag) => shorten(tag, config?.projects ?? []);

/** The folder to watch, or null when it is too big to watch (the home folder): then poll. */
export function watchDir() {
  const dir = config && dirOf(config.file);
  return !dir || dir === home() || dir === "/" ? null : dir;
}

/** The list's text; null when there is no such file. */
export async function readList() {
  if (!config) throw new Error(await loadConfig() ?? "");
  return readTextFile(config.file);
}

/** Asks for the list's file and saves the choice in config.json (saving it reloads the mod). */
export async function chooseFile() {
  try {
    const file = (await pickFiles({ prompt: tr().choose }))?.[0];
    if (!file) return;
    const old = await readTextFile(configPath());
    await writeTextFile(configPath(), withFile(old, file), old);
  } catch (e) { notify({ title: "TODO", body: tr().writeFailed(e?.message ?? e), level: "error" }); }
}

/** Creates the list's file with one empty section; never replaces an existing one. */
export async function createFile() {
  try { await writeTextFile(config.file, `## ${tr().firstSection}\n\n`, null); }
  catch (e) { notify({ title: "TODO", body: tr().writeFailed(e?.message ?? e), level: "error" }); }
}

/** The person's own shortcut for an action in keys.json ("Ctrl+Shift+A"), or null. */
export function keyFor(action) {
  const k = keys().find((b) => b.section === "global" && b.action === action)?.keys;
  return k ? k.split("-").map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join("+") : null;
}

export function icon(name, size) {
  return svg(`mods/${MOD}/${name}.svg`).size(size).flex_none();
}

/** Applies edit(lines) to the file as it is now; see applyEdit. True when done. */
export async function change(edit) {
  try {
    const read = async () => {
      const text = await readList();
      if (text === null) throw new Error(tr().notFound(config.file));
      return text;
    };
    const done = await applyEdit(read, (text, old) => writeTextFile(config.file, text, old), edit);
    if (!done) notify({ title: "TODO", body: tr().changed });
    return done;
  } catch (e) {
    notify({ title: "TODO", body: tr().writeFailed(e?.message ?? e), level: "error" });
    return false;
  }
}

/** The agent's name for people: "claude" is "Claude". */
export function agentName() {
  const key = config?.agent ?? DEFAULTS.agent;
  return key.charAt(0).toUpperCase() + key.slice(1);
}

/** Where an agent runs, for people. */
export const placeOf = (a) => `${a.space_name} / ${a.tab_name || a.tab_index}`;

/** The running agents of the chosen kind. */
export function candidates() {
  const key = config?.agent ?? DEFAULTS.agent;
  return agents().filter((a) => a.program?.key === key || a.app === key || (key === "claude" && a.app === "claude-code"));
}

const inside = (dir, project) => Boolean(dir) && (dir === project || dir.startsWith(project + "/"));

// A space's `folder` is only where its next terminal starts and often names another
// project, so only live pane cwds count.

/** Agents working in a project folder (their pane's live cwd). */
function agentsIn(list, project) {
  const cwd = new Map(panes().map((p) => [p.pane, p.cwd]));
  return list.filter((a) => inside(cwd.get(a.pane), project));
}

/** The local space for a project: the one with most panes in its folder, else one named like it. */
function projectSpace(project, name) {
  const local = spaces().filter((s) => !s.machine);
  const spaceOf = new Map(local.flatMap((s) => s.tabs.map((t) => [t.id, s])));
  const count = new Map();
  for (const p of panes()) {
    const s = spaceOf.get(p.tab);
    if (s && inside(p.cwd, project)) count.set(s, (count.get(s) ?? 0) + 1);
  }
  const best = [...count].sort((a, b) => b[1] - a[1])[0]?.[0];
  return best ?? local.find((s) => s.name.toLowerCase() === name.toLowerCase()) ?? null;
}

function pickFrom(list) {
  const f = focused();
  const picked = shared("todo.target");
  return list.find((a) => a.address === picked)
    ?? list.find((a) => a.focused || a.address === f?.terminal)
    ?? list.find((a) => a.space === f?.space);
}

/** An agent working in a project folder: the hand-picked or focused one first, then an idle one. */
function projectAgent(project) {
  const here = agentsIn(candidates(), project);
  return pickFrom(here) ?? here.find((x) => x.status === "idle" || x.status === "done") ?? here[0] ?? null;
}

/** The project folder a task is tagged with, if it exists, or null. */
async function projectOf(text) {
  for (const dir of projectsOf(text, config?.projects ?? [])) {
    if (await exec("test", ["-d", dir]).then((r) => r.code === 0, () => false)) return dir;
  }
  return null;
}

/** The agent to send to. For a task tagged with a project: one in that folder.
 *  Otherwise, or if none is there: picked by hand if still alive, else the focused agent,
 *  else one in the focused space, else the first. */
export function targetAgent(project = null) {
  const all = candidates();
  return (project && projectAgent(project)) ?? pickFrom(all) ?? all[0] ?? null;
}

/** No agent in the project yet: start one with the task as its first message, in a new
 *  tab (shown at once) of the project's space, or in a new space for the project. */
async function startIn(project, text) {
  // How programs.json starts it ("run"); its name when the check fails.
  const known = await knownAgents().catch(() => []);
  const argv = known.find((p) => p.key === config.agent)?.run ?? [config.agent];
  const name = project.slice(project.lastIndexOf("/") + 1);
  const space = projectSpace(project, name);
  const args = { folder: project, argv, task: text };
  if (space) run("tab.new", { ...args, space: space.id, name: "TODO" });
  else run("space.new", { ...args, name });
  notify({ title: "TODO", body: tr().started(agentName(), project), level: "info" });
}

export function cycleTarget() {
  const list = candidates();
  if (!list.length) return;
  const i = list.findIndex((a) => a.address === targetAgent()?.address);
  setShared("todo.target", list[(i + 1) % list.length].address);
}

/** Sends a task ({ line, text }) to an agent; once it is on its way, marks it in progress. */
export async function send(section, task) {
  if (!config) return;
  const project = await projectOf(task.text);
  const text = tr().prompt({ task: task.text, section, project, file: config.file });
  if (project && !projectAgent(project)) {
    try { await startIn(project, text); }
    catch (e) { notify({ title: "TODO", body: tr().startFailed(agentName(), project, e?.message ?? e), level: "error" }); return; }
    await change(ops.start(task));
    return;
  }
  const a = targetAgent(project);
  if (!a) { notify({ title: "TODO", body: tr().noAgent(agentName()), level: "warning" }); return; }
  const r = await hc(["send", a.address, text]).catch((e) => ({ code: 1, stderr: String(e) }));
  if (r.code === 0) await change(ops.start(task));
  notify({
    title: "TODO",
    body: r.code === 0 ? tr().sent(placeOf(a)) : tr().sendFailed(r.stderr),
    level: r.code === 0 ? "info" : "error",
  });
}

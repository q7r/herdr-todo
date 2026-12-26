// The mod's settings, mods/todo/config.json. No herdr or gpui imports, so that
// tests/ can run it in plain Node (make test).
// Renamed the mod's folder? Change MOD, and "todo" in mod.json and keys.json.
export const MOD = "todo";

export const DEFAULTS = {
  file: "~/TODO.md",
  projects: [],
  agent: "claude",
  language: "en",
};
export const LANGUAGES = ["en", "uk"];

/** "~" and "~/..." in the home folder; no slash at the end. Null if it is not an absolute path. */
export function expand(path, home) {
  const p = path === "~" || path.startsWith("~/") ? home + path.slice(1) : path;
  if (!/^(\/|[A-Za-z]:[\\/])/.test(p)) return null;
  return p.length > 1 ? p.replace(/[\\/]+$/, "") || "/" : p;
}

/** The settings in config.json's text (null: no file), with the defaults filled in.
 *  Throws an Error that says what is wrong: better than editing some other file. */
export function parseConfig(text, home) {
  const raw = text === null || !text.trim() ? {} : JSON.parse(text);
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) throw new Error("expected an object");
  const c = { ...DEFAULTS, ...raw };
  const path = (key, value) => {
    const p = typeof value === "string" ? expand(value, home) : null;
    if (!p) throw new Error(`"${key}": expected an absolute path or ~/..., got ${JSON.stringify(value)}`);
    return p;
  };
  if (!Array.isArray(c.projects)) throw new Error('"projects": expected a list of folders');
  if (typeof c.agent !== "string" || !c.agent) throw new Error('"agent": expected a name like "claude"');
  if (!LANGUAGES.includes(c.language)) throw new Error(`"language": expected one of ${LANGUAGES.join(", ")}`);
  return {
    file: path("file", c.file),
    projects: c.projects.map((p) => path("projects", p)),
    agent: c.agent,
    language: c.language,
  };
}

/** config.json's text with another list file; the other settings stay as written. */
export function withFile(text, file) {
  const raw = text?.trim() ? JSON.parse(text) : {};
  return `${JSON.stringify({ ...raw, file }, null, 2)}\n`;
}

/** The folder a file is in. */
export function dirOf(file) {
  return file.replace(/[\\/][^\\/]*$/, "") || "/";
}

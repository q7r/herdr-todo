// TODO panel: a markdown checklist by its ## sections. Tick, add, edit
// (double-click or the menu), drag to reorder or move between sections,
// right-click for a menu, ▶ to send a task to an agent.
// The same mod opened as an overlay is the task menu (props.menu) or quick add.
import { View, div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { watchFolder, theme, checking, nextCommand, props, openOverlay, shared, run, layout } from "herdr";
import { MOD, icon, parse, change, ops, findTask, countRemovable, targetAgent, cycleTarget, send, splitTags, shortTag, tr, keyFor, agentName, placeOf,
  loadConfig, readList, listFile, watchDir, chooseFile, createFile } from "./core.js";
import { TaskMenu } from "./menu.js";
import { QuickAdd } from "./quick.js";

// The layout column the tab-bar button shows and hides (see README.md for the nodes).
const PANEL = "todo-panel";
// The person's shortcuts, as bound in their keys.json now; null when unbound.
const keyToggle = () => keyFor(`layout.toggle:${PANEL}`), keyQuick = () => keyFor(`mod.open:${MOD}`);
const keysHint = (first) => [first, keyToggle() && tr().keyToggle(keyToggle()), keyQuick() && tr().keyQuick(keyQuick())]
  .filter(Boolean).join(" · ") || "TODO";
const findNode = (node, id) => node?.id === id ? node
  : (node?.children ?? []).reduce((found, child) => found ?? findNode(child, id), null);

export default class Todo extends View {
  init(_props, cx) {
    const p = props();
    if (p?.overlay) {
      if (p.menu === "task") this.menu = new TaskMenu(p, cx);
      else this.quick = new QuickAdd(cx);
      return;
    }
    // "sidebar" (a block in a sidebar list), "panel" (the hidden left panel,
    // looks like Files/Changes) or "button" (the tab-bar toggle for that panel).
    this.part = p?.part ?? "sidebar";
    if (this.part === "button") { // only needs the language
      cx.spawn(async (cx) => { await loadConfig(); cx.notify(); });
      return;
    }
    this.text = null;
    this.missing = false; // the settings are fine, but there is no such file
    this.error = null;
    this.showDone = localStorage.getItem("showDone") !== "0";
    this.addTo = null; // section index, or "section" for a new section
    this.editing = null; // the task being edited
    this.folded = new Set(JSON.parse(localStorage.getItem("folded") ?? "[]"));
    this.sure = null; // set while "delete all done" waits for its second click
    this.hovered = null;
    this.pressed = null; // the task a drag started on
    this.over = null; // { task, after } or { section }

    this.input = InputState.new({ placeholder: "" });
    this.input.on("submit", (_e, cx) => this.submit(cx));
    // Leaving an empty field closes it; a typed draft stays.
    this.input.on("blur", (_e, cx) => {
      if (this.addTo !== null && !this.input.value().trim()) { this.addTo = null; cx.notify(); }
    });

    this.editInput = InputState.new({ placeholder: "" });
    this.editInput.on("submit", (_e, cx) => this.saveEdit(cx));
    this.editInput.on("blur", (_e, cx) => this.saveEdit(cx));

    this.handle = cx.focus_handle();
    if (checking()) { cx.spawn((cx) => this.reload(cx)); return; }
    cx.spawn(async (cx) => {
      for (;;) {
        await this.reload(cx);
        // A folder that cannot be watched (too big, not there yet, the home folder) is polled.
        const dir = watchDir();
        try { if (!dir) throw new Error("poll"); await watchFolder(dir); }
        catch { await new Promise((r) => cx.timer.after(5000, r)); }
      }
    });
    cx.timer.every(15000, (cx) => this.reload(cx)); // fallback for sync tools
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        if (c === "reload" || c === `${MOD}.reload`) await this.reload(cx);
        if (c === "choose-file" || c === `${MOD}.choose-file`) await chooseFile();
        // The menu's "Edit" leaves the task in shared state.
        if (c === "edit" || c === `${MOD}.edit`) { const req = shared("todo.edit"); if (req) this.startEdit(cx, req.task); }
      }
    });
  }

  async reload(cx) {
    const before = JSON.stringify([this.text, this.error, this.missing]);
    try {
      this.error = await loadConfig();
      const t = this.error ? null : await readList();
      this.missing = !this.error && t === null;
      if (this.missing) this.error = tr().notFound(listFile());
      this.text = t;
    } catch (e) { this.text = null; this.missing = false; this.error = e?.message ?? String(e); }
    // Redrawing a mod redraws the window, so only when something changed.
    if (JSON.stringify([this.text, this.error, this.missing]) !== before) cx.notify();
  }

  // What a render needs from the text, worked out once per text: every hover redraws the
  // panel, and herdr interrupts a render that takes too long.
  parsed() {
    if (this.cache?.text !== this.text) {
      const sections = parse(this.text);
      for (const x of sections.flatMap((s) => s.tasks)) x.words = splitTags(x.text);
      this.cache = { text: this.text, sections, removable: countRemovable(this.text) };
    }
    return this.cache;
  }

  run(cx, edit, then) {
    cx.spawn(async (cx) => {
      await change(edit);
      await this.reload(cx);
      then?.(cx);
    });
  }

  submit(cx) {
    const value = this.input.value().trim();
    const where = this.addTo;
    this.input.set_value("");
    // Enter on an empty field closes it; otherwise it stays open for the next task.
    if (!value || where === null) { this.addTo = null; this.input.blur(); cx.notify(); return; }
    cx.notify();
    if (where === "section") {
      this.run(cx, ops.addSection(value), (cx) => {
        // Straight on to the new section's first task.
        this.addTo = parse(this.text ?? "").length - 1;
        this.input.focus();
        cx.notify();
      });
      return;
    }
    const s = parse(this.text ?? "")[where];
    if (s) this.run(cx, ops.add(s, value));
  }

  startAdd(cx, where) {
    if (this.addTo !== where) this.input.set_value("");
    this.addTo = where;
    this.input.focus();
    cx.notify();
  }

  startEdit(cx, task) {
    // Find it in the file as it is now; lines may have moved.
    const i = findTask((this.text ?? "").split("\n"), task);
    if (i < 0) return;
    this.editing = { line: i, text: task.text };
    this.editInput.set_value(task.text);
    this.editInput.set_selected_range({ start: 0, end: task.text.length });
    this.editInput.focus();
    cx.notify();
  }

  saveEdit(cx) {
    const task = this.editing;
    if (!task) return;
    this.editing = null;
    const text = this.editInput.value().trim();
    cx.notify();
    if (text && text !== task.text) this.run(cx, ops.rename(task, text));
  }

  cancelEdit(cx) {
    this.editing = null;
    this.editInput.blur();
    cx.notify();
  }

  openMenu(s, x, sections) {
    openOverlay({
      mod: MOD, kind: "popup", width: 240,
      height: 31 * (x.done ? 4 : x.doing ? 6 : 5) + 28 * Math.max(0, sections.length - 1) + 20,
      props: { menu: "task", task: { line: x.line, text: x.text, done: x.done, doing: x.doing }, section: s.title,
        sections: sections.filter((o) => o.line >= 0 || o.title === "").map((o) => ({ title: o.title, line: o.line })) },
    });
  }

  // Drag and drop, as the Spaces list does it: press, move over a target, release.
  dragOver(cx, target) {
    if (this.pressed === null) return;
    const same = JSON.stringify(this.over) === JSON.stringify(target);
    if (!same) { this.over = target; cx.notify(); }
  }

  drop(cx) {
    const from = this.pressed, to = this.over;
    this.pressed = this.over = null;
    cx.notify();
    if (!from || !to || to.task?.line === from.line) return;
    this.run(cx, ops.move(from, to));
  }

  cancelDrag(cx) {
    if (this.pressed === null) return;
    this.pressed = this.over = null;
    cx.notify();
  }

  fold(cx, key) {
    if (this.folded.has(key)) this.folded.delete(key); else this.folded.add(key);
    localStorage.setItem("folded", JSON.stringify([...this.folded]));
    cx.notify();
  }

  // Folds every section, or opens them all when all are folded.
  foldAll(cx, keys) {
    const allFolded = keys.length > 0 && keys.every((k) => this.folded.has(k));
    this.folded = allFolded ? new Set() : new Set(keys);
    localStorage.setItem("folded", JSON.stringify([...this.folded]));
    cx.notify();
  }

  hover(id) {
    return (over, cx) => {
      if (over) this.hovered = id;
      else if (this.hovered === id) this.hovered = null;
      cx.notify();
    };
  }

  // Styled after sheet-side: 26px square icon buttons, 30px rows, rounded 7.
  button(t, id, name, label, action, size = 15) {
    return h_flex().id(id).size(26).flex_none().items_center().justify_center().rounded(7)
      .text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.foreground)).cursor_pointer().tooltip(label)
      .on_click((e, cx) => { cx.stop_propagation(); action(cx); }).child(icon(name, size));
  }

  // Deletes all done tasks on the second click: the first one asks, for 4 seconds.
  removeDone(cx) {
    if (this.sure) {
      this.sure = null;
      cx.notify();
      this.run(cx, ops.removeDone());
      return;
    }
    const sure = this.sure = {};
    cx.notify();
    cx.timer.after(4000, (cx) => { if (this.sure === sure) { this.sure = null; cx.notify(); } });
  }

  removeDoneButton(t, n) {
    if (!this.sure) return this.button(t, "todo-remove-done", "trash", tr().removeDone(n), (cx) => this.removeDone(cx));
    return h_flex().id("todo-remove-done-sure").h(26).px(6).gap(4).flex_none().items_center().rounded(7)
      .bg(t.selected).text_color(t.blocked).cursor_pointer().tooltip(tr().removeDoneSure(n))
      .on_click((_e, cx) => { cx.stop_propagation(); this.removeDone(cx); })
      .child(icon("trash", 15)).child(`${n}?`);
  }

  // The tab-bar toggle for the left panel, drawn like sheet-tabs' Files/Changes
  // buttons (28 high in the 35-high tab strip at the bottom of the 46 px bar).
  toggleButton(t) {
    const node = findNode(layout(), PANEL);
    const on = Boolean(node) && !node.hidden; // a shown node may have no `hidden` at all
    return h_flex().size_full().pl(11).items_end()
      .child(h_flex().h(35).flex_none().items_center()
        .child(h_flex().id("todo-toggle").h(28).px(9).gap(6).flex_none().items_center().rounded(7)
          .text_size(12.5).when(on, el => el.bg(t.selected)).text_color(on ? t.foreground : t.muted)
          .hover(s => s.bg(t.hover)).accessibility_label("TODO")
          .tooltip(keysHint(on ? tr().hidePanel : tr().showPanel))
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click((_e, cx) => { cx.stop_propagation(); run("layout.toggle", { id: PANEL }); })
          .child(icon("list-checks", 14)).child("TODO")));
  }

  // The open field: a task row with the field where the text goes.
  inputRow(t, placeholder) {
    return h_flex().id("todo-input").h(30).px(8).gap(7).rounded(7).flex_none().items_center().bg(t.hover)
      .tooltip(tr().inputHint(placeholder))
      .on_key_down((e, cx) => {
        if (e.key !== "escape") return;
        this.input.set_value(""); this.addTo = null; this.input.blur(); cx.stop_propagation(); cx.notify();
      })
      .child(div().flex_none().text_color(t.accent).child(icon("plus", 15)))
      .child(Input.new(this.input).flex_1().min_w(0).h(28).text_size(13).text_color(t.foreground));
  }

  // The always-there row at a section's end: one click and type.
  addRow(t, id, label, where) {
    return h_flex().id(id).h(30).px(8).gap(7).rounded(7).flex_none().items_center()
      .text_color(t.dim).opacity(0.75).cursor_pointer()
      .hover(st => st.bg(t.hover).text_color(t.foreground).opacity(1))
      .tooltip(where === "section" || !keyQuick() ? label : tr().fromAnywhere(label, keyQuick()))
      .on_click((_e, cx) => this.startAdd(cx, where))
      .child(icon("plus", 15)).child(div().truncate().child(label));
  }

  // Shown instead of the list while its file is missing.
  setupRow(t, id, name, label, action) {
    return h_flex().id(id).h(30).px(8).gap(7).rounded(7).flex_none().items_center()
      .text_color(t.foreground).hover(st => st.bg(t.hover)).cursor_pointer()
      .on_click((_e, cx) => { cx.spawn(async (cx) => { await action(); await this.reload(cx); }); })
      .child(icon(name, 15).text_color(t.accent)).child(div().truncate().child(label));
  }

  heading(t, all, left, keys = []) {
    const a = targetAgent();
    const allFolded = keys.length > 0 && keys.every((k) => this.folded.has(k));
    const panel = this.part === "panel";
    const removable = this.text === null ? 0 : this.parsed().removable;
    // In the panel: the 32 pt header of the bare Files/Changes panels.
    return h_flex().flex_none().items_center().justify_between().font_medium()
      .when(panel, el => el.h(32).pl(14).pr(8).text_size(12.5).text_color(t.foreground))
      .when(!panel, el => el.h(30).mx(8).mt(6).px(8).text_size(11.5).text_color(t.dim))
      .child(h_flex().id("todo-title").gap(6).items_center().tooltip(keysHint()).child("TODO")
        .when(all > 0, el => el.child(div().text_color(t.dim).opacity(0.8).child(String(left)))))
      .child(h_flex().gap(0).items_center()
        .child(this.button(t, "todo-target", "bot",
          a ? tr().sendingTo(placeOf(a), agentName()) : tr().noAgent(agentName()),
          (cx) => { cycleTarget(); cx.notify(); }))
        .when(keys.length > 1, el => el.child(this.button(t, "todo-fold-all",
          allFolded ? "chevrons-expand" : "chevrons-collapse",
          allFolded ? tr().unfoldAll : tr().foldAll, (cx) => this.foldAll(cx, keys))))
        .child(this.button(t, "todo-show-done", "list-checks", this.showDone ? tr().hideDone : tr().showDone,
          (cx) => { this.showDone = !this.showDone; localStorage.setItem("showDone", this.showDone ? "1" : "0"); cx.notify(); }))
        .when(removable > 0, el => el.child(this.removeDoneButton(t, removable)))
        .child(this.button(t, "todo-add-section", "plus", tr().newSection, (cx) => this.startAdd(cx, "section"))));
  }

  sectionHeader(t, s, si, key, open, left) {
    const id = `sec-${si}`;
    const target = this.pressed !== null && this.over?.section?.title === s.title;
    return h_flex().id(id).mt(4).h(26).px(8).gap(7).flex_none().items_center().text_size(11.5)
      .text_color(left ? t.dim : t.muted).rounded(7).hover(st => st.bg(t.hover)).cursor_pointer()
      .when(target, el => el.bg(t.selected).text_color(t.foreground))
      .on_hover(this.hover(id))
      .on_click((_e, cx) => { if (this.pressed === null) this.fold(cx, key); })
      .on_mouse_move((_e, cx) => this.dragOver(cx, { section: { title: s.title, line: s.line } }))
      .on_mouse_up("left", (_e, cx) => this.drop(cx))
      .tooltip(open ? tr().foldSection : tr().unfoldSection)
      .child(div().font_medium().truncate().child(s.title || tr().noSection))
      .child(div().text_color(t.dim).child(String(left)))
      .child(div().flex_1())
      .child(icon(open ? "chevron-down" : "chevron-right", 11));
  }

  editRow(t, x) {
    return h_flex().id(`edit-${x.line}`).h(30).pl(8 + x.indent * 7).pr(8).gap(7).rounded(7).flex_none().items_center().bg(t.hover)
      .tooltip(tr().editHint)
      .on_key_down((e, cx) => { if (e.key === "escape") { cx.stop_propagation(); this.cancelEdit(cx); } })
      .child(div().flex_none().text_color(t.accent).child(icon("square-pen", 15)))
      .child(Input.new(this.editInput).flex_1().min_w(0).h(28).text_size(13).text_color(t.foreground));
  }

  // The task's words, then its Obsidian tags as quiet labels (a project tag shortened to its folder).
  taskText(t, x) {
    const { title, tags } = x.words;
    return h_flex().flex_1().min_w(0).gap(6).items_center()
      .child(div().min_w(0).truncate().text_color(x.done ? t.dim : t.foreground)
        .when(x.done, el => el.line_through()).child(title))
      .children(tags.map((tag) => div().flex_none().text_size(11.5).text_color(x.done ? t.dim : t.accent).opacity(0.8)
        .child(`#${shortTag(tag)}`)));
  }

  taskRow(t, s, x, sections) {
    if (this.editing?.line === x.line) return this.editRow(t, x);
    const id = `row-${x.line}`;
    const hovered = this.hovered === id && this.pressed === null;
    const dragging = this.pressed?.line === x.line;
    const target = this.pressed !== null && !dragging && this.over?.task?.line === x.line ? this.over : null;
    const me = { line: x.line, text: x.text };
    return h_flex().id(id).relative().h(30).pl(8 + x.indent * 7).pr(8).gap(7).rounded(7).flex_none().items_center()
      .hover(st => st.bg(t.hover)).tooltip(x.text)
      .when(dragging, el => el.opacity(0.5))
      .when(Boolean(target), el => el.child(div().absolute().left(0).right(0).h(2).bg(t.accent)
        .when(target.after, line => line.bottom(0)).when(!target.after, line => line.top(0))))
      .on_hover(this.hover(id))
      .on_mouse_down("left", () => { this.pressed = me; this.over = null; })
      .on_mouse_move((_e, cx) => {
        if (this.pressed && this.pressed.line !== x.line) this.dragOver(cx, { task: me, after: this.pressed.line < x.line });
      })
      .on_mouse_up("left", (_e, cx) => this.drop(cx))
      .on_mouse_down("right", () => this.openMenu(s, x, sections))
      .on_click((e, cx) => { if (e.click_count === 2) this.startEdit(cx, me); })
      .child(div().id(`tick-${x.line}`).flex_none().cursor_pointer()
        .text_color(x.done ? t.done : x.doing ? t.working : t.dim).hover(st => st.text_color(t.foreground))
        .on_click((_e, cx) => { cx.stop_propagation(); this.run(cx, ops.toggle(me)); })
        .when(x.doing, el => el.tooltip(tr().inProgress))
        .child(icon(x.done ? "square-check" : x.doing ? "square-dot" : "square", 15)))
      .child(this.taskText(t, x))
      .when(hovered && !x.done, el => el.child(
        div().id(`send-${x.line}`).p(2).rounded(4).flex_none().text_color(t.dim).cursor_pointer()
          .hover(st => st.bg(t.selected).text_color(t.working)).tooltip(tr().runIn(agentName()))
          .on_click((_e, cx) => { cx.stop_propagation(); send(s.title, me); })
          .child(icon("play", 12))));
  }

  render(cx) {
    const t = theme();
    if (this.menu) return this.menu.render(t);
    if (this.quick) return this.quick.render(t);
    if (this.part === "button") return this.toggleButton(t);

    const root = v_flex().id("todo").track_focus(this.handle).size_full().min_h(0).text_size(13).text_color(t.foreground);

    if (this.text === null) {
      return root.child(this.heading(t, 0, 0))
        .child(div().id("todo-error").px(16).text_size(12).line_height("18px").text_color(t.dim)
          .cursor_pointer().tooltip(tr().retry).on_click((_e, cx) => { cx.spawn((cx) => this.reload(cx)); })
          .child(this.error ?? tr().reading))
        .when(this.missing, el => el.child(v_flex().px(8).pt(8).gap(2)
          .child(this.setupRow(t, "todo-choose", "folder-input", tr().chooseFile, () => chooseFile()))
          .child(this.setupRow(t, "todo-create", "plus", tr().createFile, () => createFile()))));
    }

    const { sections } = this.parsed();
    const all = sections.flatMap((s) => s.tasks);
    const left = all.filter((x) => !x.done).length;

    const rows = sections.flatMap((s, si) => {
      const key = s.title || "";
      const open = !this.folded.has(key);
      const shown = s.tasks.filter((x) => this.showDone || !x.done || this.editing?.line === x.line);
      const out = [this.sectionHeader(t, s, si, key, open, s.tasks.filter((x) => !x.done).length)];
      if (open || this.addTo === si) {
        out.push(...shown.map((x) => this.taskRow(t, s, x, sections)));
        out.push(this.addTo === si
          ? this.inputRow(t, tr().newTaskIn(s.title || tr().noSection))
          : this.addRow(t, `add-${si}`, tr().addTask, si));
      }
      return out;
    });
    rows.push(this.addTo === "section"
      ? this.inputRow(t, tr().newSection)
      : this.addRow(t, "add-section", tr().newSection, "section").mt(4));

    return root.child(this.heading(t, all.length, left, sections.map((s) => s.title || "")))
      .child(v_flex().id("todo-list").flex_1().min_h(0).px(8).pb(6)
        .overflow_y_scrollbar().mode("hover").children(rows)
        .on_window_mouse_up("left", (_e, cx) => { if (this.pressed && !this.over) this.cancelDrag(cx); })
        .on_window_mouse_move((e, cx) => { if (e.pressed_button !== "left") this.cancelDrag(cx); }));
  }
}

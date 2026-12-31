// A task's right-click menu, opened by the panel as a popup of this mod:
// props { menu: "task", task: {line, text, done, doing}, section, sections: [{title, line}] }.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, closeOverlay, run, setShared } from "herdr";
import { MOD, icon, change, ops, send, tr, agentName } from "./core.js";

export class TaskMenu {
  constructor(options, cx) {
    this.options = options;
    this.at = 0;
    this.moving = false;
    this.busy = false; // an action is running; a second click must not repeat it
    this.focus = cx.focus_handle();
    this.focus.focus();
  }

  close() { closeOverlay(props().overlay); }

  items() {
    const { task, section, sections } = this.options;
    // Close only after the work is done: herdr cancels what a closed overlay left unfinished.
    const act = (fn) => async () => {
      if (this.busy) return;
      this.busy = true;
      try { await fn(); } finally { this.close(); }
    };
    return [
      // The panel does the editing, so the menu closes first and leaves it the keyboard.
      { label: tr().edit, icon: "square-pen", action: () => {
        if (this.busy) return;
        this.close();
        setShared("todo.edit", { task, at: Date.now() });
        run(`${MOD}.edit`);
      } },
      ...(task.done ? [] : [{ label: tr().runIn(agentName()), icon: "play", action: act(() => send(section, task)) }]),
      { label: task.done ? tr().markOpen : tr().markDone, icon: task.done ? "square" : "square-check",
        action: act(() => change(ops.toggle(task))) },
      ...(task.doing ? [{ label: tr().markStopped, icon: "square", action: act(() => change(ops.stop(task))) }] : []),
      { label: tr().moveTo, icon: "folder-input", submenu: true, action: () => { this.moving = !this.moving; } },
      ...(this.moving ? sections.filter((s) => s.title !== section).map((s) => ({
        label: s.title || tr().noSection, icon: "chevron-right", nested: true,
        action: act(() => change(ops.move(task, { section: s }))),
      })) : []),
      { label: tr().remove, icon: "trash", danger: true, separated: true, action: act(() => change(ops.remove(task))) },
    ];
  }

  render(t) {
    const menu = this.items();
    this.at = Math.min(this.at, menu.length - 1);
    return v_flex().id("todo-menu").track_focus(this.focus).w_full().min_h(0).p(5).bg(t.popover).text_size(12.8)
      .on_key_down((e, cx) => {
        if (e.key === "escape") {
          if (this.moving) this.moving = false; else this.close();
        } else if (e.key === "up" || e.key === "down") {
          this.at = (this.at + (e.key === "down" ? 1 : menu.length - 1)) % menu.length;
        } else if (e.key === "enter") menu[this.at]?.action();
        else return;
        cx.stop_propagation();
        cx.notify();
      })
      .children(menu.flatMap((item, i) => {
        const row = h_flex().id(`todo-menu-${i}`).h(31).px(8).gap(9).rounded(7).items_center().flex_none()
          .when(Boolean(item.nested), el => el.pl(24).h(28))
          .text_color(item.danger ? t.blocked : t.foreground)
          .when(i === this.at, el => el.bg(t.selected)).hover(s => s.bg(t.hover)).cursor_pointer()
          .on_click((_e, cx) => { this.at = i; item.action(); cx.notify(); })
          .child(icon(item.icon, item.nested ? 11 : 14).text_color(item.danger ? t.blocked : t.muted))
          .child(div().flex_1().truncate().child(item.label))
          .when(Boolean(item.submenu), el => el.child(icon(this.moving ? "chevron-down" : "chevron-right", 11).text_color(t.dim)));
        return item.separated ? [v_flex().flex_none().child(div().mx(7).my(4).h(1).bg(t.border)).child(row)] : [row];
      }));
  }
}

// Quick add: a popup from anywhere (mod.open:todo, bound to a key), type and Enter.
// ↑/↓ or a click picks the section; Enter adds and stays open for the next; Esc closes.
import { div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { props, closeOverlay, shared, setShared } from "herdr";
import { icon, parse, change, ops, readList, loadConfig, listFile, tr } from "./core.js";

export class QuickAdd {
  constructor(cx) {
    this.sections = [];
    this.pick = shared("todo.quickSection") ?? null; // a section title
    this.added = [];
    this.error = null;
    this.input = InputState.new({ placeholder: tr().newTask });
    this.input.on("submit", (_e, cx) => this.submit(cx));
    this.input.focus();
    cx.timer.after(150, () => this.input.focus());
    this.load(cx);
  }

  load(cx) {
    cx.spawn(async (cx) => {
      try {
        this.error = await loadConfig();
        const text = this.error ? null : await readList();
        if (!this.error && text === null) this.error = tr().notFound(listFile());
        this.sections = parse(text ?? "");
      } catch (e) { this.error = e?.message ?? String(e); }
      cx.notify();
    });
  }

  current() {
    return this.sections.find((s) => s.title === this.pick) ?? this.sections[0] ?? { title: "", line: -1 };
  }

  step(by) {
    if (!this.sections.length) return;
    const i = this.sections.indexOf(this.current());
    this.pick = this.sections[(i + by + this.sections.length) % this.sections.length].title;
    setShared("todo.quickSection", this.pick);
  }

  submit(cx) {
    const text = this.input.value().trim();
    if (!text) { closeOverlay(props().overlay); return; }
    const s = this.current();
    this.input.set_value("");
    cx.spawn(async (cx) => {
      if (await change(ops.add(s, text))) this.added.push(`${s.title || tr().noSection}: ${text}`);
      this.load(cx);
      cx.notify();
    });
  }

  render(t) {
    const cur = this.current();
    return v_flex().id("todo-quick").w_full().p(12).gap(10).bg(t.popover).text_color(t.foreground).text_size(13)
      .on_key_down((e, cx) => {
        if (e.key === "up" || e.key === "down") { this.step(e.key === "down" ? 1 : -1); cx.stop_propagation(); cx.notify(); }
        else if (e.key === "escape") { closeOverlay(props().overlay); cx.stop_propagation(); }
      })
      .child(h_flex().h(34).px(10).gap(8).items_center().rounded(8).bg(t.hover)
        .child(div().text_color(t.accent).child(icon("plus", 15)))
        .child(Input.new(this.input).flex_1().min_w(0).h(30).text_size(13.5).text_color(t.foreground)))
      .child(h_flex().flex_wrap().gap(5).items_center()
        .child(div().text_size(11.5).text_color(t.dim).mr(2).child(tr().section))
        .children(this.sections.map((s, i) => {
          const on = s === cur;
          return div().id(`quick-sec-${i}`).h(22).px(8).flex().items_center().rounded(6).text_size(12)
            .bg(on ? t.selected : t.hover).text_color(on ? t.foreground : t.muted).cursor_pointer()
            .hover((st) => st.text_color(t.foreground))
            .on_click((_e, cx) => { this.pick = s.title; setShared("todo.quickSection", s.title); this.input.focus(); cx.notify(); })
            .child(s.title || tr().noSection);
        })))
      .child(div().text_size(11.5).text_color(t.dim)
        .child(this.error ?? (this.added.length ? `✓ ${this.added.at(-1)}${this.added.length > 1 ? `  (+${this.added.length - 1})` : ""}`
          : tr().quickHint)));
  }
}

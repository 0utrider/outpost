/**
 * The Outpost Panel: one window for the settings of every Outrider module.
 *
 * Nothing is stored until Save, which writes only what changed, in every module at once. Edits live in
 * `#drafts`, so they survive moving between pages. The menu, the page and the footer are drawn apart:
 * editing a field never redraws the page it is on.
 *
 * The layout is inspired by Animater (https://github.com/roi007leaf/animater) by roi007leaf and
 * contributors, GPL-3.0. The code is our own.
 */
import { bannerHtml, bannersFor, dismiss, followLink } from "./banners.js";
import { DATA_ID, PACKAGE_ID } from "./constants.js";
import { family, infoOf, nameOf, otherSystems, refresh, SITE, statusOf } from "./family.js";
import { readRow, rowHtml } from "./fields.js";
import { hasMacros, showMacros } from "./macros.js";
import { frameHtml, legacyHtml, legacyMenus, offHtml, otherHtml, shortHtml, supportInfo, systemNames } from "./pages.js";
import { declarationOf, fieldsIn, hasValue, onRegister, registeredIds } from "./registry.js";
import { getSetting, setSetting } from "./settings.js";
import { attempt, esc, hintText, icon, sameValue, T, text, webUrl } from "./util.js";

const { ApplicationV2, DialogV2 } = foundry.applications.api;
const FRAME_WAIT = 4000;

const keyOf = (id, key) => `${id}\u0000${key}`;
const scopeOf = (id, key) => game.settings.settings.get(`${id}.${key}`)?.scope;

/** GM-only fields, and any world setting, are left out for players: they could not save them. */
const canSee = (id, f) => game.user.isGM || (!f.gm && !(hasValue(f) && scopeOf(id, f.key) === "world"));
const moduleOn = (ids) => [ids].flat().every((id) => game.modules.get(id)?.active);
const visible = (id, section) => fieldsIn(section).filter((f) => canSee(id, f) && (!f.needsModule || moduleOn(f.needsModule)));
/** What a page or a group says about itself: `{ usable, note, link }`, or null. */
const statusFrom = (x) => (x?.status ? attempt("status", () => x.status(), null) : null);
/** Whether a field sits on a page or in a group that cannot be used now. */
const isOffIn = (section) => {
  const page = statusFrom(section)?.usable === false;
  const groups = new Set(page ? [] : section.groups.filter((g) => statusFrom(g)?.usable === false));
  return (f) => page || [...groups].some((g) => g.fields?.includes(f));
};
const sectionsOf = (id) => (declarationOf(id)?.sections ?? []).filter((s) => (game.user.isGM || !s.gm) && (s.html || visible(id, s).length));

export class OutpostPanel extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "outrider-outpost-panel",
    classes: ["oop-panel"],
    window: { title: "OUTPOST.Title", icon: "oop-menu-icon", resizable: true },
    position: { width: 1040, height: 680 },
    actions: {
      go: OutpostPanel.#onGo,
      menu: OutpostPanel.#onMenu,
      more: OutpostPanel.#onMore,
      save: OutpostPanel.#onSave,
      resetField: OutpostPanel.#onResetField,
      resetModule: OutpostPanel.#onResetModule,
      fieldButton: OutpostPanel.#onFieldButton,
      footerButton: OutpostPanel.#onFooterButton,
      bannerLink: OutpostPanel.#onBannerLink,
      bannerClose: OutpostPanel.#onBannerClose,
      openUrl: OutpostPanel.#onOpenUrl,
      copyManifest: OutpostPanel.#onCopyManifest,
      macros: OutpostPanel.#onMacros,
      support: OutpostPanel.#onSupport,
      check: OutpostPanel.#onCheck,
      manageModules: () => new foundry.applications.sidebar.apps.ModuleManagement().render({ force: true }),
      legacyMenu: OutpostPanel.#onLegacyMenu,
    },
  };

  static #instance = null;

  /** Opens the panel, or brings it to the front, at a module's page. */
  static open(id, section) {
    const panel = (OutpostPanel.#instance ??= new OutpostPanel());
    if (id) panel.#place(id, section);
    if (panel.rendered) {
      if (panel.minimized) panel.maximize();
      panel.bringToFront();
      if (id) panel.#draw();
    } else panel.render({ force: true });
    return panel;
  }

  #mod = DATA_ID;
  #section = null;
  #query = "";
  #drafts = new Map(); // keyOf() -> { id, f, value, mode, cleared, elsewhere }
  #banners = [];
  #hooks = [];
  #frameTimer = null;
  #saving = false;

  // --- drawing ------------------------------------------------------------------------------------------

  async _prepareContext() {
    return {};
  }

  async _renderHTML() {
    const root = document.createElement("div");
    root.className = "oop-root";
    root.innerHTML = `
      <header class="oop-top">
        <button type="button" class="oop-menubtn" data-action="menu" aria-label="${esc(T("ShowMenu"))}" aria-expanded="false">${icon("fa-solid fa-bars")}</button>
        <img class="oop-logo" alt="">
        <input type="search" class="oop-search" placeholder="${esc(T("Search"))}" aria-label="${esc(T("Search"))}" autocomplete="off" spellcheck="false">
        <p>${esc(T(game.user.isGM ? "NoteGM" : "Note"))}</p>
      </header>
      <div class="oop-body"><nav class="oop-nav" aria-label="${esc(T("Menu.Modules"))}"><div class="oop-list"></div><div class="oop-navfoot"></div></nav><section class="oop-page"></section></div>
      <footer class="oop-foot"></footer>`;
    return root;
  }

  _replaceHTML(result, content) {
    content.replaceChildren(result);
  }

  _onFirstRender(context, options) {
    super._onFirstRender?.(context, options);
    const el = this.element;
    // The wheel scrolls the page, it never edits a value.
    el.addEventListener("wheel", (event) => {
      if (!event.target.closest?.("select, input[type=range], input[type=number], range-picker")) return;
      event.stopImmediatePropagation();
      event.target.blur?.();
    }, { capture: true, passive: true });
    for (const type of ["input", "change"]) el.addEventListener(type, (event) => this.#onEdit(event));
    window.addEventListener("message", this.#onMessage);
    const on = (name, fn) => this.#hooks.push([name, Hooks.on(name, fn)]);
    // The first time a world setting is stored Foundry creates it, after that it updates it.
    for (const name of ["createSetting", "updateSetting"]) on(name, (setting) => this.#onElsewhere(setting?.key));
    on("clientSettingChanged", (key) => this.#onElsewhere(key));
    refresh().then((done) => done && this.#drawIfIdle());
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    this.#draw();
  }

  /** Points at a page that exists for this user. */
  #place(id, section) {
    const { active, off, none } = family();
    const known = id === DATA_ID || active.includes(id) || (game.user.isGM && [...off, ...none].includes(id));
    this.#mod = known ? id : DATA_ID;
    this.#section = section ?? null;
    this.#query = "";
  }

  #current() {
    const list = sectionsOf(this.#mod);
    return list.find((s) => s.id === this.#section) ?? list[0];
  }

  #draw() {
    const el = this.element;
    if (!el) return;
    this.#section = this.#current()?.id ?? null;
    el.querySelector(".oop-logo").src = infoOf(this.#mod).image;
    const search = el.querySelector(".oop-search");
    if (search.value !== this.#query) search.value = this.#query;
    this.#drawNav();
    this.#drawPage();
    this.#drawFoot();
  }

  /** After a background check: redraws a page with nothing to type in, else only the menu. */
  #drawIfIdle() {
    if (!this.rendered) return;
    if (this.#current()?.html && !this.#query) this.#draw();
    else this.#drawNav();
  }

  /** Whether an active module has anything here for this user. */
  #shown = (id) => (declarationOf(id) ? sectionsOf(id).length > 0 : game.user.isGM || legacyMenus(id).length > 0);

  /** After a module registers again: edits on pages it took away go, and a page that is gone makes room for one that exists. */
  #followPages() {
    const find = (id, key) => sectionsOf(id).flatMap((s) => visible(id, s)).find((f) => f.key === key);
    for (const [key, d] of this.#drafts) {
      const f = find(d.id, d.f.key);
      if (f) d.f = f;
      else this.#drafts.delete(key);
    }
    const goneRow = [...this.element.querySelectorAll(".oop-page [data-row]")].some((r) => !find(r.dataset.mod, r.dataset.row));
    const gonePage = !!this.#section && !sectionsOf(this.#mod).some((s) => s.id === this.#section);
    if (gonePage && !this.#query) this.#go(this.#current() ? this.#mod : DATA_ID);
    else if (goneRow) this.#drawFields();
    else this.#drawIfIdle();
    this.#drawFoot();
  }

  #drawNav() {
    const nav = this.element.querySelector(".oop-nav");
    const focus = nav.contains(document.activeElement) ? [document.activeElement.dataset.mod, document.activeElement.dataset.section] : null;
    const gm = game.user.isGM;
    const dirty = new Set(this.#changed().map((d) => d.id));
    const dirtySections = new Set(this.#changed().map((d) => `${d.id} ${sectionsOf(d.id).find((s) => fieldsIn(s).some((f) => f.key === d.f.key))?.id}`));
    const dot = `<b class="oop-dot" role="img" aria-label="${esc(T("Unsaved"))}" data-tooltip="${esc(T("Unsaved"))}"></b>`;
    const node = (id) => {
      const status = id === DATA_ID ? "active" : statusOf(id);
      const pages = status === "active" ? sectionsOf(id) : [];
      const open = id === this.#mod;
      const tree = pages.length > 1;
      const here = open && !tree && !this.#query;
      const mark = status === "off" ? `<em class="oop-st-off">${icon("fa-solid fa-power-off")} ${esc(T("Off.Mark"))}</em>` : status === "none" && otherSystems(id) ? `<em class="oop-quiet" data-tooltip="${esc(T("Other.Text", { systems: systemNames(id) }))}">${esc(otherSystems(id).map((s) => (game.i18n.has(`OUTPOST.SystemShort.${s}`) ? T(`SystemShort.${s}`) : s)).join(", "))}</em>` : status === "none" ? `<em class="oop-st-none">${icon("fa-solid fa-plus")} ${esc(T("Get"))}</em>` : dirty.has(id) && !open ? dot : "";
      let group = null;
      const kids = !open || !tree ? "" : `<div class="oop-kids">${pages.map((s) => {
        const head = s.group && s.group !== group ? `<small>${esc(text(s.group))}</small>` : "";
        group = s.group ?? group;
        const now = s.id === this.#section && !this.#query;
        return `${head}<button type="button" data-action="go" data-mod="${esc(id)}" data-section="${esc(s.id)}" ${now ? 'aria-current="page"' : ""}>${icon(s.icon)}<span>${esc(text(s.label))}</span>${dirtySections.has(`${id} ${s.id}`) ? dot : ""}</button>`;
      }).join("")}</div>`;
      return `<button type="button" class="oop-mod is-${status}${open ? " is-open" : ""}" data-action="go" data-mod="${esc(id)}" ${here ? 'aria-current="page"' : ""} ${tree ? `aria-expanded="${open}"` : ""}><img src="${esc(infoOf(id).image)}" alt=""><span>${esc(id === DATA_ID ? T("Short") : nameOf(id))}</span>${mark}${tree ? '<i class="fa-solid fa-chevron-right oop-chevron" inert></i>' : ""}</button>${kids}`;
    };
    const { active, off, none } = family();
    const showMore = getSetting("showMore");
    // The open module stays listed, so the menu always shows where you are.
    const more = showMore ? none : none.filter((id) => id === this.#mod);
    const moreButton = none.length ? `<button type="button" class="oop-more" data-action="more" data-tooltip="${esc(T("More.Hint"))}">${icon(showMore ? "fa-solid fa-eye-slash" : "fa-solid fa-eye")}<span>${esc(showMore ? T("More.Hide") : T("More.Show", { n: none.length }))}</span></button>` : "";
    const group = (label, ids) => (ids.length ? `<h4>${esc(T(label))}</h4>${ids.map(node).join("")}` : "");
    nav.querySelector(".oop-navfoot").innerHTML = gm ? moreButton : "";
    nav.querySelector(".oop-list").innerHTML = node(DATA_ID) + group("Status.active", active.filter(this.#shown)) + (gm ? group("Status.off", off) + group("Status.none", more.filter((id) => !otherSystems(id))) + group("Status.other", more.filter(otherSystems)) : "");
    if (focus) [...nav.querySelectorAll("button")].find((b) => b.dataset.mod === focus[0] && b.dataset.section === focus[1])?.focus({ preventScroll: true });
  }

  #drawPage() {
    const page = this.element.querySelector(".oop-page");
    clearTimeout(this.#frameTimer);
    page.classList.remove("is-frame");
    page.scrollTop = 0;
    this.#banners = [];
    const id = this.#mod;
    const status = id === DATA_ID ? "active" : statusOf(id);
    if (this.#query) page.innerHTML = this.#searchHtml();
    else if (status === "off") page.innerHTML = offHtml(id);
    else if (status === "none" && otherSystems(id)) page.innerHTML = otherHtml(id);
    else if (status === "none") this.#drawFrame(page, id);
    else if (!declarationOf(id)) page.innerHTML = legacyHtml(id);
    else page.innerHTML = this.#sectionHtml(id, this.#current());
    this.#wireRows(page);
  }

  #drawFrame(page, id) {
    if (!getSetting("online")) return void (page.innerHTML = shortHtml(id, "Page.OfflineOff"));
    page.classList.add("is-frame");
    page.innerHTML = frameHtml(id, this.#theme());
    this.#frameTimer = setTimeout(() => {
      page.classList.remove("is-frame");
      page.innerHTML = shortHtml(id, "Page.Unreachable");
    }, FRAME_WAIT);
  }

  /** The page in the frame says it is up. Anything else that window sends is ignored. */
  #onMessage = (event) => {
    const frame = this.element?.querySelector(".oop-page iframe");
    if (!frame || event.source !== frame.contentWindow || event.data?.type !== "outpost:ready") return;
    clearTimeout(this.#frameTimer);
    this.element.querySelector(".oop-cover")?.remove();
  };

  #theme() {
    const own = this.element.classList;
    if (own.contains("theme-light")) return "light";
    if (own.contains("theme-dark")) return "dark";
    return document.body.classList.contains("theme-light") ? "light" : "dark";
  }

  #sectionHtml(id, section) {
    if (!section) return "";
    const d = declarationOf(id);
    this.#banners = bannersFor(d, section);
    const banners = this.#banners.map((b, i) => bannerHtml(b, id, i)).join("");
    if (section.html) return banners + attempt(`page ${id}/${section.id}`, () => section.html({ shown: this.#shown }), "");
    const isOff = isOffIn(section);
    const statusHtml = (status) => {
      if (!status?.note) return "";
      const bad = status.usable === false;
      const url = webUrl(status.link);
      return `<p class="oop-status${bad ? " oop-warn" : ""}">${icon(bad ? "fa-solid fa-triangle-exclamation" : "fa-solid fa-circle-info")} ${esc(text(status.note))} ${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(T("GetIt"))}</a>` : ""}</p>`;
    };
    const title = sectionsOf(id).length > 1 ? text(section.label) : nameOf(id);
    return `${banners}<h2>${esc(title)}</h2>
      ${statusHtml(statusFrom(section))}
      ${section.groups.map((g) => {
        const rows = visible(id, section).filter((f) => g.fields?.includes(f));
        if (!rows.length) return "";
        return `${g.title ? `<h3>${esc(text(g.title))}</h3>` : ""}${g.hint ? `<p class="oop-quiet">${esc(text(g.hint))}</p>` : ""}${statusHtml(statusFrom(g))}${rows.map((f) => this.#rowHtml(id, f, isOff(f))).join("")}`;
      }).join("")}`;
  }

  #searchHtml() {
    const words = this.#query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const out = [];
    for (const id of [DATA_ID, ...family().active]) {
      for (const s of sectionsOf(id)) {
        if (s.html) continue;
        const isOff = isOffIn(s);
        const about = `${nameOf(id)} ${text(s.label)}`;
        const hits = visible(id, s).filter((f) => {
          const hay = `${about} ${text(f.label)} ${hintText(f.hint)}`.toLocaleLowerCase();
          return words.every((w) => hay.includes(w));
        });
        if (hits.length) out.push(`<h2>${esc(id === DATA_ID ? T("Short") : nameOf(id))} <small>/ ${esc(text(s.label))}</small></h2>${hits.map((f) => this.#rowHtml(id, f, isOff(f))).join("")}`);
      }
    }
    return out.join("") || `<div class="oop-state"><h2>${esc(T("NoMatch"))}</h2><p>${esc(T("NoMatchHint", { query: this.#query }))}</p></div>`;
  }

  #drawFoot() {
    const id = this.#mod;
    const n = this.#changed().length;
    const status = id === DATA_ID ? "active" : statusOf(id);
    const url = (href, label, inner, tip = "") => `<button type="button" class="oop-link" data-action="openUrl" data-url="${esc(href)}" ${tip ? `data-tooltip="${esc(tip)}"` : ""}>${inner} ${esc(label)}</button>`;
    let left = url(SITE, T("Short"), `<img src="modules/${PACKAGE_ID}/assets/outpost-128.webp" alt="">`, T("SiteHint"));
    if (status === "active") left += this.#footer().map((b, i) => `<button type="button" class="oop-link" data-action="footerButton" data-index="${i}" ${b.hint ? `data-tooltip="${esc(text(b.hint))}"` : ""}>${b.icon ? icon(b.icon) : ""} ${esc(text(b.label))}</button>`).join("");
    if (status === "active" && hasMacros(declarationOf(id))) left += `<button type="button" class="oop-link" data-action="macros" data-tooltip="${esc(T("Macros.Hint"))}">${icon("fa-solid fa-code")} ${esc(T("Macros.Label"))}</button>`;
    if (status === "none") left += url(infoOf(id).repo, "GitHub", icon("oop-mark oop-mark-github"));
    // A module with only buttons and notes has nothing to reset or save.
    const values = status === "active" && sectionsOf(id).some((s) => !s.html && fieldsIn(s).some(hasValue));
    const fields = values && !this.#query && this.#current() && !this.#current().html;
    this.element.querySelector(".oop-top p").hidden = status === "active" && !values && !this.#query && !n;
    const name = id === DATA_ID ? T("Short") : nameOf(id);
    this.element.querySelector(".oop-foot").innerHTML = `<div class="oop-links">${left}</div><div class="oop-actions">
      ${status === "none" ? `<button type="button" class="oop-primary" data-action="copyManifest">${icon("fa-solid fa-copy")} ${esc(T("CopyManifest"))}</button>` : ""}
      ${fields ? `<button type="button" data-action="resetModule" data-tooltip="${esc(T("ResetModuleHint", { name }))}">${icon("fa-solid fa-arrow-rotate-left")} ${esc(T("ResetModule", { name }))}</button>` : ""}
      ${fields || this.#query || n ? `<button type="button" class="${n ? "oop-primary" : ""}" data-action="save" ${n && !this.#saving ? "" : "disabled"}>${icon("fa-solid fa-floppy-disk")} ${esc(n ? T(n === 1 ? "SaveOne" : "SaveMany", { n }) : T("Save"))}</button>` : ""}</div>`;
  }

  /** The open module's own footer buttons, as they apply now. */
  #footer() {
    const source = declarationOf(this.#mod)?.footer;
    const list = typeof source === "function" ? attempt("footer", source, []) : source;
    return (Array.isArray(list) ? list : []).filter((b) => (!b.gm || game.user.isGM) && (!b.needsModule || moduleOn(b.needsModule)) && (!b.showIf || attempt("footer button", () => b.showIf(), false)));
  }

  // --- values --------------------------------------------------------------------------------------------

  #io(id) {
    return declarationOf(id).io;
  }

  #stored(id, f) {
    return attempt(`reading ${id}.${f.key}`, () => this.#io(id).read(f.key), undefined);
  }

  #value(id, f) {
    const d = this.#drafts.get(keyOf(id, f.key));
    return d ? d.value : this.#stored(id, f);
  }

  #storedMode(id, f) {
    return f.policy ? (this.#io(id).policyOf(f.key)?.mode ?? "free") : "free";
  }

  #mode(id, f) {
    return this.#drafts.get(keyOf(id, f.key))?.mode ?? this.#storedMode(id, f);
  }

  #isChanged(d) {
    return !sameValue(d.f, d.value, this.#stored(d.id, d.f)) || d.mode !== this.#storedMode(d.id, d.f) || (d.cleared && this.#io(d.id).hasOwn(d.f.key));
  }

  #changed() {
    return [...this.#drafts.values()].filter((d) => this.#isChanged(d));
  }

  #edit(id, f, change) {
    const key = keyOf(id, f.key);
    const d = this.#drafts.get(key) ?? { id, f, value: this.#stored(id, f), mode: this.#storedMode(id, f), cleared: false, elsewhere: false };
    Object.assign(d, change);
    if (this.#isChanged(d)) this.#drafts.set(key, d);
    else this.#drafts.delete(key);
  }

  /** What a module's callbacks get: the values as the form shows them, saved or not. */
  #form(id) {
    const find = (key) => declarationOf(id).sections.flatMap(fieldsIn).find((f) => f.key === key);
    return { value: (key) => (find(key) ? this.#value(id, find(key)) : game.settings.get(id, key)), refresh: () => this.rendered && this.#drawFields() };
  }

  // --- rows ------------------------------------------------------------------------------------------------

  #rowHtml(id, f, off) {
    if (!hasValue(f)) return rowHtml(id, f, { isGM: game.user.isGM, off });
    const io = this.#io(id);
    return rowHtml(id, f, { value: this.#value(id, f), mode: this.#mode(id, f), locked: io.isLocked(f.key), off, isGM: game.user.isGM, fallback: io.defaultOf(f.key) });
  }

  #field(row) {
    const id = row.dataset.mod;
    return [id, declarationOf(id)?.sections.flatMap(fieldsIn).find((f) => f.key === row.dataset.row)];
  }

  #wireRows(page) {
    for (const row of page.querySelectorAll("[data-row]")) this.#mountCustom(row);
    this.#markRows();
  }

  /** Hands a module the space for a control it draws itself. */
  #mountCustom(row) {
    const box = row.querySelector("[data-custom]");
    if (!box) return;
    const [id, f] = this.#field(row);
    box.replaceChildren();
    attempt(`control ${id}.${f.key}`, () => f.render(box, {
      value: foundry.utils.deepClone(this.#value(id, f)),
      disabled: row.classList.contains("is-off"),
      form: this.#form(id),
      set: (value) => {
        if (row.classList.contains("is-off")) return;
        this.#edit(id, f, { value: foundry.utils.deepClone(value), cleared: false });
        this.#afterEdit();
      },
    }));
  }

  /** Changed marks, reset buttons and rows that only matter while another field holds a value. */
  #markRows() {
    for (const row of this.element.querySelectorAll(".oop-page [data-row]")) {
      const [id, f] = this.#field(row);
      if (!f) continue;
      const form = this.#form(id);
      const idle = f.needs ? !(typeof f.needs === "function" ? attempt("needs", () => f.needs(form), true) : sameValue({}, form.value(f.needs[0]), f.needs[1])) : false;
      row.classList.toggle("is-unused", idle);
      if (f.type === "button") {
        const button = row.querySelector("button");
        if (button) button.disabled = row.classList.contains("is-off") || idle || (f.disabled ? !!attempt("disabled", () => f.disabled(form), false) : false);
        continue;
      }
      const reset = row.querySelector(".oop-reset");
      if (!reset) continue;
      const d = this.#drafts.get(keyOf(id, f.key));
      row.classList.toggle("is-changed", !!d && this.#isChanged(d));
      row.classList.toggle("is-elsewhere", !!d?.elsewhere);
      reset.disabled = row.classList.contains("is-off") || (sameValue(f, this.#value(id, f), this.#io(id).defaultOf(f.key)) && this.#mode(id, f) === "free");
    }
  }

  #redrawRow(row) {
    const [id, f] = this.#field(row);
    const box = document.createElement("div");
    const off = row.classList.contains("is-off") && !this.#io(id).isLocked(f.key);
    box.innerHTML = this.#rowHtml(id, f, off);
    const next = box.firstElementChild;
    row.replaceWith(next);
    this.#mountCustom(next);
    return next;
  }

  #afterEdit() {
    this.#markRows();
    this.#drawNav();
    this.#drawFoot();
  }

  #onEdit(event) {
    if (event.target.matches(".oop-search")) {
      if (event.type !== "input") return;
      this.#query = event.target.value.trim();
      this.#drawNav();
      this.#drawPage();
      this.#drawFoot();
      return;
    }
    const row = event.target.closest?.("[data-row]");
    if (!row || event.target.closest("[data-custom]")) return;
    const [id, f] = this.#field(row);
    if (!f) return;
    if (event.target.matches("[data-policy]")) this.#edit(id, f, { mode: event.target.value });
    else if (event.target.closest("[data-input]")) {
      this.#edit(id, f, { value: readRow(f, row, this.#value(id, f)), cleared: false });
      const out = row.querySelector("output");
      if (out) out.textContent = `${event.target.value}${f.unit ?? ""}`;
    } else return;
    this.#afterEdit();
  }

  /** A setting changed outside this window: an untouched field follows, an edited one is marked. */
  #onElsewhere(key) {
    if (this.#saving || !this.rendered || typeof key !== "string") return;
    const dot = key.indexOf(".");
    const [id, name] = [key.slice(0, dot), key.slice(dot + 1)];
    if (!declarationOf(id)) return;
    if (name === "policies" || name === "ownKeys") return this.#drawFields();
    const d = this.#drafts.get(keyOf(id, name));
    if (d) {
      if (this.#isChanged(d)) d.elsewhere = true;
      else this.#drafts.delete(keyOf(id, name));
    }
    const row = [...this.element.querySelectorAll(".oop-page [data-row]")].find((r) => r.dataset.mod === id && r.dataset.row === name);
    if (row && !d) this.#redrawRow(row);
    this.#afterEdit();
  }

  /** Redraws the page only when it shows fields, and keeps the place. */
  #drawFields() {
    const page = this.element.querySelector(".oop-page");
    if (page.querySelector("[data-row]")) {
      const at = page.scrollTop;
      this.#drawPage();
      page.scrollTop = at;
    }
    this.#afterEdit();
  }

  #reset(id, f) {
    if (!hasValue(f) || this.#io(id).isLocked(f.key)) return;
    this.#edit(id, f, { value: this.#io(id).defaultOf(f.key), mode: "free", cleared: true });
  }

  /** Writes what changed, and keeps the edit when a module refuses it. */
  async #save() {
    if (this.#saving) return false;
    this.#saving = true;
    this.#drawFoot();
    let saved = 0;
    let failed = 0;
    let reload = null;
    for (const d of this.#changed()) {
      const { id, f } = d;
      const io = this.#io(id);
      if (io.isLocked(f.key)) {
        this.#drafts.delete(keyOf(id, f.key));
        continue;
      }
      try {
        if (d.cleared) await io.clear(f.key);
        else if (!sameValue(f, d.value, this.#stored(id, f))) await io.write(f.key, d.value);
        if (game.user.isGM && f.policy && d.mode !== this.#storedMode(id, f)) await io.setPolicy(f.key, d.mode);
        this.#drafts.delete(keyOf(id, f.key));
        saved++;
        if (f.reload ?? game.settings.settings.get(`${id}.${f.key}`)?.requiresReload) reload = { world: !!reload?.world || scopeOf(id, f.key) === "world" };
      } catch (err) {
        failed++;
        console.error(`Outrider's Outpost | could not save ${id}.${f.key}`, err);
      }
    }
    this.#saving = false;
    if (saved) ui.notifications.info(T(saved === 1 ? "SavedOne" : "SavedMany", { n: saved }));
    if (failed) ui.notifications.error(T("SaveFailed", { n: failed }));
    if (this.rendered) this.#drawFields();
    if (reload) await foundry.applications.settings.SettingsConfig.reloadConfirm(reload);
    return !failed;
  }

  // --- closing ----------------------------------------------------------------------------------------------

  #asking = false;

  /** Edits in several modules are easy to lose track of, so closing asks first. */
  async close(options = {}) {
    const n = this.rendered ? this.#changed().length : 0;
    if (n) {
      if (this.#asking) return this;
      this.#asking = true;
      const answer = await DialogV2.wait({
        window: { title: T("Close.Title") },
        content: `<p>${esc(T(n === 1 ? "Close.TextOne" : "Close.TextMany", { n }))}</p>`,
        rejectClose: false,
        buttons: [
          { action: "save", label: T("Save"), icon: "fa-solid fa-floppy-disk", default: true },
          { action: "discard", label: T("Close.Discard"), icon: "fa-solid fa-trash" },
          { action: "stay", label: T("Close.Stay"), icon: "fa-solid fa-pen" },
        ],
      }).finally(() => (this.#asking = false));
      if (answer === "save" ? !(await this.#save()) : answer !== "discard") return this;
    }
    return super.close(options);
  }

  _onClose(options) {
    super._onClose?.(options);
    clearTimeout(this.#frameTimer);
    window.removeEventListener("message", this.#onMessage);
    for (const [name, id] of this.#hooks) Hooks.off(name, id);
    OutpostPanel.#instance = null;
    for (const id of registeredIds()) attempt(`closing ${id}`, () => declarationOf(id).onClose?.());
  }

  /** A module registered, or registered again, while the panel was open. */
  static refreshOpen() {
    const panel = OutpostPanel.#instance;
    if (panel?.rendered) panel.#followPages();
  }

  // --- actions -----------------------------------------------------------------------------------------------

  #go = (id, section) => {
    this.#place(id, section);
    this.#draw();
  };

  static #onGo(_event, target) {
    const { mod, section } = target.dataset;
    if (section || statusOf(mod) !== "active") this.element.querySelector(".oop-root").classList.remove("show-nav");
    this.#go(mod, section);
  }

  static #onMenu(_event, target) {
    target.setAttribute("aria-expanded", String(this.element.querySelector(".oop-root").classList.toggle("show-nav")));
  }

  /** Stored at once: it only changes the menu. An unsaved edit of the same setting follows in #onElsewhere. */
  static #onMore() {
    return setSetting("showMore", !getSetting("showMore"));
  }

  static #onSave() {
    return this.#save();
  }

  static #onResetField(_event, target) {
    const row = target.closest("[data-row]");
    this.#reset(...this.#field(row));
    this.#redrawRow(row);
    this.#afterEdit();
  }

  /** Every field of the open module, on all its pages. Form only: nothing is stored until Save. */
  static #onResetModule() {
    for (const s of sectionsOf(this.#mod)) {
      if (s.html) continue;
      const isOff = isOffIn(s);
      for (const f of visible(this.#mod, s)) if (!isOff(f)) this.#reset(this.#mod, f);
    }
    this.#drawFields();
  }

  static #onFieldButton(_event, target) {
    const [id, f] = this.#field(target.closest("[data-row]"));
    attempt(`button ${id}.${f.key}`, () => f.onClick?.(this.#form(id), this));
  }

  static #onFooterButton(_event, target) {
    const b = this.#footer()[Number(target.dataset.index)];
    if (b) attempt("footer button", () => b.onClick?.(this.#form(this.#mod), this));
  }

  static #onBannerLink(_event, target) {
    const l = this.#banners[Number(target.dataset.banner)]?.links?.[Number(target.dataset.link)];
    if (l) followLink(l, this.#mod, this.#go);
  }

  static async #onBannerClose(_event, target) {
    await dismiss(target.dataset.id);
    this.#drawFields();
    target.closest(".oop-banner")?.remove();
  }

  static #onOpenUrl(_event, target) {
    const url = webUrl(target.dataset.url);
    if (url) window.open(url, "_blank", "noopener,noreferrer");
  }

  static async #onCopyManifest() {
    await game.clipboard.copyPlainText(infoOf(this.#mod).manifest);
    ui.notifications.info(T("ManifestCopied"));
  }

  static #onMacros() {
    return showMacros(declarationOf(this.#mod), this);
  }

  static async #onSupport() {
    await game.clipboard.copyPlainText(supportInfo());
    ui.notifications.info(T("SupportCopied"));
  }

  static async #onCheck(_event, target) {
    target.disabled = true;
    await refresh({ force: true });
    this.#drawIfIdle();
  }

  static #onLegacyMenu(_event, target) {
    const menu = game.settings.menus.get(target.dataset.key);
    if (menu) new menu.type().render({ force: true });
  }
}

onRegister(() => OutpostPanel.refreshOpen());

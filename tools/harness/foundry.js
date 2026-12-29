/* The stand-in: hooks, settings, i18n, one application class. Then two made-up modules, and the real entry point. */
const q = new URLSearchParams(location.search);
const hooks = {};
let n = 0;
window.Hooks = {
  on: (k, fn) => ((hooks[k] ??= new Map()).set(++n, fn), n), once: (k, fn) => Hooks.on(k, fn), off: (k, id) => hooks[k]?.delete(id),
  callAll: (k, ...a) => [...(hooks[k]?.values() ?? [])].forEach((fn) => fn(...a)),
  run: async (k, ...a) => { for (const fn of hooks[k]?.values() ?? []) await fn(...a); },
};
const lang = await (await fetch("/modules/outrider-outpost/lang/en.json")).json();
const find = (k) => k.split(".").reduce((o, p) => o?.[p], lang);
const settings = new Map(), store = new Map(), menus = new Map();
window.log = { notes: [], writes: [], copied: [], dialogs: [], calls: [] };
window.answer = "stay";
if (q.has("hold")) window.hold = new Promise((r) => (window.release = r));
const M = (id, active, version, title = id) => [id, { id, active, version, title, url: "" }];
window.game = {
  version: "14.371", system: { id: "pf2e", version: "8.6.0" }, user: { isGM: q.get("role") !== "player" },
  modules: new Map([M("outrider-outpost", true, "0.1.0"), M("dicey", true, "2.0.1"), M("outrider-armed", true, "1.0.1"), M("outrider-hero-points", true, "1.5.1"), M("outrider-rng", false, "2.0.1"), M("newcomer", true, "0.1.0", "Outrider's Newcomer")]),
  i18n: { lang: "en", has: (k) => typeof find(k) === "string", localize: (k) => (typeof find(k) === "string" ? find(k) : k), format: (k, d) => game.i18n.localize(k).replace(/\{(\w+)\}/g, (_, x) => d[x]) },
  clipboard: { copyPlainText: async (t) => log.copied.push(t) },
  settings: {
    settings, menus,
    register: (ns, k, d) => settings.set(`${ns}.${k}`, { namespace: ns, key: k, ...d }), registerMenu: (ns, k, d) => menus.set(`${ns}.${k}`, { namespace: ns, key: k, ...d }),
    get: (ns, k) => { const id = `${ns}.${k}`; if (!settings.has(id)) throw Error(`${id} is not a registered game setting`); const v = structuredClone(store.has(id) ? store.get(id) : settings.get(id).default); return settings.get(id).color ? new foundry.utils.Color(parseInt(v.slice(1), 16)) : v; },
    set: async (ns, k, v, { byOther } = {}) => { const id = `${ns}.${k}`, s = settings.get(id); if (!s) throw Error("not registered"); if (s.refuse) throw Error("refused"); if (s.scope === "world" && !game.user.isGM && !byOther) throw Error("permission"); const first = !store.has(id); store.set(id, structuredClone(v)); log.writes.push([id, v]); if (s.scope === "world") Hooks.callAll(first ? "createSetting" : "updateSetting", { key: id }); else Hooks.callAll("clientSettingChanged", id, v); },
  },
};
window.ui = { notifications: Object.fromEntries(["info", "warn", "error"].map((t) => [t, (m) => { log.notes.push([t, m]); return { element: document.createElement("div") }; }])) };
class ApplicationV2 {
  static DEFAULT_OPTIONS = {};
  rendered = false; minimized = false; element = null;
  get options() { return this.constructor.DEFAULT_OPTIONS; }
  async render() {
    const first = !this.element, o = this.options;
    if (first) {
      this.element = document.createElement("div"); this.element.className = `application themed theme-${document.body.classList.contains("theme-light") ? "light" : "dark"} ${(o.classes ?? []).join(" ")}`;
      Object.assign(this.element.style, { width: `${q.get("width") ?? o.position.width}px`, height: `${o.position.height}px` });
      this.element.innerHTML = `<header class="window-header">${game.i18n.localize(o.window.title)}</header><section class="window-content"></section>`;
      this.element.addEventListener("click", (e) => { const t = e.target.closest("[data-action]"); if (t && !t.disabled) o.actions[t.dataset.action]?.call(this, e, t); });
      document.body.append(this.element);
    }
    const ctx = await this._prepareContext({}); this._replaceHTML(await this._renderHTML(ctx, {}), this.element.querySelector(".window-content"), {});
    this.rendered = true; if (first) this._onFirstRender?.(ctx, {}); this._onRender?.(ctx, {}); return this;
  }
  bringToFront() {} maximize() {} async minimize() { log.calls.push(["minimize"]); } _onFirstRender() {} _onRender() {} _onClose() {}
  async close(o) { this.element.remove(); this.rendered = false; this._onClose(o); return this; }
}
window.foundry = {
  applications: { api: { ApplicationV2, DialogV2: { wait: async (c) => { log.dialogs.push(c); if (window.hold) await window.hold; return window.answer; } } }, settings: { SettingsConfig: { reloadConfirm: async (o) => log.calls.push(["reload", o]) } }, sidebar: { apps: { ModuleManagement: class { render() { log.calls.push(["manage"]); } } } } },
  utils: { Color: class Color extends Number { get css() { return `#${this.valueOf().toString(16).padStart(6, "0")}`; } }, deepClone: (v) => structuredClone(v), isNewerVersion: (a, b) => { const x = a.split(".").map(Number), y = b.split(".").map(Number); for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0); return false; } },
};
if (q.get("theme") === "light") document.body.classList.add("theme-light");

// --- a module like Dicey, one that draws its own control, one with only its old window
const reg = (ns, o) => Object.entries(o).forEach(([k, [scope, def, x]]) => game.settings.register(ns, k, { scope, default: def, ...x }));
Hooks.once("init", () => {
  reg("dicey", { holidayDice: ["client", true], pick: ["client", "random"], skip: ["client", ["gone"]], sound: ["client", true], volume: ["client", 40, { requiresReload: true }], label: ["client", "Hero"], damage: ["world", true], m1: ["client", true], m2: ["client", true], later: ["client", 1], tint: ["client", "#FF9D00", { color: true }], bad: ["client", false, { refuse: true }], policies: ["world", {}], ownKeys: ["client", []] });
  reg("newcomer", { matrix: ["client", { a: 1 }], worldly: ["world", 1] });
  game.settings.registerMenu("outrider-armed", "settings", { label: "Open Settings", restricted: false, type: class { render() { log.calls.push(["armed"]); } } });
  game.settings.registerMenu("outrider-hero-points", "settings", { label: "Open Hero Points Settings", restricted: true, type: class { render() {} } });
});
Hooks.once("outriderOutpost.register", (outpost) => {
  const P = { policy: true };
  window.registered = [
    outpost.register({
      schema: 1, id: "dicey", title: "Things Got Dicey",
      macros: { folder: "mf" },
      onClose: () => log.calls.push(["closed"]),
      banner: { id: "news-1", tone: "news", title: "New in 2.0.1", text: "An axehead D4 with every set. <b>x</b>", links: [{ label: "Try it", icon: "fa-solid fa-dice-d6", page: "effects" }, { label: "Bad", url: "javascript:alert(1)" }] },
      footer: () => [{ label: "Browse themes", icon: "fa-solid fa-dice-d20", onClick: (form) => log.calls.push(["themes", form.value("holidayDice")]) }, { label: "Effects Test", gm: true }, { label: "Hidden", needsModule: "dicer" }],
      sections: [
        { id: "holidays", label: "Holiday dice", icon: "fa-solid fa-gift", groups: [{ fields: [
          { key: "holidayDice", type: "switch", label: "Holiday dice", hint: "Your dice switch to a holiday set while one is in season.", ...P },
          { key: "pick", type: "select", label: "Which holiday set", hint: "Random or featured.", options: [["featured", "Featured set"], ["random", "Random set each load"]], policy: ["free", "default"], needs: ["holidayDice", true] },
          { key: "skip", type: "checklist", store: "unchecked", label: "Holidays to use", hint: "Untick a holiday to skip it.", options: [["xmas", "Christmas", { badge: "In season" }], ["lny", "Lunar New Year"], ["val", "Valentine's"]] }] }] },
        { id: "effects", label: "Effects", icon: "fa-solid fa-wand-magic-sparkles", fields: [
          { key: "sound", type: "switch", label: "Effect sounds", hint: "Off keeps the pictures." }, { key: "volume", type: "range", min: 0, max: 100, step: 5, unit: "%", label: "Volume" }, { key: "label", type: "text", label: "Label" },
          { key: "test", type: "button", label: "Test", buttonLabel: "Play", onClick: (form) => log.calls.push(["play", form.value("volume")]) }, { key: "stop", type: "button", label: "Preview", buttonLabel: () => (window.playing ? "Stop" : "Start"), onClick: (form) => { window.playing = !window.playing; form.refresh(); } }, { key: "later", type: "hologram", label: "From the future" }, { key: "bad", type: "switch", label: "Refused" }] },
        { id: "damage", label: "Damage dice", icon: "fa-solid fa-burst", gm: true, status: () => ({ usable: false, note: "Needs Dicer 2.", link: "https://github.com/roileaf/dicer" }), banner: { id: "d", tone: "warning", title: "Needs Dicer 2", text: "Not active in this world." }, fields: [{ key: "damage", type: "switch", label: "Damage dice" }] },
        { id: "mixed", label: "Mixed", icon: "fa-solid fa-layer-group", groups: [{ title: "Works", fields: [{ key: "m1", type: "switch", label: "Free", links: [{ label: "Rules", url: "https://2e.aonprd.com/" }, { label: "no", url: "javascript:1" }] }] }, { title: "Dicer", status: () => ({ usable: false, note: "Not installed.", link: "https://github.com/roileaf/dicer" }), fields: [{ key: "m2", type: "switch", label: "Blocked" }] }, { fields: [{ key: "tint", type: "color", label: "Tint", policy: true, hint: ["First line.", { title: "Keeley", text: "a <b>rule</b>", url: "https://2e.aonprd.com/" }] }] }] },
      ],
    }),
    outpost.register({ schema: 1, id: "newcomer", title: "Outrider's Newcomer", sections: [{ id: "main", label: "Main", icon: "fa-solid fa-star", fields: [
      { key: "matrix", type: "custom", label: "Own control", render: (el, c) => { const b = document.createElement("button"); b.type = "button"; b.textContent = `a = ${c.value.a}`; b.className = "own"; b.onclick = () => { c.set({ a: c.value.a + 1 }); }; el.append(b); } }, { key: "worldly", type: "number", label: "World number", min: 0, max: 9 }] }] }),
    outpost.register({ schema: 2, id: "future", sections: [] }), outpost.register({ schema: 1, id: "twice", sections: [{ id: "a" }, { id: "a" }] }),
  ];
});
const bridge = q.get("bridge"); // "missing" or "off": no Outpost, two modules that use the bridge
if (bridge) {
  if (bridge === "missing") game.modules.delete("outrider-outpost");
  else game.modules.get("outrider-outpost").active = false;
}
if (q.has("both")) { // the release and an idle dev build, both on
  game.modules.set("outrider-outpost-dev", { id: "outrider-outpost-dev", active: true, version: "0.1.0-dev.1" });
}
if (bridge || q.has("bridged")) {
  const { connectOutpost } = await import("/modules/outrider-outpost/docs/outpost-bridge.js");
  for (const [id, name] of [["dicey", "Things Got Dicey"], ["newcomer", "Newcomer"]]) (window.openers ??= {})[id] = connectOutpost({ packageId: id, name, menuKey: "oldWindow", gmOnly: id === "newcomer", declaration: () => id === "newcomer" ? null : ({ schema: 1, id, sections: [{ id: "main", label: "Main", icon: "fa-solid fa-star", fields: [{ key: "hello", type: "note", label: "Hello" }] }] }) });
}
if (q.has("world")) { // enough documents to run the macro sync, with the pack's real source
  class Collection extends Map {
    [Symbol.iterator]() { return this.values(); }
    filter(fn) { return [...this.values()].filter(fn); }
    some(fn) { return [...this.values()].some(fn); }
  }
  const setPath = (o, path, v) => { const keys = path.split("."), last = keys.pop(); keys.reduce((x, k) => (x[k] ??= {}), o)[last] = v; };
  const make = (all, link) => ({ create: async (data) => {
    const doc = { ...structuredClone(data), id: data._id ?? `doc${all.size}`, getFlag(ns, k) { return this.flags?.[ns]?.[k]; } };
    doc.folder = link(data.folder);
    doc.update = async (change) => { log.calls.push(["update", doc.name]); for (const [k, v] of Object.entries(change)) k === "folder" ? (doc.folder = link(v)) : setPath(doc, k, v); };
    all.set(doc.id, doc);
    return doc;
  } });
  Object.assign(game, { release: { generation: 14 }, users: { activeGM: { isSelf: game.user.isGM } }, folders: new Collection(), macros: new Collection() });
  const folder = (id) => game.folders.get(id) ?? null;
  window.Folder = { implementation: make(game.folders, folder) };
  window.Macro = { implementation: make(game.macros, folder) };
  window.CONST = { DOCUMENT_OWNERSHIP_LEVELS: { OBSERVER: 2 } };
  const source = await (await fetch("/modules/outrider-outpost/src/packs/outrider-outpost-macros/outpost-panel.json")).json();
  const pack = { metadata: { packageType: "module", packageName: "outrider-outpost", type: "Macro" }, folder: null, index: [source], getDocuments: async () => [{ ...source, id: source._id }], configure: async ({ folder: f }) => { pack.folder = folder(f); } };
  game.packs = [pack];
  if (q.get("world") === "dev") await Macro.implementation.create({ name: "Outpost Panel", folder: null, img: "modules/outrider-outpost-dev/assets/outpost-128.webp", flags: { "outrider-outpost-dev": { syncedFrom: source._id } } });
  window.syncContent = async () => (await import("/modules/outrider-outpost/scripts/content.js")).syncContent();
}
if (!bridge) await import("/modules/outrider-outpost/scripts/main.js");
for (const h of ["init", "setup", "ready"]) await Hooks.run(h);
window.api = game.modules.get("outrider-outpost")?.api;
game.folders ??= new Map([["mf", { id: "mf", uuid: "Folder.mf", visible: false, displayed: true, folder: null }]]);
game.folders._expanded = {};
ui.sidebar = { expand() {}, changeTab: (t) => log.calls.push(["tab", t]) };
ui.macros = { render: async () => document.body.insertAdjacentHTML("beforeend", '<div id="macros" style="position:absolute;right:10px;top:200px"><li data-folder-id="mf"><header>Dicey</header></li></div>') };
foundry.nue = { Tour: class { constructor(c) { this.c = c; } async start() { log.calls.push(["tour", this.c.steps[0].selector]); } } };
window.up = true;

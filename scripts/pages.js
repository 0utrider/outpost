/** Outpost's own entry in the menu, and the pages for modules that have nothing to draw here. */
import { DATA_ID, I18N_ROOT, PACKAGE_ID } from "./constants.js";
import { collabs, family, infoOf, otherSystems, packageOf, statusOf, updateOf } from "./family.js";
import { getSetting } from "./settings.js";
import { esc, icon, T, text, webUrl } from "./util.js";

const L = (key) => `${I18N_ROOT}.${key}`;
const field = (key, extra) => ({ key, type: "switch", gm: true, label: L(`Field.${key}.Name`), hint: L(`Field.${key}.Hint`), ...extra });
const link = (url, label, cls = "") => `<a class="${cls}" href="${esc(webUrl(url) ?? "#")}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`;

/** A small button to a module's page elsewhere. Nothing when the list has no such page, or no safe link. */
const iconLink = (url, label, inner) => (webUrl(url) ? `<a class="oop-iconlink" href="${esc(webUrl(url))}" target="_blank" rel="noopener noreferrer" aria-label="${esc(label)}" data-tooltip="${esc(label)}">${inner}</a>` : "");
const collab = (c) => `<li class="oop-item"><div><strong>${esc(c.title)}</strong> <span class="oop-quiet">${esc(T("About.By", { name: c.by }))}</span><p>${esc(c.text)}</p></div>
      <span class="oop-iconlinks">${iconLink(c.foundry, T("About.OnFoundry", { name: c.title }), icon("oop-mark oop-mark-foundry"))}${iconLink(c.url, T("About.OnGitHub", { name: c.title }), icon("oop-mark oop-mark-github"))}</span></li>`;

export const outpost = {
  schema: 1,
  id: DATA_ID,
  title: L("Short"),
  image: `modules/${PACKAGE_ID}/assets/outpost-128.webp`,
  sections: [
    { id: "home", label: L("Page.home"), icon: "fa-solid fa-house", html: home },
    { id: "settings", label: L("Page.settings"), icon: "fa-solid fa-sliders", gm: true, fields: [field("showMore"), field("online"), field("notify", { needs: ["online", true] })] },
    { id: "about", label: L("Page.about"), icon: "fa-solid fa-mug-hot", html: about },
  ],
};

/** Modules a player has something to see in are listed for them; a GM sees every installed one. */
function home({ shown }) {
  const gm = game.user.isGM;
  const { active, off } = family();
  const ids = gm ? [DATA_ID, ...active, ...off] : active.filter(shown);
  const states = ids.map((id) => updateOf(id).state);
  const n = states.filter((s) => s === "update").length;
  const summary = !gm ? T("Home.Player") : !getSetting("online") ? T("Home.Offline") : n ? `${T(n === 1 ? "Home.Update" : "Home.Updates", { n })}${states.includes("unknown") ? ` ${T("Home.Unknown")}` : ""}` : states.includes("unknown") ? T("Home.Unknown") : T("Home.Current");
  const row = (id) => {
    const m = infoOf(id);
    const isOff = statusOf(id) === "off";
    const u = updateOf(id);
    const own = id === DATA_ID;
    const state = isOff ? `<span class="oop-st-off">${icon("fa-solid fa-power-off")} ${esc(T("OffHere"))}</span>`
      : gm && u.state === "update" ? `<a class="oop-update" href="${esc(webUrl(`${m.repo}/releases/latest`) ?? "#")}" target="_blank" rel="noopener noreferrer" data-tooltip="${esc(T("Home.ReleaseNotes"))}">${esc(m.version)} ${icon("fa-solid fa-arrow-right")} ${esc(u.version)}</a>`
        : `<span class="oop-quiet">${esc(m.version)}</span>`;
    return `<li class="oop-item${isOff ? " is-off" : ""}"><img src="${esc(m.image)}" alt=""><div><strong>${esc(own ? T("Short") : m.name)}</strong><p>${esc(own ? T("Tagline") : m.tagline)}</p></div>${state}
      <button type="button" data-action="go" data-mod="${esc(id)}" ${own ? 'data-section="settings"' : ""}>${esc(T(isOff ? "TurnOn" : "Settings"))}</button></li>`;
  };
  return `<h2>${esc(T("Home.Title"))}</h2><p class="oop-quiet oop-summary">${esc(summary)}${gm && getSetting("online") ? ` <button type="button" class="oop-textbtn" data-action="check">${esc(T("Home.Check"))}</button>` : ""}</p><ul class="oop-items">${ids.map(row).join("")}</ul>`;
}

function about() {
  return `<h2>${esc(T("Page.about"))}</h2><p>${esc(T("About.Intro"))}</p>
    <div class="oop-coffee"><img src="modules/${PACKAGE_ID}/assets/coffee.webp" alt=""><div><strong>${esc(T("About.CoffeeTitle"))}</strong><p>${esc(T("About.Coffee"))}</p></div>${link("https://buymeacoffee.com/outrider", T("About.CoffeeButton"), "oop-linkbtn")}</div>
    <h3>${esc(T("About.Collabs"))}</h3><p class="oop-quiet">${esc(T("About.CollabsNote"))}</p><ul class="oop-items">${collabs().map(collab).join("")}</ul>
    <h3>${esc(T("About.Help"))}</h3><div class="oop-help"><p>${esc(T("About.Support"))}</p><button type="button" data-action="support">${icon("fa-solid fa-copy")} ${esc(T("About.CopySupport"))}</button></div>
    <p class="oop-quiet">${esc(T("About.Credit"))} ${link("https://github.com/roi007leaf/animater", "Animater")} ${esc(T("About.CreditBy"))}</p>`;
}

/** What a bug report needs, as plain text. Only versions, nothing about the world. */
export function supportInfo() {
  const { active, off } = family();
  const line = (id, note = "") => `- ${infoOf(id).title} ${packageOf(id)?.version ?? ""}${note}`;
  return [`Foundry VTT ${game.version}`, `System: ${game.system.id} ${game.system.version}`, `Browser: ${navigator.userAgent}`, "Outrider modules:", line(DATA_ID), ...active.map((id) => line(id)), ...off.map((id) => line(id, " (off)"))].join("\n");
}

const state = (m, body, cls = "") => `<div class="oop-state ${cls}"><img src="${esc(m.image)}" alt=""><h2>${esc(m.name)}</h2>${body}</div>`;

export const offHtml = (id) => state(infoOf(id), `<p class="oop-st-off">${icon("fa-solid fa-power-off")} ${esc(T("Off.Title"))}</p><p>${esc(T("Off.Text"))}</p><button type="button" class="oop-primary" data-action="manageModules">${icon("fa-solid fa-cubes")} ${esc(T("Off.Button"))}</button>`, "is-off");

/** The short version of a module's page, when the real one is not available. */
export const shortHtml = (id, why) => state(infoOf(id), `<p>${esc(infoOf(id).summary)}</p><p class="oop-quiet">${esc(T(why))}</p>`);

/** A module for another game system. Foundry hides it in this world, so it may well be installed. */
export const otherHtml = (id) => state(infoOf(id), `<p>${esc(infoOf(id).summary)}</p><p class="oop-st-off">${icon("fa-solid fa-circle-info")} ${esc(T("Other.Text", { systems: systemNames(id) }))}</p>`);
export const systemNames = (id) => otherSystems(id).map((s) => (game.i18n.has(L(`System.${s}`)) ? T(`System.${s}`) : s)).join(", ");

/** An active module that has not moved its settings here yet: buttons to the windows it has. */
export function legacyHtml(id) {
  const menus = legacyMenus(id);
  return state(infoOf(id), `<p>${esc(T(menus.length ? "Legacy.Text" : "Legacy.None"))}</p>${menus.map(([key, m]) => `<button type="button" data-action="legacyMenu" data-key="${esc(key)}">${esc(text(m.label || m.name))}</button>`).join("")}`);
}
export const legacyMenus = (id) => [...game.settings.menus].filter(([, m]) => [id, `${id}-dev`].includes(m.namespace) && (game.user.isGM || !m.restricted));

/** The live page from the site, in a frame that cannot touch the game. */
export const frameHtml = (id, theme) => `<iframe title="${esc(infoOf(id).name)}" sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" referrerpolicy="no-referrer" src="${esc(`${infoOf(id).page}?embed=1&theme=${theme}`)}"></iframe><div class="oop-cover">${esc(T("Loading"))}</div>`;

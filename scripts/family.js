/** The family: which modules exist, which are here, and which have an update. */
import { DATA_ID, PACKAGE_ID } from "./constants.js";
import { declarationOf, registeredIds } from "./registry.js";
import { getSetting, setSetting } from "./settings.js";
import { text } from "./util.js";

export const SITE = "https://0utrider.github.io/outpost/";
const DAY = 864e5;
let bundled = { mods: [], collabs: [] };

export async function loadBundled() {
  bundled = await (await fetch(new URL("../data/catalog.json", import.meta.url))).json();
}

const usable = (c) => c?.catalogVersion === 1 && Array.isArray(c.mods) && Array.isArray(c.collabs) && c.mods.every((m) => /^[\w-]+$/.test(m?.id ?? ""));
/** The site's list when it was fetched and can be read, else the one shipped with the module. */
const catalog = () => {
  const online = getSetting("online") ? getSetting("cache").catalog : null;
  return usable(online) ? online : bundled;
};
export const collabs = () => catalog().collabs;
const entry = (id) => catalog().mods.find((m) => m.id === id) ?? bundled.mods.find((m) => m.id === id);

/** The installed package, the dev build first when it is the active one. */
export const packageOf = (id) => {
  const dev = game.modules.get(`${id}-dev`);
  return dev?.active ? dev : (game.modules.get(id) ?? dev);
};

/** "active", "off" (installed, not on in this world) or "none" (not installed). */
export const statusOf = (id) => {
  const p = packageOf(id);
  return p?.active ? "active" : p ? "off" : "none";
};

/** The game systems a module is for, when this world's is not one of them. Foundry leaves such a module out, installed or not. */
export const otherSystems = (id) => {
  const systems = entry(id)?.systems;
  return Array.isArray(systems) && systems.length && !systems.includes(game.system.id) ? systems : null;
};

/** A module's name without the family prefix, which the panel's own title already says. */
export const nameOf = (id) => entry(id)?.short ?? text(declarationOf(id)?.title ?? packageOf(id)?.title ?? id).replace(/^Outrider's /, "");

export function infoOf(id) {
  const e = entry(id) ?? {};
  const own = bundled.mods.find((m) => m.id === id);
  const repo = e.repo ?? packageOf(id)?.url;
  return {
    id,
    name: nameOf(id),
    title: e.title ?? packageOf(id)?.title ?? id,
    tagline: e.tagline ?? "",
    summary: e.summary ?? "",
    repo,
    manifest: `${repo}/releases/latest/download/module.json`,
    page: `${SITE}mods/${id}/`,
    // A module's own image wins. One the site added later has its icon there.
    image: declarationOf(id)?.image ?? (own ? `modules/${PACKAGE_ID}/${own.icon}` : e.icon && getSetting("online") ? `${SITE}${e.icon}` : `modules/${PACKAGE_ID}/assets/outpost-128.webp`),
    version: packageOf(id)?.version ?? "",
  };
}

const byName = (a, b) => nameOf(a).localeCompare(nameOf(b), game.i18n.lang);
/** Every known module but Outpost, by status and then by name. */
export function family() {
  const ids = [...new Set([...catalog().mods.map((m) => m.id), ...registeredIds()])].filter((id) => id !== DATA_ID);
  const pick = (status) => ids.filter((id) => statusOf(id) === status).sort(byName);
  return { active: pick("active"), off: pick("off"), none: pick("none") };
}

// --- online ------------------------------------------------------------------------------------------

/** The version on a module's public main branch. The release manifest cannot be read from a browser. */
async function latest(id) {
  const [, owner, repo] = String(infoOf(id).repo).match(/^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/) ?? [];
  if (!repo) return null;
  const data = await getJson(`https://raw.githubusercontent.com/${owner}/${repo}/main/module.json`);
  return typeof data?.version === "string" ? data.version : null;
}

async function getJson(url) {
  try {
    const r = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(8000) });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}

let running = null;
/** Reads the site's list and the newest versions, at most once a day unless forced. GM only. */
export function refresh({ force = false } = {}) {
  if (!game.user.isGM || !getSetting("online")) return Promise.resolve(false);
  const age = Date.now() - (getSetting("cache").at ?? 0);
  if (!force && age >= 0 && age < DAY) return Promise.resolve(false);
  running ??= (async () => {
    const list = await getJson(`${SITE}catalog.json`);
    const cache = { ...getSetting("cache"), at: Date.now(), versions: {} };
    if (usable(list)) cache.catalog = list;
    await setSetting("cache", cache);
    const { active, off } = family();
    const ids = [DATA_ID, ...active, ...off];
    const found = await Promise.all(ids.map(latest));
    cache.versions = Object.fromEntries(ids.map((id, i) => [id, found[i]]));
    await setSetting("cache", cache);
    return true;
  })().finally(() => (running = null));
  return running;
}

/** `{ state, version }`: "update", "current", or "unknown" when the check did not answer. */
export function updateOf(id) {
  const version = getSetting("online") ? getSetting("cache").versions?.[id] : null;
  if (!version) return { state: "unknown" };
  return { state: foundry.utils.isNewerVersion(version, infoOf(id).version.replace(/-dev\..*$/, "")) ? "update" : "current", version };
}

/** One quiet notice on load, for a GM: a module new to the family, or a major update. Each is told once. */
export async function notice(open, T) {
  if (!game.user.isGM || !getSetting("online") || !getSetting("notify")) return;
  await refresh();
  const seen = foundry.utils.deepClone(getSetting("seen"));
  const all = catalog().mods.map((m) => m.id);
  const fresh = seen.mods ? all.filter((id) => !seen.mods.includes(id) && statusOf(id) === "none") : [];
  const major = (v) => Number.parseInt(v, 10) || 0;
  const { active, off } = family();
  const majors = [DATA_ID, ...active, ...off].filter((id) => {
    const u = updateOf(id);
    return u.state === "update" && major(u.version) > Math.max(major(infoOf(id).version), seen.majors?.[id] ?? 0);
  });
  await setSetting("seen", { mods: [...new Set([...(seen.mods ?? []), ...all])], majors: { ...seen.majors, ...Object.fromEntries(majors.map((id) => [id, major(updateOf(id).version)])) } });
  const about = fresh[0] ?? majors[0];
  if (!about) return;
  const note = ui.notifications.info(T(fresh.length ? "Notice.New" : "Notice.Major", { name: nameOf(about) }));
  note?.element?.addEventListener("click", () => (fresh.length ? open(about) : open()));
}

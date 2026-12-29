/** The modules that handed Outpost their pages. The format is described in docs/declaration.md. */
import { attempt } from "./util.js";

export const SCHEMA = 1;
const MODES = ["free", "default", "forced"];
const entries = new Map(); // id -> declaration, normalized
const listeners = new Set();

export const onRegister = (fn) => listeners.add(fn);
export const declarationOf = (id) => entries.get(id);
export const registeredIds = () => [...entries.keys()];

/** Takes a module's declaration. Returns true when Outpost can draw it. */
export function register(declaration) {
  const fail = (why) => {
    console.error(`Outrider's Outpost | ${declaration?.id ?? "a module"} was not added: ${why}`);
    return false;
  };
  if (!declaration || typeof declaration.id !== "string" || !Array.isArray(declaration.sections)) return fail("it needs an id and sections");
  if (declaration.schema !== SCHEMA) return fail(`it uses format ${declaration.schema}, this Outpost knows ${SCHEMA}. Update Outpost.`);
  const sections = declaration.sections.map((s) => ({ ...s, groups: s.groups ?? [{ fields: s.fields ?? [] }] }));
  const ids = sections.map((s) => s.id);
  if (ids.some((id) => typeof id !== "string") || new Set(ids).size !== ids.length) return fail("every section needs its own id");
  const keys = sections.flatMap((s) => s.groups.flatMap((g) => g.fields ?? [])).map((f) => f.key);
  if (keys.some((k) => typeof k !== "string") || new Set(keys).size !== keys.length) return fail("every field needs its own key");
  entries.set(declaration.id, { ...declaration, sections, io: { ...defaultIO(declaration), ...declaration.io } });
  for (const fn of listeners) attempt("register listener", fn);
  return true;
}

export const fieldsIn = (section) => section.groups.flatMap((g) => g.fields ?? []);
export const hasValue = (f) => !["button", "note"].includes(f.type);

/** The policy modes a GM may pick for a field. */
export const modesFor = (f) => (Array.isArray(f.policy) ? MODES.filter((m) => m === "free" || f.policy.includes(m)) : f.policy ? MODES : []);

/**
 * How values are read and written. A module with rules of its own passes `io` with the functions it
 * wants to replace. The policy functions use the family's two settings, `policies` (world) and
 * `ownKeys` (client), which the module registers.
 */
function defaultIO({ id, sections }) {
  // A color setting gives Foundry's Color, a number inside. The panel and the stored policies work with "#rrggbb".
  const plain = (v) => (foundry.utils.Color && v instanceof foundry.utils.Color ? v.css : foundry.utils.deepClone(v));
  const get = (key) => plain(game.settings.get(id, key));
  const initial = (key) => plain(game.settings.settings.get(`${id}.${key}`)?.default);
  const has = (key) => game.settings.settings.has(`${id}.${key}`);
  const list = () => sections.flatMap((s) => s.groups?.flatMap((g) => g.fields ?? []) ?? s.fields ?? []);
  const allowed = (key) => modesFor(list().find((f) => f.key === key) ?? {});
  const policyOf = (key) => {
    const p = has("policies") ? get("policies")?.[key] : null;
    return allowed(key).includes(p?.mode) ? p : { mode: "free" };
  };
  const ownKeys = () => (has("ownKeys") ? (get("ownKeys") ?? []) : []);
  const setPolicy = async (key, mode) => {
    if (!game.user.isGM || !allowed(key).includes(mode) || !has("policies")) return;
    const all = foundry.utils.deepClone(get("policies") ?? {});
    if (mode === "free") delete all[key];
    else all[key] = { mode, value: get(key) };
    await game.settings.set(id, "policies", all);
  };
  const follow = async (key) => {
    const { mode } = policyOf(key);
    if (game.user.isGM && mode !== "free") await setPolicy(key, mode);
  };
  return {
    /** What a reset leads to: the module's default, or for a player the GM's, when there is one. */
    defaultOf(key) {
      const p = policyOf(key);
      return !game.user.isGM && p.value !== undefined ? foundry.utils.deepClone(p.value) : initial(key);
    },
    policyOf,
    setPolicy,
    hasOwn: (key) => ownKeys().includes(key),
    isLocked: (key) => !game.user.isGM && policyOf(key).mode === "forced",
    /** The value in effect for this user, after the GM's policy. */
    read(key) {
      const own = get(key);
      if (game.user.isGM) return own;
      const p = policyOf(key);
      if (p.value === undefined) return own;
      return p.mode === "forced" || (p.mode === "default" && !ownKeys().includes(key)) ? p.value : own;
    },
    async write(key, value) {
      await game.settings.set(id, key, value);
      if (has("ownKeys") && !ownKeys().includes(key)) await game.settings.set(id, "ownKeys", [...ownKeys(), key]);
      await follow(key);
    },
    /** Back to the default. For a player that is the GM's default, when there is one. */
    async clear(key) {
      await game.settings.set(id, key, initial(key));
      if (has("ownKeys") && ownKeys().includes(key)) await game.settings.set(id, "ownKeys", ownKeys().filter((k) => k !== key));
      await follow(key);
    },
  };
}

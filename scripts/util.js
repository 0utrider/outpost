/** Small helpers shared by the panel's files. */
import { I18N_ROOT } from "./constants.js";

export const T = (key, data) => (data ? game.i18n.format(`${I18N_ROOT}.${key}`, data) : game.i18n.localize(`${I18N_ROOT}.${key}`));

/** A declaration's text: an i18n key or plain text. */
export const text = (s) => (s && game.i18n.has(s) ? game.i18n.localize(s) : String(s ?? ""));

/** A hint as lines: `{ title, text, url }`. A declaration gives one text, or a list of texts and such lines. */
export const hintLines = (hint) => [hint ?? []].flat().map((l) => (typeof l === "object" ? { ...l, title: text(l.title), text: text(l.text) } : { text: text(l) }));
/** The same as one text, to search in. */
export const hintText = (hint) => hintLines(hint).map((l) => `${l.title ?? ""} ${l.text}`).join(" ");

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

/** An icon class list. Only class names get through. */
export const icon = (name) => `<i class="${/^[\w\s-]+$/.test(name ?? "") ? name : "fa-solid fa-circle"}" inert></i>`;

/** A web link that is safe to open, or null. */
export const webUrl = (url) => {
  try {
    const u = new URL(url);
    return ["https:", "http:"].includes(u.protocol) ? u.href : null;
  } catch {
    return null;
  }
};

/** Runs a module's callback. A broken module must not take the panel down with it. */
export function attempt(label, fn, fallback) {
  try {
    return fn();
  } catch (err) {
    console.error(`Outrider's Outpost | ${label}`, err);
    return fallback;
  }
}

const norm = (v) => (Array.isArray(v) ? JSON.stringify([...v].map((x) => JSON.stringify(x)).sort()) : typeof v === "object" && v ? JSON.stringify(v) : String(v ?? "").toLowerCase());
/** Whether two field values are the same: 2 and "2", "#FF9D00" and "#ff9d00", lists in any order. */
export const same = (a, b) => norm(a) === norm(b);
/** The same, but text in a text field keeps its capitals. */
export const sameValue = (f, a, b) => (f.type === "text" ? String(a ?? "") === String(b ?? "") : f.type === "custom" ? JSON.stringify(a) === JSON.stringify(b) : same(a, b));

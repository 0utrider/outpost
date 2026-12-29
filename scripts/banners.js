/** Banners at the top of a page. The module gives plain data, Outpost owns the look. */
import { getSetting, setSetting } from "./settings.js";
import { attempt, esc, icon, T, text, webUrl } from "./util.js";

const TONES = {
  news: "fa-solid fa-bullhorn",
  info: "fa-solid fa-circle-info",
  success: "fa-solid fa-circle-check",
  warning: "fa-solid fa-triangle-exclamation",
  problem: "fa-solid fa-circle-xmark",
};
const URGENT = ["warning", "problem"];

const HEX = /^#[0-9a-f]{6}$/i;
const hex = (c) => (HEX.test(c ?? "") ? c : null);
const luminance = (h) => [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
/** The wanted color when it can be read on the background, else white or near black. */
export const readable = (background, wanted) => (wanted && contrast(background, wanted) >= 4.5 ? wanted : contrast(background, "#ffffff") >= 4.5 ? "#ffffff" : "#17151d");

const list = (source) => {
  const value = typeof source === "function" ? attempt("banner", source, null) : source;
  return [value].flat().filter((b) => b && typeof b === "object");
};
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** What to show on a page: its own banners, then the module's. News waits while something is wrong. Two at most. */
export function bannersFor(declaration, section) {
  const closed = getSetting("dismissed");
  const open = (b) => (!b.gm || game.user.isGM) && !(b.until && today() > b.until) && !(b.id && closed.includes(`${declaration.id}.${b.id}`));
  const own = list(section.banner).filter(open);
  const wide = list(declaration.banner).filter(open);
  const urgent = [...own, ...wide].filter((b) => URGENT.includes(b.tone));
  return (urgent.length ? [...urgent, ...[...own, ...wide].filter((b) => !URGENT.includes(b.tone) && b.tone !== "news")] : [...own, ...wide]).slice(0, 2);
}

export function bannerHtml(b, id, index) {
  const tone = TONES[b.tone] ? b.tone : "info";
  const [background, color, wanted] = [hex(b.background), hex(b.color), hex(b.textColor)];
  const style = background
    ? `--oop-b-bg:${background};--oop-b-line:${color ?? background};--oop-b-text:${readable(background, wanted)};--oop-b-icon:${readable(background, color)}`
    : color ? `--oop-tone:${color}` : "";
  const links = (b.links ?? []).map((l, i) => `<button type="button" data-action="bannerLink" data-banner="${index}" data-link="${i}">${l.icon ? icon(l.icon) : ""} ${esc(text(l.label))}</button>`).join("");
  const close = (b.dismiss ?? !URGENT.includes(tone)) && b.id;
  return `<aside class="oop-banner oop-tone-${tone}${background ? " is-custom" : ""}" style="${style}" role="note">
    ${icon(b.icon ?? TONES[tone])}
    <div class="oop-banner-text">${b.title ? `<strong>${esc(text(b.title))}</strong> ` : ""}<span>${esc(text(b.text))}</span></div>
    ${links ? `<div class="oop-banner-links">${links}</div>` : ""}
    ${close ? `<button type="button" class="oop-banner-close" data-action="bannerClose" data-id="${esc(`${id}.${b.id}`)}" aria-label="${esc(T("Dismiss"))}" data-tooltip><i class="fa-solid fa-xmark" inert></i></button>` : ""}
  </aside>`;
}

/** Follows a banner's link: a page of the module, a web page, or the module's own action. */
export function followLink(link, id, go) {
  if (link.page) return go(id, link.page);
  const url = webUrl(link.url);
  if (url) return void window.open(url, "_blank", "noopener,noreferrer");
  if (link.onClick) attempt("banner action", () => link.onClick());
}

export const dismiss = (key) => setSetting("dismissed", [...new Set([...getSetting("dismissed"), key])]);

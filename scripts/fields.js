/** Draws one field as a row, and reads or writes the value it shows. */
import { modesFor } from "./registry.js";
import { attempt, esc, hintLines, icon, T, text, webUrl } from "./util.js";

const TYPES = ["switch", "select", "range", "number", "text", "color", "checklist", "custom", "button", "note"];

/** `[[value, label, extra?]]`. `options` may be a function, for choices that come from elsewhere. */
export const optionsOf = (f) => {
  const list = f.optionsFn ? attempt(`options of ${f.key}`, () => f.optionsFn(), []) : f.options;
  return Array.isArray(list) ? list : [];
};

/** A button's label or icon may be a function, for one that changes while it runs. */
const live = (v) => (typeof v === "function" ? attempt("button label", v, "") : v);

/** A value in words, for the reset button. */
export function valueText(f, value) {
  if (f.type === "switch") return T(value ? "On" : "OffWord");
  if (f.type === "select") return text(optionsOf(f).find(([v]) => String(v) === String(value))?.[1] ?? value);
  if (f.type === "range" || f.type === "number") return `${value}${f.unit ?? ""}`;
  if (f.type === "checklist" || f.type === "custom") return f.defaultText ? text(f.defaultText) : T("OriginalChoice");
  return String(value ?? "") || T("Empty");
}

function control(f, value, off) {
  const label = esc(text(f.label));
  const dis = off ? "disabled" : "";
  switch (f.type) {
    case "switch":
      return `<label class="oop-toggle"><input type="checkbox" data-input aria-label="${label}" ${value ? "checked" : ""} ${dis}><span></span></label>`;
    case "select": {
      const options = optionsOf(f);
      // A stored choice that is no longer offered stays listed, so the select never shows another one in its place.
      const all = options.some(([v]) => String(v) === String(value)) ? options : [...options, [value, T("UnknownChoice", { value })]];
      return `<select data-input aria-label="${label}" ${dis}>${all.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(value) ? "selected" : ""}>${esc(text(l))}</option>`).join("")}</select>`;
    }
    case "range":
      return `<input type="range" data-input aria-label="${label}" min="${Number(f.min)}" max="${Number(f.max)}" step="${Number(f.step ?? 1)}" value="${esc(value)}" ${dis}><output>${esc(value)}${esc(f.unit ?? "")}</output>`;
    case "number":
      return `<input type="number" data-input aria-label="${label}" ${f.min === undefined ? "" : `min="${Number(f.min)}"`} ${f.max === undefined ? "" : `max="${Number(f.max)}"`} step="${esc(f.step ?? "any")}" value="${esc(value)}" ${dis}>`;
    case "text":
      return `<input type="text" data-input aria-label="${label}" value="${esc(value)}" spellcheck="false" ${dis}>`;
    case "color":
      return `<input type="color" data-input aria-label="${label}" value="${esc(value)}" ${dis}>`;
    case "button":
      return `<button type="button" data-action="fieldButton" data-key="${esc(f.key)}">${f.icon ? icon(live(f.icon)) : ""} ${esc(text(live(f.buttonLabel) ?? f.label))}</button>`;
    default:
      return "";
  }
}

function checklist(f, value, off) {
  const set = new Set((Array.isArray(value) ? value : []).map(String));
  return `<div class="oop-checklist oop-wide" data-input role="group" aria-label="${esc(text(f.label))}">${optionsOf(f).map(([v, l, x = {}]) => {
    const on = f.store === "unchecked" ? !set.has(String(v)) : set.has(String(v));
    return `<label><input type="checkbox" value="${esc(v)}" ${on ? "checked" : ""} ${off ? "disabled" : ""}> ${x.icon ? icon(x.icon) : ""}<span>${esc(text(l))}</span>${x.badge ? ` <em>${esc(text(x.badge))}</em>` : ""}</label>`;
  }).join("")}</div>`;
}

const hintHtml = ({ title, text: line, url }) => {
  const href = webUrl(url);
  const name = title && (href ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(title)}</a>` : esc(title));
  return `<p>${name ? `<strong>${name}</strong>: ` : ""}${esc(line)}</p>`;
};

/** The row's HTML. `s` is what the panel knows: value, mode, locked, off, isGM, fallback (the default). */
export function rowHtml(id, f, s) {
  const known = TYPES.includes(f.type);
  const off = s.locked || s.off;
  const head = `<div class="oop-text"><strong>${esc(text(f.label))}</strong>${hintLines(f.hint).map(hintHtml).join("")}
    ${(f.links ?? []).map((l) => [l, webUrl(l.url)]).filter(([, url]) => url).map(([l, url]) => `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(text(l.label))}</a>`).join(" ")}
    ${known ? "" : `<p class="oop-warn">${icon("fa-solid fa-triangle-exclamation")} ${esc(T("UnknownField"))}</p>`}
    ${s.locked ? `<p class="oop-lock">${icon("fa-solid fa-lock")} ${esc(T("LockedByGM"))}</p>` : s.mode === "default" && !s.isGM ? `<p class="oop-lock">${icon("fa-solid fa-user-shield")} ${esc(T("DefaultByGM"))}</p>` : ""}</div>`;
  const open = `<div class="oop-row${off ? " is-off" : ""}" data-mod="${esc(id)}" data-row="${esc(f.key)}">${head}`;
  if (!known || f.type === "note") return `${open}</div>`;
  if (f.type === "button") return `${open}<div class="oop-controls">${control(f, null, off)}</div></div>`;
  const modes = s.isGM && !s.off ? modesFor(f) : [];
  const policy = modes.length
    ? `<label class="oop-policy" data-tooltip="${esc(T("EveryoneHint"))}"><span>${esc(T("Everyone"))}</span><select data-policy>${modes.map((m) => `<option value="${m}" ${m === s.mode ? "selected" : ""}>${esc(T(`Mode.${m}`))}</option>`).join("")}</select></label>`
    : "";
  const reset = esc(T("ResetField", { value: valueText(f, s.fallback) }));
  return `${open}<div class="oop-controls">${control(f, s.value, off)}${policy}
      <button type="button" class="oop-reset" data-action="resetField" data-tooltip="${reset}" aria-label="${reset}">${icon("fa-solid fa-rotate-left")}</button></div>
    ${f.type === "checklist" ? checklist(f, s.value, off) : f.type === "custom" ? '<div class="oop-custom oop-wide" data-custom></div>' : ""}</div>`;
}

/** The value a row shows now, in the shape the setting stores. */
export function readRow(f, row, before) {
  const el = row.querySelector("[data-input]");
  switch (f.type) {
    case "switch":
      return el.checked;
    case "range":
      return Number(el.value);
    case "number":
      return el.value === "" || !el.validity.valid ? before : Number(el.value);
    case "select":
      // Option values are text in the page; hand back the declared one, so numbers stay numbers.
      return optionsOf(f).find(([v]) => String(v) === el.value)?.[0] ?? before;
    case "checklist": {
      const shown = [...el.querySelectorAll("input")];
      const listed = new Set(shown.map((b) => b.value));
      const picked = new Set(shown.filter((b) => b.checked !== (f.store === "unchecked")).map((b) => b.value));
      // Entries that are not offered right now are kept.
      return [...(Array.isArray(before) ? before : []).filter((v) => !listed.has(String(v))), ...optionsOf(f).map(([v]) => v).filter((v) => picked.has(String(v)))];
    }
    default:
      return el.value;
  }
}

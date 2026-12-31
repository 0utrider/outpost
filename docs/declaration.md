# How a module adds its pages to the Outpost Panel

A module describes its settings as data. Outpost draws them and supplies the menu, search, resets, the changed marks, the GM's
"Everyone" choice and Save. The module still registers its own settings, with `config: false`; type, default and scope come from there.

Copy `outpost-bridge.js` into the module and call it once, at the top level of the entry script:

```js
import { connectOutpost } from "./lib/outpost-bridge.js";
connectOutpost({ declaration, packageId: PACKAGE_ID, name: "Things Got Dicey", icon: "dicey-glyph" });
```

Add `gmOnly: true` when players have nothing to set: it hides the button in Game Settings from them. `declaration` may be a function,
and may return null to stay out.

### Macros that open the settings

`connectOutpost` returns a function. Put it on the module's api, and have every macro, keybinding or button that used to open the old window
call it. It opens the panel at the module (or at one page: `openSettings("holidays")`). When Outpost is not active, a GM gets the popup with the
two buttons, and a player is told to ask their GM.

```js
const openSettings = connectOutpost({ declaration, packageId: PACKAGE_ID, name: "Things Got Dicey", menuKey: "settingsWindow" });
Hooks.once("init", () => { game.modules.get(PACKAGE_ID).api.openSettings = openSettings; }); // after the api object exists
```

```js
// The macro: opens the Things Got Dicey settings.
const mod = ["dicey", "dicey-dev"].map((id) => game.modules.get(id)).find((m) => m?.active);
if (mod) mod.api.openSettings();
else ui.notifications.warn("Things Got Dicey is not active in this world.");
```

`menuKey` is the key the old window had in `registerMenu`. Macros that people copied from the old one look the window up by that key, so with it they
open the panel too, or the popup when Outpost is not active (bridge version 2; with version 1 they say the module is not active).

### Pages that come and go

`register` can be called again at any time with a new declaration for the same `id`, when a page depends on a world switch for example. An open panel
follows (from Outpost 1.0.3): if the page on screen is gone, it goes to the module's first page, and unsaved edits to fields that no longer exist are dropped.
Edits to every other field stay.

Without the bridge: `Hooks.once("outriderOutpost.register", (outpost) => outpost.register(declaration))`, and
`game.modules.get("outrider-outpost").api.open("dicey", "holidays")` to open a page. The hook fires during `setup`.
`register` returns false, and logs why, when it cannot use a declaration.

## Declaration

```js
{
  schema: 1,
  id: "dicey",                 // the namespace the settings are registered under
  title: "Things Got Dicey",   // shown without "Outrider's"
  image: "modules/dicey/assets/icon.webp",
  sections: [ /* pages */ ],
  footer: [ /* buttons */ ],   // or a function, read each time the footer is drawn
  macros: { folder: "ohpModsMacroFldr" }, // adds a Macros button that shows this world folder
  banner: { /* see Banners */ },
  io: { /* see Values */ },
}
```

Text may be plain or an i18n key. It is never read as HTML. Icons are class names (`"fa-solid fa-gift"`).

**Page:** `id`, `label`, `icon`, `fields` (or `groups: [{ title, hint, status, fields }]`), and optionally `group` (a small heading above it in
the menu), `gm`, `banner`, and `status: () => ({ usable, note, link })`. A page or a group that is not usable is
greyed out with the note, and `link` adds "Get it".
A module with one page has no branches in the menu.

**Footer button:** `label`, `icon`, `hint`, `onClick(form, panel)`, and optionally `gm`, `needsModule`, `showIf()`. Outpost's own button is
always first, the Macros button last. `panel` is the window: `panel.minimize()` clears the view and keeps unsaved changes.

## Fields

Every field has `key` (unique in the module), `type`, `label`, and usually `hint`: one text, or a list of lines. A line is a text or
`{ title, text, url }`, shown as "**title**: text" with the title linked when there is a `url`. Color settings are read and written as `"#rrggbb"`.

| Type | Options |
|---|---|
| `switch`, `text`, `color` | |
| `select` | `options: [[value, label], ...]` or `optionsFn: () => options`. A stored value that is no longer offered stays listed |
| `range`, `number` | `min`, `max`, `step`, `unit` |
| `checklist` | `options: [[value, label, { icon, badge }], ...]`. `store: "unchecked"` keeps the unticked ones, so new entries start ticked |
| `custom` | `render(element, { value, set, disabled, form })`: the module draws the control and calls `set(newValue)` |
| `button` | `buttonLabel`, `icon` (either may be a function), `onClick(form, panel)`, `disabled(form)`. Stores nothing |
| `note` | Text only |

| For any field | Meaning |
|---|---|
| `gm: true` | Players do not see it. World settings are always left out for players |
| `policy: true` or `["free", "default"]` | The GM gets the "Everyone" choice, with all three modes or only those listed |
| `needs: ["otherKey", value]` or `(form) => boolean` | Greyed while it has no effect |
| `needsModule: "dicer"` | Left out while that module is not active |
| `reload: true` | Asks for a reload after saving. `requiresReload` on the setting does the same |
| `links: [{ label, url }]` | Web links under the hint |
| `defaultText` | How the reset button names the default of a `custom` or `checklist` field |

`form.value("key")` gives a value as the panel shows it, saved or not. `form.refresh()` redraws the page,
for a button whose label changed. `onClose()` on the declaration runs when the panel closes, to stop a preview for example.

A type this version of Outpost does not know shows "Update Outrider's Outpost" in that row. The rest of the page works.

## Values

`policy` needs two settings, which the module registers: `policies` (world, Object, `{}`) and `ownKeys` (client, Array, `[]`).
A module with rules of its own passes `io` with the functions to replace: `read(key)`, `write(key, value)`, `clear(key)`,
`defaultOf(key)`, `policyOf(key)`, `setPolicy(key, mode)`, `hasOwn(key)`, `isLocked(key)`.

## Banners

On the declaration (all its pages) or on one page. One, a list, or a function.

```js
{ id: "news-2.0.1", tone: "news", title: "New in 2.0.1", text: "Mardi Gras and Valentine's dice.",
  links: [{ label: "Try it", icon: "fa-solid fa-dice-d4", page: "shapes" }, { label: "What changed", url: "https://..." }] }
```

- `tone`: `news`, `info`, `success`, `warning` or `problem`. It sets the color and the icon; `icon` overrides the icon.
- `links`: each has `page` (of this module), `url` (new tab) or `onClick()`.
- `color`, `background`, `textColor` (`#rrggbb`): the module's own colors. Text too close to the background is replaced.
- `dismiss`: news, info and success can be closed, warnings and problems cannot, unless this says otherwise. Closing needs an `id`; a new
  `id` shows again.
- `gm: true`: only for GMs. `until: "2027-01-06"`: the last day it shows.
- Two at most. News waits while there is a warning or a problem.

/** Outpost's own settings. The visible ones are drawn by the panel, like any other module's. */
import { DATA_ID, I18N_ROOT, PACKAGE_ID } from "./constants.js";

const SETTINGS = {
  showMore: { type: Boolean, default: true },
  online: { type: Boolean, default: true },
  notify: { type: Boolean, default: true },
  dismissed: { type: Array, default: [] }, // banner ids this user closed
  seen: { type: Object, default: {} }, // what the load notice already told: { mods: [ids], majors: { id: n } }
  syncedVersion: { type: String, default: "", scope: "world" }, // the version whose macro this world has (content.js)
  cache: { type: Object, default: {} }, // the last online check: { at, catalog, versions }
};

export const getSetting = (key) => game.settings.get(DATA_ID, key);
export const setSetting = (key, value) => game.settings.set(DATA_ID, key, value);

export function registerSettings(open) {
  for (const [key, data] of Object.entries(SETTINGS)) game.settings.register(DATA_ID, key, { scope: "client", config: false, ...data });

  // Foundry wants an application class here. This one opens the panel and draws nothing itself.
  class PanelMenu extends foundry.applications.api.ApplicationV2 {
    async render() {
      open();
      return this;
    }
  }
  // Under the installed id, so Foundry lists it under the module's name in a dev build too.
  game.settings.registerMenu(PACKAGE_ID, "panel", {
    name: `${I18N_ROOT}.Menu.Name`,
    label: `${I18N_ROOT}.Menu.Label`,
    hint: `${I18N_ROOT}.Menu.Hint`,
    icon: "oop-menu-icon",
    type: PanelMenu,
    restricted: false,
  });
}

/** Entry point: the dev build guard, the public API and start-up. */
import { DATA_ID, I18N_ROOT, PACKAGE_ID, prodActive } from "./constants.js";
import { syncContent } from "./content.js";
import { loadBundled, notice } from "./family.js";
import { outpost } from "./pages.js";
import { OutpostPanel } from "./panel.js";
import { register, SCHEMA } from "./registry.js";
import { registerSettings } from "./settings.js";
import { T } from "./util.js";

const open = (id, section) => OutpostPanel.open(id, section);
const api = Object.freeze({ schema: SCHEMA, register, open });

Hooks.once("init", () => {
  if (prodActive()) return;
  registerSettings(() => open());
  game.modules.get(PACKAGE_ID).api = api;
});

// Every module's scripts have run by now, so the order they load in does not matter.
Hooks.once("setup", async () => {
  if (prodActive()) return;
  register(outpost);
  Hooks.callAll("outriderOutpost.register", api);
});

Hooks.once("ready", async () => {
  if (prodActive()) {
    ui.notifications.error(game.i18n.format(`${I18N_ROOT}.ProdActive`, { dev: PACKAGE_ID, prod: DATA_ID }), { permanent: true });
    return;
  }
  await loadBundled();
  syncContent(); // on its own: the panel does not wait for it
  console.log(`${PACKAGE_ID} | ready`);
  await notice(open, T);
});

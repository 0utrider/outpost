/**
 * World content: the Outpost Panel macro is copied from the Macros compendium into the world, with the family's
 * shared helper (lib/outrider-mods.js, copied verbatim). Unlike the other modules' macros it goes straight into the
 * "Outrider's Mods" folder, not into a subfolder: it belongs to all of them. Only the active GM syncs, once per
 * version, and again when the macro or the pack is found out of place.
 */
import { DATA_ID, PACKAGE_ID } from "./constants.js";
import { macrosNeedSync, packsNeedPlacement, supported, syncModuleMacros, syncModulePacks } from "./lib/outrider-mods.js";
import { getSetting, setSetting } from "./settings.js";

const SCOPES = [DATA_ID, `${DATA_ID}-dev`];

/**
 * The helper finds its macros by a flag under the installed id. With the source id under both ids, a world that goes
 * from the dev build to the release, or back, keeps one macro. The flags are read raw and written with update():
 * getFlag and setFlag refuse the id of a module that is not active.
 */
async function alignFlags() {
  for (const macro of game.macros) {
    const source = SCOPES.map((scope) => macro.flags?.[scope]?.syncedFrom).find(Boolean);
    const missing = source ? SCOPES.filter((scope) => macro.flags?.[scope]?.syncedFrom !== source) : [];
    if (missing.length) await macro.update(Object.fromEntries(missing.map((scope) => [`flags.${scope}.syncedFrom`, source])));
  }
}

/** The pack names the icon under the release id. In a dev build, point the world copy at this install. */
async function fixDevIcon() {
  if (PACKAGE_ID === DATA_ID) return;
  const from = `modules/${DATA_ID}/`;
  for (const macro of game.macros) {
    if (macro.flags?.[PACKAGE_ID]?.syncedFrom && macro.img?.startsWith(from)) await macro.update({ img: macro.img.replace(from, `modules/${PACKAGE_ID}/`) });
  }
}

export async function syncContent() {
  if (!supported() || !game.users.activeGM?.isSelf) return;
  try {
    await alignFlags();
    const { version } = game.modules.get(PACKAGE_ID);
    if (getSetting("syncedVersion") === version && !packsNeedPlacement(PACKAGE_ID) && !macrosNeedSync(PACKAGE_ID)) return;
    await syncModulePacks(PACKAGE_ID);
    await syncModuleMacros(PACKAGE_ID);
    await alignFlags();
    await fixDevIcon();
    await setSetting("syncedVersion", version);
  } catch (err) {
    console.warn(`${PACKAGE_ID} | could not add the macro to this world`, err);
  }
}

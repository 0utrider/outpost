/** The Macros button: opens the Macros sidebar at a module's folder and points at it with a one-step tour. */
import { DATA_ID } from "./constants.js";
import { T } from "./util.js";

const folderOf = (declaration) => game.folders?.get(declaration?.macros?.folder);

/** Whether this user sees the folder in the sidebar. `visible` asks for permission on the folder itself, which players do not have. */
export const hasMacros = (declaration) => folderOf(declaration)?.displayed ?? false;

export async function showMacros(declaration, panel) {
  const target = folderOf(declaration);
  if (!target) return;
  ui.sidebar.expand();
  ui.sidebar.changeTab("macros", "primary");
  // Private to Foundry, there is no public way to open a folder. Without it the folder is still pointed at.
  if (game.folders._expanded) for (let f = target; f; f = f.folder) game.folders._expanded[f.uuid] = true;
  await ui.macros.render();
  const selector = `#macros [data-folder-id="${target.id}"] > header`;
  const header = document.querySelector(selector);
  if (!header) return;
  header.scrollIntoView({ block: "nearest" });
  // The sidebar slides open, and a tour drawn before it stops would point beside the folder.
  let box = header.getBoundingClientRect();
  for (let tries = 0; tries < 20; tries++) {
    await new Promise((resolve) => setTimeout(resolve, 150));
    const next = header.getBoundingClientRect();
    const still = next.x === box.x && next.right <= window.innerWidth;
    box = next;
    if (still) break;
  }
  // On a small screen the panel can cover the folder. Minimized, it keeps unsaved changes.
  const own = panel.element?.getBoundingClientRect();
  if (own && own.right > box.left && own.left < box.right && own.bottom > box.top && own.top < box.bottom) await panel.minimize();
  foundry.nue.Tour.activeTour?.exit();
  await new foundry.nue.Tour({
    namespace: DATA_ID,
    id: "macroFolder",
    title: T("Macros.Label"),
    steps: [{ id: "folder", selector, title: T("Macros.TourTitle"), content: T("Macros.TourText"), tooltipDirection: "LEFT" }],
  }).start();
}

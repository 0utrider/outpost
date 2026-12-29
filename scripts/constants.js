/** Ids and prefixes used across the module. */

/** The prod package id. Use it for settings and flags, so a dev build works on the world's real data. */
export const DATA_ID = "outrider-outpost";

/**
 * The id this copy is installed under, read from the module's own folder: "outrider-outpost" for
 * prod, "outrider-outpost-dev" for a dev build. Use it for file paths and log prefixes.
 */
export const PACKAGE_ID = new URL(import.meta.url).pathname.match(/\/modules\/([^/]+)\//)?.[1] ?? DATA_ID;

/** True when this is a dev build and the prod module is also active in the world; the dev build then stays idle. */
export const prodActive = () => PACKAGE_ID !== DATA_ID && !!game.modules.get(DATA_ID)?.active;

export const I18N_ROOT = "OUTPOST";

/** CSS class prefix. A literal, never built from the id: the dev build has another id, the styles do not. */
export const CSS = "oop";

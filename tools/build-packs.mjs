/* Builds packs/ from src/packs/. Needs the Foundry CLI: set FVTT_CLI_FROM to a folder that has @foundryvtt/foundryvtt-cli installed. */
import { readdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(`${process.env.FVTT_CLI_FROM ?? process.cwd()}/`);
const { compilePack } = await import(pathToFileURL(require.resolve("@foundryvtt/foundryvtt-cli")).href);
const root = fileURLToPath(new URL("../", import.meta.url));
for (const name of readdirSync(join(root, "src/packs"))) {
  const out = join(root, "packs", name);
  rmSync(out, { recursive: true, force: true });
  await compilePack(join(root, "src/packs", name), out, { log: true });
  for (const f of ["LOG", "LOG.old", "LOCK"]) rmSync(join(out, f), { force: true });
}

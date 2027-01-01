/* Runs the real panel in a headless browser and checks what it does. Usage: node tools/harness/run.mjs [screenshot folder]
   Needs Playwright: set PLAYWRIGHT_FROM to a folder that has it installed. The network is stubbed. */
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(`${process.env.PLAYWRIGHT_FROM ?? process.cwd()}/`)("playwright");
const root = fileURLToPath(new URL("../../", import.meta.url));
const TYPES = { ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".html": "text/html", ".webp": "image/webp", ".svg": "image/svg+xml" };
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replaceAll("\\", "/").replace(/^\/modules\/outrider-outpost\//, "/");
  const file = join(root, path);
  if (!file.startsWith(root) || !existsSync(file) || !statSync(file).isFile()) return res.writeHead(404).end();
  res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
  createReadStream(file).pipe(res);
}).listen(0, "127.0.0.1");
await new Promise((r) => server.once("listening", r));
const base = `http://127.0.0.1:${server.address().port}/tools/harness/index.html`;
const shots = process.argv[2];
const browser = await chromium.launch();
let bad = 0;
const check = (name, ok, got) => { if (!ok) bad++; console.log(ok ? "ok  " : "FAIL", name, ok ? "" : JSON.stringify(got)); };

async function open(query = "", { site = "up", versions = "2.1.0", list = null } = {}) {
  const page = await browser.newPage({ viewport: { width: 1080, height: 720 } });
  page.setDefaultTimeout(6000);
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  await page.route("https://0utrider.github.io/**", (r) => (site === "down" ? r.abort() : r.request().url().includes("/mods/") ? r.fulfill({ contentType: "text/html", body: "<body style='background:#17151d;color:#eee'><h1>Live page</h1><script>parent.postMessage({type:'outpost:ready'},'*')</script>" }) : r.fulfill({ status: 404, body: "" })));
  await page.route("https://raw.githubusercontent.com/**", (r) => (r.request().url().includes("dicey") ? r.fulfill({ json: { version: versions }, headers: { "access-control-allow-origin": "*" } }) : r.abort()));
  if (list) await page.route("https://0utrider.github.io/outpost/catalog.json", (r) => r.fulfill({ json: list, headers: { "access-control-allow-origin": "*" } }));
  await page.goto(`${base}?${query}`);
  await page.waitForFunction(() => window.up).catch(() => { throw Error(`the harness did not start: ${page.errors.join("; ")}`); });
  return page;
}
const shot = (p, name) => (shots ? p.screenshot({ path: join(shots, `${name}.png`) }) : null);
const txt = (p, s) => p.locator(s).first().innerText();
const go = (p, id, section) => p.evaluate(([a, b]) => { api.open(a, b); }, [id, section]).then(() => p.waitForSelector(".oop-nav button", { state: "attached" }));
const row = (k) => `[data-row="${k}"]`;

async function gm() {
  const p = await open();
  check("bad declarations refused, good ones taken", JSON.stringify(await p.evaluate(() => registered)) === "[true,true,false,false]", await p.evaluate(() => registered));
  await go(p);
  await p.waitForSelector(".oop-update");
  const nav = (await txt(p, ".oop-nav")).replace(/\s+/g, " ");
  check("menu order: status, then name", /Outpost.*Home Settings About Active Armed & Dangerous Hero Points Newcomer Things Got Dicey Turned off RNG.*Not installed Cantrips.*Web Tools.*For other game systems Stellar Attunement SF2e/.test(nav), nav);
  check("home shows the update, admits what it could not check", (await txt(p, ".oop-update")).includes("2.1.0") && /1 update.*could not be checked/.test(await txt(p, ".oop-summary")), await txt(p, ".oop-summary"));
  await shot(p, "real-home");
  await go(p, "dicey");
  check("banner text is text", (await p.locator(".oop-banner b").count()) === 0);
  await shot(p, "real-dicey");
  await p.locator(".oop-banner button", { hasText: "Bad" }).click();
  await p.locator(`${row("holidayDice")} .oop-toggle`).click();
  check("changed mark, dependent row greyed", await p.evaluate(() => document.querySelector('[data-row=holidayDice]').classList.contains("is-changed") && document.querySelector('[data-row=pick]').classList.contains("is-unused")));
  await p.locator(".oop-foot button", { hasText: "Browse themes" }).click();
  check("callbacks see unsaved values, hidden buttons are hidden", JSON.stringify(await p.evaluate(() => log.calls)) === '[["themes",false]]' && !(await txt(p, ".oop-foot")).includes("Hidden"), await p.evaluate(() => log.calls));
  await p.locator(`${row("skip")} input[value=val]`).uncheck();
  await p.locator(`${row("holidayDice")} [data-policy]`).selectOption("forced");
  await p.locator('.oop-kids [data-section="effects"]').click();
  await p.locator(`${row("volume")} [data-input]`).fill("55");
  await p.locator(`${row("label")} [data-input]`).fill("hero");
  check("capitals count in text", await p.evaluate(() => document.querySelector('[data-row=label]').classList.contains("is-changed")));
  await p.locator(`${row("test")} button`).click();
  check("unknown field type explains itself", (await txt(p, row("later"))).includes("Update Outrider's Outpost"));
  await go(p, "newcomer");
  await p.locator(".own").click();
  check("Save counts every module", (await txt(p, "[data-action=save]")).includes("5 changes"), await txt(p, "[data-action=save]"));
  check("dot on the other module", (await p.locator('.oop-mod[data-mod="dicey"] .oop-dot').count()) === 1);
  check("nothing stored yet", (await p.evaluate(() => log.writes.filter(([k]) => /dicey|newcomer/.test(k)).length)) === 0);
  await p.locator("[data-action=save]").click();
  await p.waitForFunction(() => log.calls.some((c) => c[0] === "reload"));
  const w = await p.evaluate(() => Object.fromEntries(log.writes.filter(([k]) => /dicey|newcomer/.test(k))));
  check("Save writes only what changed, in the right shape", w["dicey.holidayDice"] === false && w["dicey.volume"] === 55 && JSON.stringify(w["dicey.skip"]) === '["gone","val"]' && w["newcomer.matrix"].a === 2 && w["dicey.policies"].holidayDice.mode === "forced" && w["dicey.policies"].holidayDice.value === false && !("dicey.sound" in w), w);
  check("clean after saving", await p.locator("[data-action=save]").isDisabled());
  await go(p, "dicey", "effects");
  await p.locator(`${row("bad")} .oop-toggle`).click();
  await p.locator("[data-action=save]").click();
  await p.waitForFunction(() => log.notes.some(([t]) => t === "error"));
  check("a refused value keeps its edit", (await txt(p, "[data-action=save]")).includes("1 change"));
  await p.evaluate(() => document.querySelector(".oop-foot [data-action=resetModule]").click());
  await p.locator("[data-action=save]").click();
  await p.waitForFunction(() => game.settings.get("dicey", "holidayDice") === true);
  check("reset clears own values and policy, only here", await p.evaluate(() => !game.settings.get("dicey", "ownKeys").includes("holidayDice") && !game.settings.get("dicey", "policies").holidayDice && game.settings.get("newcomer", "matrix").a === 2));
  await go(p, "dicey", "damage");
  check("unusable page: warning first, news waits, row disabled", (await p.locator(".oop-banner").count()) === 1 && (await p.locator(".oop-banner-close").count()) === 0 && (await p.locator(`${row("damage")} [data-input]`).isDisabled()));
  await shot(p, "real-damage");
  await go(p, "dicey", "mixed");
  check("a group can be off on its own; links are web links only", (await p.locator(`${row("m2")} [data-input]`).isDisabled()) && (await p.locator(`${row("m1")} [data-input]`).isEnabled()) && (await p.locator(".oop-status a").count()) === 1 && (await p.locator(`${row("m1")} a`).count()) === 1);
  const tint = p.locator(`${row("tint")} [data-input]`);
  check("a color setting reads as text and is not marked changed", (await tint.inputValue()) === "#ff9d00" && (await p.locator(`${row("tint")} .oop-reset`).isDisabled()));
  check("a hint can have lines, with linked titles", (await p.locator(`${row("tint")} .oop-text > p`).count()) === 2 && (await p.locator(`${row("tint")} p a`).innerText()) === "Keeley" && (await p.locator(`${row("tint")} b`).count()) === 0);
  await shot(p, "real-mixed");
  await tint.fill("#00ff80");
  await p.locator(`${row("tint")} [data-policy]`).selectOption("default");
  await p.locator("[data-action=save]").click();
  await p.waitForFunction(() => game.settings.get("dicey", "policies").tint);
  check("a color policy stores text", (await p.evaluate(() => game.settings.get("dicey", "policies").tint.value)) === "#00ff80");
  await p.locator("[data-action=macros]").click();
  await p.waitForFunction(() => log.calls.some((c) => c[0] === "tour"));
  check("the Macros button points at the folder and clears the view", await p.evaluate(() => log.calls.some((c) => c[0] === "minimize") && game.folders._expanded["Folder.mf"] === true));
  check("minimized, the window can shrink to its title bar", JSON.stringify(await p.evaluate(() => { const el = document.querySelector(".oop-panel"), size = () => { const c = getComputedStyle(el); return [c.minWidth, c.minHeight]; }; const open = size(); el.classList.add("minimized"); const small = size(); el.classList.remove("minimized"); return [open, small]; })) === '[["380px","320px"],["0px","0px"]]');
  await go(p, "newcomer");
  check("no Macros button without a folder", (await p.locator("[data-action=macros]").count()) === 0);
  await go(p, "dicey", "effects");
  await p.locator(`${row("stop")} button`).click();
  check("a button's label can change", (await txt(p, `${row("stop")} button`)).trim() === "Stop");
  await go(p, "dicey", "holidays");
  await p.locator(".oop-banner-close").click();
  await go(p, "dicey", "effects");
  check("a dismissed banner stays away", (await p.locator(".oop-banner").count()) === 0);
  await p.evaluate(() => game.settings.set("dicey", "sound", false));
  check("a change elsewhere shows", !(await p.locator(`${row("sound")} [data-input]`).isChecked()));
  await p.fill(".oop-search", "sound");
  check("search keeps focus and finds the row", (await p.evaluate(() => document.activeElement.matches(".oop-search"))) && (await p.locator(".oop-page [data-row]").count()) === 1);
  await p.locator(`${row("sound")} .oop-toggle`).click();
  await p.evaluate(() => { document.querySelector(".oop-panel"); });
  await p.evaluate(async () => { window.panel = api.open(); await panel.close(); });
  check("closing asks, and staying keeps the edit", (await p.evaluate(() => log.dialogs.length)) === 1 && (await p.locator(".oop-panel").count()) === 1);
  await p.evaluate(async () => { answer = "discard"; await panel.close(); });
  check("modules hear that the panel closed", await p.evaluate(() => log.calls.some((c) => c[0] === "closed")));
  check("discard closes without writing", (await p.locator(".oop-panel").count()) === 0 && (await p.evaluate(() => game.settings.get("dicey", "sound"))) === false);
  check("no page errors", !p.errors.length, p.errors);
}

async function states() {
  const p = await open();
  await go(p, "outrider-armed");
  await p.locator(".oop-state button").click();
  await go(p, "outrider-rng");
  await shot(p, "real-off");
  await p.locator(".oop-state button").click();
  check("old window and Manage Modules buttons", JSON.stringify(await p.evaluate(() => log.calls)) === '[["armed"],["manage"]]');
  await go(p, "outrider-stellar-attunement");
  await shot(p, "real-other-system");
  check("a module for another system says so", /Starfinder 2e/.test(await txt(p, ".oop-page")) && (await txt(p, '.oop-mod[data-mod="outrider-stellar-attunement"]')).includes("SF2e"));
  await go(p, "outrider-web-tools");
  await p.waitForFunction(() => !document.querySelector(".oop-cover"));
  check("live page shows", (await p.locator(".oop-page iframe").getAttribute("sandbox")).includes("allow-scripts") && !(await p.locator(".oop-page iframe").getAttribute("sandbox")).includes("same-origin"));
  await p.locator("[data-action=copyManifest]").click();
  await go(p, "outrider-outpost", "about");
  const links = await p.locator(".oop-iconlink").evaluateAll((all) => all.map((a) => [a.href, a.target, a.getAttribute("aria-label")]));
  check("collaborations link to Foundry and GitHub, in a new tab", links.length === 10 && links.every(([href, target, label], i) => target === "_blank" && label && href.startsWith(i % 2 ? "https://github.com/" : "https://foundryvtt.com/packages/")), links);
  await shot(p, "real-about");
  await p.locator("[data-action=support]").click();
  const copied = await p.evaluate(() => log.copied);
  check("manifest and support info copied", copied[0] === "https://github.com/0utrider/outrider-web-tools/releases/latest/download/module.json" && copied[1].includes("Foundry VTT 14.371") && copied[1].includes("(off)"), copied);
  await go(p, "outrider-outpost", "settings");
  await p.locator(`${row("showMore")} .oop-toggle`).click();
  await p.locator("[data-action=save]").click();
  await p.waitForFunction(() => !document.querySelector(".oop-nav").innerText.includes("Not installed"));
  check("the list of others can be hidden", !(await txt(p, ".oop-nav")).includes("For other game systems"));
  const more = p.locator(".oop-more");
  check("the menu button offers them back, with a count", /Show not installed \(\d+\)/.test(await more.innerText()), await more.innerText());
  await shot(p, "real-menu-short");
  await more.click();
  await p.waitForFunction(() => /Not installed[^]*For other game systems/.test(document.querySelector(".oop-nav").innerText));
  check("the menu button stores at once, the open Settings page follows, focus stays", await p.evaluate(() => game.settings.get("outrider-outpost", "showMore") === true && document.querySelector("[data-row=showMore] [data-input]").checked && document.activeElement.matches(".oop-more")));
  await p.locator(`${row("showMore")} .oop-toggle`).click();
  await more.click();
  check("an unsaved edit of the same setting settles", (await p.evaluate(() => game.settings.get("outrider-outpost", "showMore"))) === false && (await p.locator("[data-action=save]").isDisabled()));
  await go(p, "outrider-web-tools");
  check("an open module stays in the short menu", (await p.locator('.oop-mod[data-mod="outrider-web-tools"]').count()) === 1 && (await p.locator('.oop-mod[data-mod="outrider-cantrips"]').count()) === 0);
  await go(p, "outrider-outpost", "home");
  await shot(p, "real-home-short");
  await more.click();
  await p.waitForFunction(() => document.querySelector(".oop-nav").innerText.includes("Not installed"));
  await shot(p, "real-menu-full");
  check("a long menu scrolls, the button stays in view", await p.evaluate(() => {
    const panel = document.querySelector(".oop-panel"), list = document.querySelector(".oop-list"), was = panel.style.height;
    panel.style.height = "360px";
    const foot = document.querySelector(".oop-foot").getBoundingClientRect(), b = document.querySelector(".oop-more").getBoundingClientRect();
    const ok = list.scrollHeight > list.clientHeight && b.height > 0 && b.bottom <= foot.top + 1;
    panel.style.height = was;
    return ok;
  }));
  check("no page errors", !p.errors.length, p.errors);
}

async function offline() {
  const p = await open("", { site: "down" });
  await go(p, "outrider-web-tools");
  await p.waitForSelector(".oop-state", { timeout: 8000 });
  check("short page when the site is down", (await txt(p, ".oop-page")).includes("short version"));
  check("no page errors", !p.errors.length, p.errors);
}

async function onlineList() {
  const list = JSON.parse(readFileSync(join(root, "data/catalog.json"), "utf8"));
  list.collabs = [{ title: "Only online", by: "someone", text: "x", url: "https://github.com/a/b" }];
  const p = await open("", { list });
  await go(p);
  await p.waitForSelector(".oop-update");
  await go(p, "outrider-outpost", "about");
  check("the site's list replaces the shipped one", (await txt(p, ".oop-page")).includes("Only online") && !(await txt(p, ".oop-page")).includes("Combater"));
  check("no Foundry button without a Foundry page", (await p.locator(".oop-iconlink").count()) === 1);
  check("no page errors", !p.errors.length, p.errors);
}

async function player() {
  const p = await open("role=player&theme=light");
  await p.evaluate(() => { game.user.isGM = true; return game.settings.set("dicey", "policies", { holidayDice: { mode: "forced", value: false }, pick: { mode: "default", value: "featured" } }).then(() => { game.user.isGM = false; }); });
  await go(p, "dicey");
  const nav = (await txt(p, ".oop-nav")).replace(/\s+/g, " ");
  check("players see only what is theirs", !/Turned off|Not installed|Hero Points|Damage|Settings/.test(nav) && nav.includes("Armed"), nav);
  check("forced and default values", (await p.locator(`${row("holidayDice")} [data-input]`).isDisabled()) && !(await p.locator(`${row("holidayDice")} [data-input]`).isChecked()) && (await p.locator(`${row("pick")} [data-input]`).inputValue()) === "featured" && (await p.locator("[data-policy]").count()) === 0);
  await shot(p, "real-player-light");
  await p.locator(`${row("pick")} [data-input]`).selectOption("random");
  await p.locator("[data-action=save]").click();
  await p.waitForFunction(() => game.settings.get("dicey", "ownKeys").includes("pick"));
  check("own choice beats the GM's default", (await p.locator(`${row("pick")} [data-input]`).inputValue()) === "random");
  check("a player's reset names the GM's default", (await p.locator(`${row("pick")} .oop-reset`).getAttribute("aria-label")).includes("Featured set"));
  await p.locator(`${row("pick")} .oop-reset`).click();
  check("and leads to it", (await p.locator(`${row("pick")} [data-input]`).inputValue()) === "featured");
  await p.locator("[data-action=save]").click();
  await p.waitForFunction(() => !game.settings.get("dicey", "ownKeys").includes("pick"));
  const fresh = await open("role=player");
  await go(fresh, "dicey");
  await fresh.evaluate(() => game.settings.set("dicey", "policies", { holidayDice: { mode: "forced", value: false } }, { byOther: true }));
  check("a GM's first lock reaches an open panel", await fresh.locator(`${row("holidayDice")} [data-input]`).isDisabled());
  await go(p, "newcomer");
  check("world settings are left out", (await p.locator(row("worldly")).count()) === 0 && (await p.locator(row("matrix")).count()) === 1);
  await go(p, "outrider-web-tools");
  check("players get no button for the list of others", (await p.locator(".oop-more").count()) === 0);
  check("a player cannot open a module that is not here", (await txt(p, ".oop-page h2")) === "Your modules");
  check("no online requests for players", !(await p.evaluate(() => log.writes.some(([k]) => k.endsWith(".cache")))));
  check("no page errors", !p.errors.length, p.errors);
}

async function narrow() {
  const p = await open("width=600");
  await go(p, "dicey");
  check("narrow: menu is folded", !(await p.locator(".oop-nav").isVisible()));
  await p.locator(".oop-menubtn").click();
  await p.locator('.oop-kids [data-section="effects"]').click();
  check("narrow: picking a page folds it again", !(await p.locator(".oop-nav").isVisible()) && (await txt(p, ".oop-page h2")) === "Effects");
  await shot(p, "real-narrow");
  check("no page errors", !p.errors.length, p.errors);
}

async function bridge() {
  const p = await open("bridge=missing");
  await p.waitForTimeout(700);
  const d = await p.evaluate(() => log.dialogs.map((x) => [x.content, x.buttons.map((b) => b.action).join()]));
  check("without Outpost: one popup for both modules, two buttons", d.length === 1 && d[0][0].includes("Dicey") && d[0][0].includes("Newcomer") && d[0][1] === "page,copy", d);
  const keys = await p.evaluate(async () => { const m = game.settings.menus; await new (m.get("dicey.outpostManifest").type)().render(); return [[...m.keys()].filter((k) => k.startsWith("dicey.")).join(), log.copied[0]]; });
  check("two buttons in Game Settings", keys[0] === "dicey.oldWindow,dicey.outpostManifest" && keys[1].endsWith("/outpost/releases/latest/download/module.json"), keys);
  const quiet = await open("bridged=1");
  check("a module can stay out, and hide its button from players", await quiet.evaluate(() => game.settings.menus.get("newcomer.oldWindow").restricted === true && game.settings.menus.get("dicey.oldWindow").restricted === false));
  const both = await open("bridged=1&both=1");
  await both.evaluate(() => openers.dicey());
  check("release and dev build both on: still opens", (await both.locator(".oop-panel").count()) === 1);
  const held = await open("bridge=missing&hold=1");
  await held.waitForTimeout(700);
  await held.evaluate(() => { openers.dicey(); openers.newcomer(); });
  check("one popup at a time", (await held.evaluate(() => log.dialogs.length)) === 1);
  await held.evaluate(async () => { release(); await hold; await new Promise((r) => setTimeout(r)); openers.dicey(); });
  check("and it can open again", (await held.evaluate(() => log.dialogs.length)) === 2);
  const off = await open("bridge=off");
  await off.waitForTimeout(700);
  check("turned off: the popup offers Manage Modules", (await off.evaluate(() => log.dialogs[0].buttons.map((b) => b.action).join())) === "page,copy,on");
  await p.evaluate(() => { openers.dicey(); });
  const again = await p.evaluate(() => [log.dialogs.length, log.dialogs[1]?.content]);
  check("macro without Outpost: the popup, for this module", again[0] === 2 && again[1].includes("Dicey") && !again[1].includes("Newcomer"), again);
  await p.evaluate(() => new (game.settings.menus.get("dicey.oldWindow").type)().render());
  check("an old macro copy without Outpost: the popup too", (await p.evaluate(() => log.dialogs.length)) === 3);
  const player = await open("bridge=missing&role=player");
  await player.waitForTimeout(700);
  await player.evaluate(() => { openers.dicey(); openers.newcomer(); });
  const told = await player.evaluate(() => log.notes.map((x) => x[1]));
  check("macro for players: told why, no popup", told.length === 2 && told[0].includes("Ask your GM") && told[1].startsWith("Only a GM"), told);
  check("no popup for players", (await player.evaluate(() => log.dialogs.length)) === 0);
  const on = await open("bridged=1");
  await on.evaluate(() => new (game.settings.menus.get("dicey.oldWindow").type)().render());
  check("with Outpost: the button opens the module's page", (await on.locator(".oop-mod.is-open").getAttribute("data-mod")) === "dicey" && (await on.evaluate(() => log.dialogs.length)) === 0);
  await on.evaluate(() => { api.open("outrider-outpost"); openers.dicey("main"); });
  check("macro with Outpost: opens the module's page", (await on.locator(".oop-mod.is-open").getAttribute("data-mod")) === "dicey");
}

/** A module registers again without a page, with that page open. */
async function pages() {
  const p = await open("role=player");
  const give = (...ids) => p.evaluate((ids) => api.register({ schema: 1, id: "dicey", title: "Things Got Dicey", sections: [["a", "sound"], ["b", "m1"], ["c", "m2"]].filter(([id]) => ids.includes(id)).map(([id, key]) => ({ id, label: `Page ${id}`, icon: "fa-solid fa-star", fields: [{ key, type: "switch", label: key }] })) }), ids);
  const saveText = () => txt(p, "[data-action=save]");
  await give("a", "b", "c");
  await go(p, "dicey", "b");
  await p.locator(`${row("m1")} .oop-toggle`).click();
  await go(p, "dicey", "c");
  await p.locator(`${row("m2")} .oop-toggle`).click();
  await p.evaluate(() => { document.querySelector(".oop-page [data-row]").marked = true; });
  await give("a", "b", "c");
  check("registered again, same pages: the open page is left alone", (await p.evaluate(() => document.querySelector(".oop-page [data-row]").marked)) === true && (await saveText()).includes("2 changes"));
  await give("a", "b");
  check("the open page is taken away: another one shows", (await txt(p, ".oop-page h2")) === "Page a" && (await p.locator(row("m2")).count()) === 0 && (await p.locator('.oop-kids [aria-current="page"]').getAttribute("data-section")) === "a");
  check("its edit is dropped, the other stays", (await saveText()).includes("1 change") && (await p.locator('.oop-kids [data-section="b"] .oop-dot').count()) === 1, await saveText());
  await p.locator("[data-action=save]").click();
  await p.waitForFunction(() => game.settings.get("dicey", "m1") === false);
  check("Save does not store the dropped one", await p.evaluate(() => game.settings.get("dicey", "m2") === true && !log.writes.some(([k]) => k === "dicey.m2")));
  await give("a", "b", "c");
  check("the page is back in the menu", (await p.locator('.oop-kids [data-section="c"]').count()) === 1);
  await go(p, "dicey", "c");
  await p.locator(`${row("m2")} .oop-toggle`).click();
  await go(p, "dicey", "a");
  await give("a", "b");
  check("an edit on a page taken away elsewhere is dropped too", await p.locator("[data-action=save]").isDisabled());
  await give("a", "b", "c");
  await p.fill(".oop-search", "page");
  await give("a", "b");
  check("search results follow, and the search stays", (await p.locator(row("m2")).count()) === 0 && (await p.locator(row("m1")).count()) === 1 && (await p.inputValue(".oop-search")) === "page");
  const note = p.locator(".oop-top p");
  await go(p, "dicey");
  check("the header line shows on a page with settings", await note.isVisible());
  await p.evaluate(() => api.register({ schema: 1, id: "newcomer", title: "Newcomer", sections: [{ id: "tools", label: "Tools", icon: "fa-solid fa-star", fields: [{ key: "go", type: "button", label: "Tool", buttonLabel: "Open" }] }] }));
  await go(p, "newcomer");
  check("a module with only buttons: no Reset, Save or header line", (await p.locator("[data-action=save], [data-action=resetModule]").count()) === 0 && !(await note.isVisible()));
  await go(p, "dicey");
  await p.locator(`${row("sound")} .oop-toggle`).click();
  await go(p, "newcomer");
  await p.evaluate(() => api.register({ schema: 1, id: "newcomer", title: "Newcomer", sections: [] }));
  check("a module's last page is taken away: Home shows", (await txt(p, ".oop-page h2")) === "Your modules");
  await p.evaluate(() => api.register({ schema: 1, id: "newcomer", title: "Newcomer", sections: [{ id: "tools", label: "Tools", icon: "fa-solid fa-star", fields: [{ key: "go", type: "button", label: "Tool", buttonLabel: "Open" }] }] }));
  await go(p, "newcomer");
  check("unless something else is unsaved", (await p.locator("[data-action=save]").isEnabled()) && (await note.isVisible()));
  check("no page errors", !p.errors.length, p.errors);
}

async function macro() {
  const p = await open("world=1");
  const look = () => p.evaluate(async () => { await syncContent(); return [...game.macros].map((m) => [m.name, m.folder?.name ?? null, m.ownership?.default]); });
  const first = await look();
  check("the macro lands in the base folder, visible to players", JSON.stringify(first) === '[["Outpost Panel","Outrider\'s Mods",2]]', first);
  check("so does the pack", (await p.evaluate(() => game.packs[0].folder?.id)) === "outridersModsCmp");
  await p.evaluate(() => { log.calls.length = 0; });
  check("a second load changes nothing", (await look()).length === 1 && (await p.evaluate(() => log.calls.length)) === 0);
  await p.evaluate(async () => { const m = [...game.macros][0]; await Folder.implementation.create({ _id: "own", name: "Mine" }); await m.update({ folder: "own" }); await game.settings.set("outrider-outpost", "syncedVersion", "old"); });
  check("one the GM moved stays there, also on an update", (await look())[0][1] === "Mine");
  await p.evaluate(() => game.macros.clear());
  check("a deleted one comes back", (await look())[0]?.[1] === "Outrider's Mods");
  await p.evaluate(() => new Function([...game.macros][0].command)());
  await p.waitForSelector(".oop-panel");
  check("the macro opens the panel", (await txt(p, ".oop-page h2")) === "Your modules");
  await p.evaluate(() => { game.modules.get("outrider-outpost").active = false; new Function([...game.macros][0].command)(); });
  check("and says why when Outpost is off", (await p.evaluate(() => log.notes.at(-1)[1])).includes("not active"));
  const dev = await open("world=dev");
  check("a world that had the dev build keeps one macro", JSON.stringify(await dev.evaluate(async () => { await syncContent(); return [...game.macros].map((m) => [m.folder?.name, m.img]); })) === '[["Outrider\'s Mods","modules/outrider-outpost/assets/outpost-128.webp"]]');
  const player = await open("world=1&role=player");
  check("players write nothing", (await player.evaluate(async () => { await syncContent(); return game.macros.size + game.folders.size; })) === 0);
  check("no page errors", !p.errors.length && !dev.errors.length, [p.errors, dev.errors]);
}

const results = await Promise.allSettled([gm(), states(), offline(), onlineList(), player(), narrow(), bridge(), pages(), macro()]);
for (const r of results) if (r.status === "rejected") { bad++; console.log("FAIL", r.reason.message.split("\n").slice(0, 6).join(" | ")); }
await browser.close();
server.close();
console.log(bad ? `${bad} failed` : "all passed");
process.exit(bad ? 1 : 0);

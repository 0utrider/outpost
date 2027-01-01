# Outrider's Outpost

[![Site](https://img.shields.io/badge/site-0utrider.github.io%2Foutpost-7000d6)](https://0utrider.github.io/outpost/)
[![Release](https://img.shields.io/github/v/release/0utrider/outpost?color=7000d6)](https://github.com/0utrider/outpost/releases/latest)
![Foundry VTT 14](https://img.shields.io/badge/Foundry%20VTT-14-7000d6)

The home of Outrider's Foundry VTT modules: one settings panel for all of them, and a site that lists them.

Site: https://0utrider.github.io/outpost/

## The Outpost Panel

<img src="docs/panel-home.webp" width="780" alt="The Outpost Panel: every Outrider module in the menu, with its version and any update on the Home page">

A module for Foundry VTT 14. It puts the settings of every Outrider module in one window:

- Each module in the menu with its own pages, one search, one Save. Every setting and every module has a reset.
- Which modules have an update, which are turned off in this world, and which you do not have yet.
- Players see only the settings that are theirs. A GM can set a default for everyone or lock a value, where the module allows it.

Modules move into the panel one by one, with their next update, starting with Hero Points 1.6.0. Until then the panel links to the window they have.
It works in any game system.

It reads the module list from this site and version numbers from GitHub, at most once a day and only for a GM. It sends nothing about your world, and
one switch turns it off.

### Install

In Foundry's setup screen, choose Add-on Modules, Install Module, and paste this manifest URL:

```
https://github.com/0utrider/outpost/releases/latest/download/module.json
```

Then turn on "Outrider's Outpost" in your world. Open it from Configure Settings, or with the "Outpost Panel"
macro in the "Outrider's Mods" folder of the Macros sidebar.

## The modules

- [Armed & Dangerous](https://github.com/0utrider/outrider-armed): Token icons that show at a glance whether a creature is armed, what is in its hands, and whether it has natural attacks.
- [Cantrips](https://github.com/0utrider/outrider-cantrips): Quality of life for cantrips and cantrip-like abilities that follows the rules as written, plus optional house rules.
- [Hero Points](https://github.com/0utrider/outrider-hero-points): A bonus die on Hero Point rerolls with a polished-metal look, reroll rules, a shared log and Pass the Torch.
- [RNG](https://github.com/0utrider/outrider-rng): Replaces Foundry's random numbers with cryptographically secure ones, and keeps a roll history for the table.
- [Stellar Attunement](https://github.com/0utrider/outrider-stellar-attunement): A Solarian helper that cycles Stellar Attunement and swaps token art to match.
- [Things Got Dicey](https://github.com/0utrider/dicey): Holiday, dragon and damage type dice sets for Dice So Nice, with screen effects and sounds. Even better with Dicer.
- [Web Tools](https://github.com/0utrider/outrider-web-tools): Opens the Pathfinder and Starfinder Tools in popup windows from inside Foundry.

## Browser tools

Browser tools for PF2e and SF2e (Ledge Line of Sight, Challenge Point and Downtime calculators) live at
https://0utrider.github.io/pathfinder/.

## Collaborations

Modules by other authors that I have contributed to: [Necromancer Thrall Helper](https://github.com/kerplunk177/necromancer-thrall-helper),
[Animater](https://github.com/roileaf/animater), [Dicer](https://github.com/roileaf/dicer),
[PF2e Combater](https://github.com/roileaf/combater) and [PF2E Visioner](https://github.com/roileaf/pf2e-visioner). Things Got Dicey is an unofficial theme pack for Dicer.

## Layout

- `site/`: the GitHub Pages site, deployed by `.github/workflows/pages.yml`, which adds `data/catalog.json` for the panel to read.
- `module.json`, `scripts/`, `styles/`, `lang/`, `data/`, `assets/`, `packs/`: the Foundry VTT module `outrider-outpost`.
- `src/packs/`: the source of the macro pack, built with `tools/build-packs.mjs`.
- `docs/`: how a module adds its pages to the panel.
- `tools/`: development scripts, the browser test and the release zip.

## Credits

The settings panel layout is inspired by [Animater](https://github.com/roi007leaf/animater) by roi007leaf and
contributors (GPL-3.0). The code is our own.

Link icons: Foundry VTT from [Simple Icons](https://simpleicons.org) (CC0 1.0), GitHub from
[Material Design Icons](https://pictogrammers.com/library/mdi/) by Pictogrammers (Apache 2.0, see
`assets/icons/LICENSE-Apache-2.0.txt`). Both names and logos belong to their owners.

## License

GPL-3.0-or-later. See `LICENSE`.

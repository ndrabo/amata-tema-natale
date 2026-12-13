# Amata Tema Natale: source code

Source of the calculators on amatagioviale.it (birth chart, ascendant, couple compatibility), version 0.8.9.
They compute positions in the visitor's browser with the Swiss Ephemeris. Licensed **AGPL-3.0-or-later**
(see `LICENSE` and `NOTICE.md`).

## Layout

- `frontend/` TypeScript and CSS of the calculators and the PDF
- `plugin/` the WordPress / Elementor plugin (PHP), the asteroid ephemeris files and the PDF fonts
- `tools/` scripts that made the PDF fonts and the QR code

## Build

    cd frontend
    npm ci
    npx vite build
    npx vite build --config vite.compat.config.ts

The first command writes `plugin/assets/dist/` and copies the engine into `plugin/assets/wasm/`. The second
writes `frontend/.compat-out/`; copy its `compat.js` and `compat.css` into `plugin/assets/dist/`.

## Not included

The site owner's content is not part of the program and is not licensed here: interpretation texts and scoring
rules (`plugin/assets/compat/`), the article link table (`plugin/includes/data/`), illustrations and share
pictures, brand assets. Supply your own to run the plugin.

## Engine

- [swisseph-wasm 0.0.5](https://github.com/prolaxu/swisseph-wasm), GPL-3.0-or-later (installed by `npm ci`)
- [Swiss Ephemeris](https://github.com/aloistr/swisseph) by Astrodienst AG, used here under its AGPL option

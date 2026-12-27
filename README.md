# Starfall

A restrained, atmospheric space-survival arcade game. Drag to pilot, hold to fire, survive incoming asteroid waves, and choose upgrades as your energy meter fills.

## Play
Open the GitHub Pages site after Pages is configured to use **GitHub Actions**.

## Controls
- Touch: drag anywhere in the playfield to steer; keep holding to fire.
- Mouse: click and drag to steer and fire.
- The ship fires only while the pointer is held down.

## Development
`npm install` then `npx playwright install --with-deps chromium` then `npm test`.

The game itself is a single self-contained `index.html` with no runtime dependencies. High score is saved locally in the browser.

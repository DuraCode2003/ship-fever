# Ship Fever

A 3D harbour puzzle. Ships are packed into an anchorage and point in fixed directions. Send them to the port, where passengers circle a loop and board ships in their own colour. Fill every ship to clear the harbour. If every berth is taken and nobody waiting matches, the harbour jams.

```bash
npm install
npm run dev
```

`npm test` checks the rules and proves the first 60 harbours can be won without tools or extra berths. `npm run build` writes a static site to `dist/`.

| File | Purpose |
| --- | --- |
| `src/layout.js` | World geometry, ship colours, sailing paths |
| `src/level.js` | Level generator and difficulty settings |
| `src/themes.js` | Locations: colours and light, one per ten harbours |
| `src/fleet.js` | Which ship is drawn for each hull length (cosmetic) |
| `src/sim.js` | Rules, with no rendering |
| `src/models.js` | Ships, port and passengers, built in code |
| `src/traffic.js` | How ships move and wait so they never cross each other |
| `src/view.js` | Scene, camera, animation |
| `src/main.js` | Input, HUD, dialogs, saving |
| `docs/bus-fever-mechanics.md` | What was learned from Bus Fever Party |

All code, levels, models and sounds are original. Nothing is copied from Bus Fever Party.

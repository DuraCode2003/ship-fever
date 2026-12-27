# Ship Fever design

**Concept:** a painted wooden toy harbour, labelled with enamel port signage.
**Qualities:** sunny, chunky, legible at a glance. **Not:** glassy, neon, casino.

## Colour
| Role | Value |
| --- | --- |
| plate (panels, HUD) | `#12324a` |
| plate-edge | `#0b2233` |
| ink-on-plate | `#fdf8ec` |
| signal (primary action, coins) | `#ffc928` |
| signal-edge | `#c78f00` |
| ink-on-signal | `#12324a` |
| danger | `#e23b3b` |
| water | `#49b3c4` |

Ship colours live in `src/layout.js` (`COLORS`). None may sit near the water hue.
Colour is never the only cue: "Colour symbols" marks ships and passengers with shapes.

## Type
Barlow Condensed 600 and 800, from road and port signage. Sizes: 16, 20, 28, 44 px.

## Shape and space
Spacing 4, 8, 12, 16, 24. Radius 10 (controls), 18 (dialogs). Touch targets at least 48 px.
Plates have a 4 px solid lower edge, no blur and no glow.

## Motion
Heavy things ease; nothing springs except controls. Press 80 ms, release 180 ms, dialogs 220 ms.
Signature: ships heel into turns. Reduced motion stops water, bobbing and heel.

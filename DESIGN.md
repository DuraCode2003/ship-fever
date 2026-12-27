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

## Locations
Values live in `src/themes.js`; scenery in `DECOR` in `src/models.js`. HUD plates never change.
Scenery must not cover the queues, loop, berths or channel, and small bright details stay white
or coral so they never read as passengers.

## Ships
Hull length is the only capacity cue: 2 cells seat 4, 3 seat 6, 4 seat 10. A ship type belongs to one length.
Hull, deck and sail take the ship's colour. Nothing may cross the arrow at the game camera's angle.
The "?" and the colour symbols are painted on the deck, upright, beside the arrow. Only the seat count floats.
Moving ships wait for clear water and never pass through each other.
Arriving ships stay on screen: they draw in only as much as the turn needs and dock at full size.
In a queue, only the first of each colour group carries the symbol.

## Framing
The board is scaled to the ships, not the grid. The terminal roof may slip under the header; queues may not.
Wide screens (5:4 and up) put the HUD at the sides. Zoom: button, pinch or wheel, up to 2.4x; drag to pan.

## Type
Barlow Condensed 600 and 800, from road and port signage. Sizes: 16, 20, 28, 44 px.

## Shape and space
Spacing 4, 8, 12, 16, 24. Radius 10 (controls), 18 (dialogs). Touch targets at least 48 px.
Plates have a 4 px solid lower edge, no blur and no glow.

## Motion
Heavy things ease; nothing springs except controls. Press 80 ms, release 180 ms, dialogs 220 ms.
Signature: ships heel into turns. Reduced motion stops water, bobbing and heel.

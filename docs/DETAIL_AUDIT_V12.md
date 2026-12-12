# Fast Drive V1.2 — Detail Audit (found + fixed)

Method: visually inspected every screen in `docs/after-v12/` (menu, menu 844×300,
settings, garage, garage 844×300, modes, lobby, cockpit, chase, top, crash,
results, all six environments), fixed, re-captured, and re-inspected.
Garage/cockpit went through 4 screenshot passes.

## Garage
- Hero car washed-out/pale, half-hidden behind panel, turntable floating in a
  peach void → fog disabled in garage, dark studio drum backdrop with emissive
  light strips, warm key spotlight + cool rim light + fill, radial pool of
  light, glossy dark turntable with yellow ring, car larger (1.14×) and framed
  fully left of a narrower panel, slow 3/4-angle oscillation instead of a full
  spin (never rear-on/hidden).
- Paint read pastel under the key light → premium paint saturation/lightness
  corrected, key intensity trimmed, exposure/environment balanced.
- Spotlight cone rendered as a visible vertical seam/wall edge → cone hidden.
- Colour swatches wrapped 6+2, then clipped at the panel edge → 8-column grid,
  all 8 visible on one row.
- "Street Hatch" model button wrapped to two lines → nowrap, fluid font size.
- At 844×300 the swatch row clipped below the panel → compact short-height
  panel spacing.

## Cockpit
- Dashboard was a flat black slab; centre screen/vents/ambient strip were on
  the wrong face or hidden → sculpted extruded dash with curved top rolling
  into the fascia, carbon inlay band, visible cyan ambient strip (turns red
  when a car is close ahead), four slatted vents with chrome, hazard + start
  buttons, stitching, glovebox shut line, grab handle.
- No instrument binnacle → hooded cowl over twin canvas-textured dials
  (km/h + rpm, red zones, numerals), chrome rings, live needles (previously
  merged static — now live), gear readout.
- Centre screen invisible → stalk-mounted, angled to driver, live-looking UI
  (route line, "FAST DRIVE", "12 racers"), clear of the touch buttons.
- Steering wheel small/plain → larger flat-bottom wheel, carbon spokes, yellow
  centre stripe/badge, buttons, paddle shifters, hands/sleeves aligned.
- A-pillars were giant slabs, then floating sticks → slim pillars that meet
  the dash ends and frame the view.
- Hood was a blocky stripe → glossy hood with power bulge, fender humps,
  creases and DRL-like lights, visible over the dash.
- Dash/cowl occluded dials and wheel → dash moved forward/down, cowl lowered,
  camera raised with a slight downward pitch; road ahead stays clear.
- Rear-view mirror sky clipped black → mirror camera far plane now covers the
  sky dome.

## World / race
- **Scenery double-transform bug (biggest find):** `mergeStatic()` bakes
  world matrices, but props were positioned before merging, so every prop was
  offset twice and then rotated around the wrong origin — sparse roadsides,
  and props (green mountain skirt, black dome silhouettes) could land on the
  road. Merge now happens before positioning; roadsides are dense and correct
  in every environment.
- Desert far mountains had a green forest skirt and could reach the road →
  sandy skirt colour, smaller scale, placed farther out; forest far mountains
  scaled down similarly.
- Road surface turned orange in cockpit view (shoulder z-fighting through
  asphalt at grazing angles) → road raised, shoulder/ground lowered, asphalt
  env reflection reduced, camera depth range tightened (near 0.3 / far 720).
- Black dome on the sunset horizon → sky dome radius (760) exceeded the new
  camera far plane and clipped to black; dome reduced to 600. Sun-glow sprite
  also switched to additive blending so its transparent rim can never darken
  the sky.
- Top camera was too high/far (road a thread) → lowered and brought closer.
- Rival car clipped through the camera/touch controls from behind → rivals
  behind the focus point are not rendered.
- Results screen kept HUD + camera/pause buttons visible over the card, and
  the seed line was wordy → HUD hidden on results, seed line shortened.
- Clouds too opaque/flat → opacity reduced day and night.

## Menus / UI
- Menu hero car washed invisible by the yellow shade → shade gradient eased
  in the centre; car, trees and mountains now read clearly. "DRIVE" outline
  no longer collides with the road-dash divider. Track/Bots labels gained
  contrast backing over scenery. Empty best-score chip no longer renders.
- Settings columns clipped at the bottom ("Default camera" cut) with no
  scroll affordance → compact short-height sizing (selects, toggles, gaps,
  headings) plus a visible thin scrollbar.
- Modes cards occupied only the top half, leaving a huge empty sheet →
  2×2 grid filling the sheet, content vertically centred, meta text contrast up.
- Lobby screenshot previously faked a "3/12" room with all slots OPEN →
  capture now shows the real lobby; empty-slot contrast raised, Join button
  aligned to the room-code field height.
- Capture script env switching raced module init (hills/forest/desert shots
  actually showed Night City/mountain) → capture waits for the game to boot
  before setting the track, clears storage per environment, and logs the
  applied environment. Fresh browser profile per capture run.

## Verified after fixes
- Re-captured all screens + environments at 844×390, menu/garage also at
  844×300; visually re-inspected each.
- `npm test`, `npm run lint`, `npm run build`, `npm run smoke` — see QA report.
- Zero console errors/warnings in capture and smoke.

## Known limits (unchanged, honest)
- Procedural low-poly realism ceiling: glossy and readable, not photoreal.
- Real-device 60 FPS, tilt/gamepad feel, and APK install remain unverified
  in this sandbox (no Android SDK / physical device).

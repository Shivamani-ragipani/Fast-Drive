# Fast Drive V1.2.0

- Renamed Quick Drive -> **Fast Drive** (config branding, menu, Capacitor
  appName `Fast Drive`, appId `com.kabir.fastdrive`, manifest, README).
  Folder/repo paths unchanged. No Toyota/BMW names, logos or copied geometry;
  garage models are generic: GT Coupe / Street Hatch / Apex Coupe.
- Cars rebuilt (`src/vehicles.js`): extruded side profiles with bevelled
  shoulders, clearcoat paint + RoomEnvironment reflections, tinted glasshouse,
  DRL headlights, full-width taillight bar, grille/intakes, mirrors, spoiler,
  exhausts, door lines/handles, plate, detailed wheels (tyre, split-5 spokes,
  brake disc/caliper, front steer angle), blob shadows. Traffic: sedan, hatch,
  SUV, bus, truck at the same material quality.
- Atmosphere (`src/world.js`): soft billboard clouds, sun glow, layered
  displaced mountain ridges with snow caps + forested skirts, varied pines/leaf
  trees, rocks, grass tufts, dunes/cacti/water towers, city towers with lit
  window textures + streetlight pools, procedural ground/asphalt/shoulder
  textures, per-environment fog/lighting/exposure.
- Dashboard: instrument cluster with live speedo/tach needles (start sweep),
  gear box, infotainment screen, vents, stitching, ambient strip that flashes
  red near traffic, wheel buttons, subtle dash shake, live mirror.
- UI declutter: wordy text removed across menu/modes/lobby/settings/results;
  short labels only. Motion: one ease token, transform/opacity transitions,
  count-in, results reveal, reduced-motion respected.
- Name tags: default **Minimal** — nearest 3 rivals, <115 m, small translucent
  pills offset above the car with leader line, fade/shrink with distance, never
  on the centre driving line beyond 42 m, hidden during countdown.
  Settings toggle Minimal/On/Off.
- Difficulty: Easy is actually easy (single-lane traffic rows, >30 m gaps,
  faster traffic = smaller closing speed, bot pace cap 56 m/s); Normal/Hard
  denser and faster. Traffic clean line is continuous (free lane moves at most
  one lane per row). Bots brake/steer earlier and survive far better.
- Sound: layered engine (saw+detuned+sub, gear-step RPM, load filter, exhaust
  rasp), wind + tyre roar, stereo near-miss whoosh, crash thud/crunch/glass,
  UI clicks, bass+arp music loop, master compressor (no clipping).
- Fullscreen/fit: ⛶ button + auto-fullscreen on race start (guarded),
  landscape orientation lock, PWA manifest fullscreen/landscape, 100dvh,
  compact layouts at <=430 px and <=340 px heights so nothing is cut off with
  browser chrome visible (verified 844x300).

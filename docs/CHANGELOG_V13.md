# Fast Drive V1.3.0

- 3 hero cars in garage: Lamborghini Essenza (huge wing, roof scoop/fin,
  Y-DRLs, centre exhausts), Koenigsegg (teardrop canopy, side intakes, top
  wing), Peugeot Vision (ultra-low, floating glass roof, claw lights, red
  grille slats, huge wheels). Original procedural geometry inspired by the
  Sketchfab picks — models there are not downloadable / non-commercial only,
  nothing ripped (see CREDITS.md). Rivals/traffic use variants too.
- Nearby-player ghosting: rival bots/online players within ~18 m smoothly
  fade to ~34% opacity with their name tags dimmed, so upcoming vehicles and
  the road stay readable. NPC traffic NEVER ghosts — obstacles stay opaque.
  Settings: "Ghost nearby players" (default On).
- Reel extras: elimination toast ("X is out") always shown; side leaderboard
  + big white speed readout under Extra HUD (default OFF, reel HUD stays);
  wider FOV at speed.
- Kenney Nature Kit CC0 trees/rocks/cacti/bushes roadside (140 KB, async
  load, procedural fallback).
- Smoothness: wheel geometry merging (draw calls 693 -> ~336-380 in capture),
  scenery culling, traffic mesh recycling, HUD DOM throttling (80 ms),
  allocation-free interpolation/sorting, speed-sensitive steering with
  downforce grip, mirror rate + auto-quality scaling.

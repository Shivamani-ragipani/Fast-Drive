# Credits & asset sources

**All assets in this build are original and procedural** (Three.js geometry +
WebAudio synthesis, generated in code). No assets were ripped, extracted or
copied from Quickdrive or any other game, so there are no third-party asset
licences to comply with in the shipped build.

User-supplied reference: Reddit r/gamedev "The ultimate free game dev asset
list (50 sites)" — https://www.reddit.com/r/gamedev/comments/1m76pm4/the_ultimate_free_game_dev_asset_list_50_sites/

Shortlist from that ecosystem for future upgrades (verify each licence per
asset before use — "free" ≠ no conditions; some require attribution):
- **Kenney** (kenney.nl) — CC0 low-poly cars/props, ideal style match.
- **Quaternius** (quaternius.com) — CC0 low-poly vehicle/environment packs.
- **Poly Haven** (polyhaven.com) — CC0 HDRIs/textures/models.
- **ambientCG** (ambientcg.com) — CC0 PBR textures (road, sand, snow).
- **FreePD / Pixabay Music** — royalty-free music (check per-track terms).
- **Freesound** (freesound.org) — engine/crash SFX (CC0/CC-BY per sound).
- **OpenGameArt** (opengameart.org) — mixed licences, check each item.

If any of these are added later, record asset name, author, source URL and
licence in this file and ship required attributions in-game.

## V1.3 hero cars (Sketchfab reference — NOT downloaded)
Kabir picked three cars from the Sketchfab OneSteven "Game-Ready Cars"
collection (Lamborghini Essenza, Koenigsegg, Peugeot Vision). Verified: the
collection is free for non-commercial use (commercial needs a licence) and
the models are not downloadable, so **nothing was ripped or extracted**. The
three garage cars are original procedural geometry inspired by those
silhouettes, with no badges/logos. If real models are ever substituted, a
commercial licence must be obtained first and recorded here.

## V1.3 environment assets (CC0, actually shipped)
- **Kenney Nature Kit 2.1** — trees, rocks, cacti, bushes, grass
  (`public/assets/kenney/*.glb`, 11 files, ~140 KB total).
  Source: https://kenney.nl/assets/nature-kit
  Archive: https://kenney.nl/media/pages/assets/nature-kit/37ac38a37b-1677698939/kenney_nature-kit.zip
  Licence: Creative Commons Zero (CC0) 1.0 — verified in the archive's
  `License.txt`: free for personal, educational and commercial projects;
  crediting Kenney appreciated, not mandatory.

## V1.4 fonts
Racing Sans One + Barlow Condensed, SIL OFL 1.1, woff2 in public/fonts with OFL license files, from Google Fonts github.
Vehicle-artist skill (MIT) principles applied; no Blender assets.

## V1.5 Blender cars
Original models built in Blender 4.0.2 (headless bpy script
tools/blender/build_cars.py, no MCP, no downloaded models, no brands/
logos). vehicle-artist skill (arjun988, MIT) used as design checklist.
Kenney Nature Kit CC0 surroundings (kenney.nl) retained from V1.3.
Fonts Racing Sans One + Barlow Condensed OFL (public/fonts licenses).

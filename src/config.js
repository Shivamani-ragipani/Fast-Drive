// ============================================================
// FAST DRIVE — single source of truth for ALL tuning/content.
// Add a track, car model, colour or mode here and it appears in
// the game (menus are built from these definitions where noted).
// ============================================================

export const CONFIG = {
  title: 'FAST DRIVE', version: '1.6.0',
  branding: { primary: '#ffd400', ink: '#0a0a0a', tagline: 'One crash. Out.' },

  race: {
    length: 3000,          // metres
    timeLimit: 150,        // seconds (vs Bots / Online / Time Trial)
    countdown: 3.6,        // seconds incl. GO!
    totalRacers: 12,       // field is always 12 cars (bots fill online slots)
    maxOnlinePlayers: 12,
  },

  road: { laneCount: 4, laneWidth: 3.6 },
  handling: { // V1.6 lane change ~0.35-0.5s at ANY speed; lateral m/s scales UP with speed
    smooth: { omega: 13, rampUp: 9, rampDown: 12, latBase: 9.8, latPerSpeed: 0.028, latMax: 12.0, curve: 1.15 },
    arcade: { omega: 18, rampUp: 12, rampDown: 16, latBase: 10.8, latPerSpeed: 0.036, latMax: 14.0, curve: 1.05 },
    sharp:  { omega: 22, rampUp: 14, rampDown: 18, latBase: 11.8, latPerSpeed: 0.042, latMax: 15.5, curve: 1.0 },
  },
  physics: { step: 1 / 60, maxFrame: 0.12 },
  scoring: { finish: 1000, timeBonusPerSec: 25, cleanOvertake: 10 },

  speeds: {               // m/s unless noted
    max: 112,             // 403 km/h ceiling — 400 only after sustained gas
    accel: 16.5,          // launch accel; curve gives 0–200 km/h in ~4 s
    accelCurveTop: 118,
    accelCurvePow: 1.6,
    brake: 34,            // + speed-proportional term; 200→100 km/h in ~0.8 s
    brakeSpeedTerm: 0.06,
    coast: 2.5,           // lift-off drag
    coastSpeedTerm: 0.045,
    shoulderDrag: 14,
  },

  traffic: {
    firstRowAt: 62,       // first row ~90–120 m out, visible right after GO
    gapBase: 54, gapDensityTerm: 26, gapRandom: 32, minGap: 30,
    density: { practice: 0.18, easy: 0.24, normal: 0.42, hard: 0.62, timetrial: 0.36 },
    speedMin: 16, speedRange: 12, // 47–90 km/h traffic
  },

  bots: {
    names: ['KAI', 'MIA', 'LEO', 'ZOE', 'MAX', 'AVA', 'SAM', 'IVY', 'REX', 'NINA', 'JOE'],
    skill: { easy: 0.52, normal: 0.86, hard: 0.97 },
    maxSpeedBase: 48, maxSpeedSkillTerm: 52, maxSpeedAggressionTerm: 6,
    accelBase: 9, accelSkillTerm: 6, brake: 46,
    startDist: 18, startRowGap: 19, // staggered ahead so rivals are visible early
  },

  modes: {
    bots:      { label: 'Race vs Bots', rivals: 11, timeLimit: 150 },
    timetrial: { label: 'Time Trial',   rivals: 0,  timeLimit: 150 },
    practice:  { label: 'Practice',     rivals: 0,  timeLimit: Infinity },
    online:    { label: 'Online',       rivals: 11, timeLimit: 150 }, // humans + bot fill = 12
  },

  carColors: [0xffffff, 0xff4fa3, 0xe53935, 0x4fc3f7, 0xffd400, 0x66bb6a, 0xab47bc, 0xff8a3d],

  // Garage models (data-driven; buildVehicle reads these)
  // Hero cars: ORIGINAL procedural geometry inspired by the silhouettes Kabir
  // picked (Sketchfab OneSteven collection models are not downloadable and are
  // free for non-commercial use only — nothing was ripped; see CREDITS.md).
  carModels: {
    essenza:    { label: 'Essenza GT', short: 'Essenza', stats: { speed: 97, handling: 90, braking: 92, grip: 95, presence: 99 } },
    koenigsegg: { label: 'Apex Hyper', short: 'Apex', stats: { speed: 99, handling: 88, braking: 90, grip: 92, presence: 96 } },
    peugeot:    { label: 'Vision GT', short: 'Vision', stats: { speed: 94, handling: 93, braking: 94, grip: 96, presence: 98 } },
    sports:     { label: 'Sports Coupe', short: 'Sports', stats: { speed: 86, handling: 88, braking: 84, grip: 86, presence: 80 } },
    sedan:      { label: 'Sedan', short: 'Sedan', stats: { speed: 76, handling: 78, braking: 80, grip: 80, presence: 70 } },
    hatch:      { label: 'Hatchback', short: 'Hatch', stats: { speed: 72, handling: 84, braking: 78, grip: 82, presence: 66 } },
    suv:        { label: 'SUV', short: 'SUV', stats: { speed: 78, handling: 70, braking: 82, grip: 84, presence: 84 } },
  },
  ghost: { fadeNear: 4, fadeFar: 14, lateral: 5.6, minOpacity: 0.35, veryNear: 6, veryNearOpacity: 0.25 }, // V1.6 near-car smooth fade rivals+traffic

  // 6 reel environments + snow as bonus 7th. prop = scenery generator kind.
  environments: {
    mountain: { label: 'Mountain Highway', skyTop:0x3d7fc4, skyBottom:0xcfe6f2, hemiSky:0xbfe0f5, hemiGround:0x3f5c33, sunPos:[-55,85,30], sunColor:0xfff1d6, sunI:2.25, fogNear:180, fogFar:700, fog:0x8fb8d8, ground:0x3d7034, shoulder:0x7d6c50, hemi:0.82, prop:'mountain', exposure:1.02 },
    city:     { label: 'Night City', skyTop:0x050a1e, skyBottom:0x1b2a52, hemiSky:0x5a6ea8, hemiGround:0x141a2c, sunPos:[40,80,-30], sunColor:0xbdd2ff, sunI:0.75, fogNear:90, fogFar:520, fog:0x0d1730, ground:0x232b3f, shoulder:0x2e3852, hemi:0.72, prop:'city', night:true, exposure:1.18 },
    hills:    { label: 'Green Hills', skyTop:0x4aa3dd, skyBottom:0xd9f0e2, hemiSky:0xc4e8ff, hemiGround:0x4a7a3a, sunPos:[50,90,25], sunColor:0xfff3d0, sunI:2.35, fogNear:190, fogFar:720, fog:0x9fd0c0, ground:0x44853a, shoulder:0x8a7a58, hemi:1.0, prop:'hills', exposure:1.12 },
    forest:   { label: 'Forest', skyTop:0x5d9ec9, skyBottom:0xcfe4d4, hemiSky:0xaed4e8, hemiGround:0x2c4f2e, sunPos:[-35,95,40], sunColor:0xfff0c8, sunI:2.4, fogNear:140, fogFar:620, fog:0x7fae8e, ground:0x2c5c30, shoulder:0x5f4f36, hemi:0.88, prop:'forest', exposure:1.08 },
    desert:   { label: 'Desert', skyTop:0x4fa8dd, skyBottom:0xf2e3ba, hemiSky:0xd6ecff, hemiGround:0xa87c44, sunPos:[60,95,20], sunColor:0xfff6da, sunI:2.9, fogNear:200, fogFar:740, fog:0xd9b978, ground:0xc79348, shoulder:0xc97c34, hemi:1.02, prop:'desert', exposure:1.14 },
    sunset:   { label: 'Desert Sunset', skyTop:0x5a4a8c, skyBottom:0xff9a52, hemiSky:0xffc49a, hemiGround:0x7a4a30, sunPos:[-20,26,-80], sunColor:0xffb066, sunI:2.5, fogNear:160, fogFar:680, fog:0xc97a4a, ground:0xa86a36, shoulder:0xa85a2c, hemi:0.82, prop:'desert', bigSun:true, exposure:1.16 },
    snow:     { label: 'Snow', skyTop:0x8fb8d8, skyBottom:0xe8f2f8, hemiSky:0xdceef8, hemiGround:0x9db4c4, sunPos:[45,80,30], sunColor:0xffffff, sunI:2.4, fogNear:150, fogFar:640, fog:0xb8d0e4, ground:0xeef4f9, shoulder:0xc9dcea, hemi:0.95, prop:'snow', snow:true, exposure:1.10 },
  },
};

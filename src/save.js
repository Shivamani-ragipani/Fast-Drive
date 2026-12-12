// Settings persistence (localStorage). HUD correction: extra HUD defaults OFF
// (reel HUD = distance + timer + name tags only).
export const DEFAULT_SETTINGS = {
  sound: true, music: true, hudExtra: false, sens: 1, invert: false,
  quality: 'auto', cam: 'cockpit', name: 'KABIR', env: 'mountain',
  diff: 'normal', color: '0xffd400', model: 'essenza', server: '', tilt: false,
  handling: 'arcade', touchSize: 1, touchPos: 'low', postfx: true, nameTags: 'minimal', ghostNearby: true, ghostStrength: 0.55, hideCockpit: false, seenTutorial: false, fpsCap: 120, fov: 78, wheelStyle: 'sport',
};

export function loadSettings() {
  try {
    const raw = JSON.parse(localStorage.getItem('fastdrive-settings') || localStorage.getItem('quickdrive-settings') || '{}');
    delete raw.hud; // legacy flag (was default-on); hudExtra replaces it, default off
    const out = Object.assign({ ...DEFAULT_SETTINGS }, raw);
    if (!['essenza','koenigsegg','peugeot','sports','sedan','hatch','suv'].includes(out.model)) out.model = 'essenza'; // V1.3 hero cars
    return out;
  } catch { return { ...DEFAULT_SETTINGS }; }
}
export function saveSettings(settings) {
  try { localStorage.setItem('fastdrive-settings', JSON.stringify(settings)); } catch { /* private mode */ }
}

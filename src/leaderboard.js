// Optional Supabase leaderboard. No keys => local leaderboard fallback. Game never requires keys.
const KEY = 'fastdrive-leaderboard';
export function localScores() { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } }
export function saveLocalScore(entry) {
  const rows = [...localScores(), { ...entry, at: new Date().toISOString() }]
    .sort((a, b) => b.score - a.score).slice(0, 20);
  try { localStorage.setItem(KEY, JSON.stringify(rows)); } catch { /* private mode */ }
  return rows;
}
export async function submitScore(entry) {
  const url = import.meta.env?.VITE_SUPABASE_URL;
  const anon = import.meta.env?.VITE_SUPABASE_ANON_KEY;
  saveLocalScore(entry);
  if (!url || !anon) return { ok: true, mode: 'local' };
  try {
    const res = await fetch(`${url}/rest/v1/leaderboard`, {
      method: 'POST',
      headers: { apikey: anon, Authorization: `Bearer ${anon}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify({ player_name: entry.name, score: entry.score, environment: entry.environment, finish_time: entry.finishTime ?? null }),
    });
    return { ok: res.ok, mode: 'supabase' };
  } catch { return { ok: false, mode: 'local-fallback' }; }
}

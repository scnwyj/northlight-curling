// Career progress, achievements and the daily challenge seed — persisted
// locally, no accounts. The career card on the title screen and the
// achievement toasts are fed from here; main.js reports match events in.

const CAREER_KEY = 'northlight-curling.career';
const ACH_KEY = 'northlight-curling.achievements';

export const ACHIEVEMENTS = [
  { id: 'first-win', name: 'First Light', desc: 'Win a match' },
  { id: 'cup-champion', name: 'Aurora Champion', desc: 'Win the Aurora Cup' },
  { id: 'steal-two', name: 'Thief in the Night', desc: 'Steal 2+ in one end' },
  { id: 'double-takeout', name: 'Double Trouble', desc: 'Remove two rival stones with one shot' },
  { id: 'surge-steal', name: 'Riding the Lights', desc: 'Score in an end where you surged' },
  { id: 'puzzle-ace', name: 'Hammer Hand', desc: 'Solve 6 hammer puzzles' },
  { id: 'puzzle-master', name: 'Puzzle Master', desc: 'Solve all 12 hammer puzzles' },
  { id: 'precision-300', name: 'Button Hunter', desc: 'Score 300+ in Precision Challenge' },
  { id: 'daily-done', name: 'Daily Regular', desc: 'Finish a daily challenge' },
];

function load(key, fallback) {
  try {
    const value = JSON.parse(window.localStorage.getItem(key) ?? 'null');
    return value && typeof value === 'object' ? value : fallback;
  } catch {
    return fallback;
  }
}
function save(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private mode: progress just will not persist.
  }
}

export function loadCareer() {
  return Object.assign(
    { matches: 0, wins: 0, cups: 0, bestEnd: 0, takeouts: 0, surges: 0, dailies: 0 },
    load(CAREER_KEY, {}),
  );
}
export function saveCareer(career) {
  save(CAREER_KEY, career);
}
export function loadAchievements() {
  const list = load(ACH_KEY, []);
  return Array.isArray(list) ? list.filter((id) => ACHIEVEMENTS.some((a) => a.id === id)) : [];
}

/** Unlock if new; returns the achievement or null. Caller shows the toast. */
export function unlock(unlocked, id) {
  if (unlocked.includes(id)) return null;
  const found = ACHIEVEMENTS.find((a) => a.id === id);
  if (!found) return null;
  unlocked.push(id);
  save(ACH_KEY, unlocked);
  return found;
}

/** Deterministic daily seed: same sheet for everyone, changes at midnight. */
export function dailySeed(date = new Date()) {
  const key = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
  let hash = 2166136261;
  for (const ch of key) {
    hash ^= ch.codePointAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return { key, seed: hash >>> 0, puzzleIndex: (hash >>> 0) % 12 };
}

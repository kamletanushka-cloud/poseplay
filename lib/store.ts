export type ScoreEntry = {
  id: string;
  name: string;
  score: number;
  level: number;
  caught: number;
  mode: string;
  at: string;
};

const KEY = "poseplay-scores-v1";

export function loadScores(): ScoreEntry[] {
  try {
    const raw = localStorage.getItem(KEY);
    const list = raw ? (JSON.parse(raw) as ScoreEntry[]) : [];
    return list.sort((a, b) => b.score - a.score);
  } catch {
    return [];
  }
}

export function saveScore(entry: ScoreEntry): ScoreEntry[] {
  const next = [entry, ...loadScores()].sort((a, b) => b.score - a.score).slice(0, 20);
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* ignore */ }
  return next;
}

export function clearScores() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}

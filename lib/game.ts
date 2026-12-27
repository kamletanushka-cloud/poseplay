export type ItemKind = "star" | "bomb" | "heart" | "clock";

export type FallingItem = {
  id: number;
  kind: ItemKind;
  x: number; // 0..1 across playfield
  y: number; // 0..1 down playfield
  speed: number; // fraction of height per second
  spin: number;
};

export type GameState = {
  score: number;
  lives: number;
  level: number;
  combo: number;
  caught: number;
  missed: number;
  timeLeft: number;
  over: boolean;
};

export const START_LIVES = 3;
export const MAX_LIVES = 5;
export const START_TIME = 60;
export const CATCH_RADIUS = 0.09;

export function initialState(): GameState {
  return { score: 0, lives: START_LIVES, level: 1, combo: 0, caught: 0, missed: 0, timeLeft: START_TIME, over: false };
}

/** Level rises every 10 caught stars, capped at 10. */
export function levelForCaught(caught: number): number {
  return Math.min(10, 1 + Math.floor(caught / 10));
}

/** Fall speed grows with level. */
export function fallSpeed(level: number, rand: number): number {
  return 0.16 + level * 0.035 + rand * 0.08;
}

/** Spawn interval shrinks with level (seconds between spawns). */
export function spawnInterval(level: number): number {
  return Math.max(0.45, 1.15 - level * 0.08);
}

/** Bomb probability grows with level. */
export function bombChance(level: number): number {
  return Math.min(0.38, 0.12 + level * 0.025);
}

export function pickKind(level: number, rand: number): ItemKind {
  if (rand < bombChance(level)) return "bomb";
  if (rand > 0.97) return "heart";
  if (rand > 0.93) return "clock";
  return "star";
}

export function spawnItem(id: number, level: number, randX: number, randKind: number, randSpeed: number): FallingItem {
  return {
    id,
    kind: pickKind(level, randKind),
    x: 0.06 + randX * 0.88,
    y: -0.05,
    speed: fallSpeed(level, randSpeed),
    spin: randX * 360,
  };
}

export function stepItem(item: FallingItem, dt: number): FallingItem {
  return { ...item, y: item.y + item.speed * dt, spin: item.spin + dt * 120 };
}

export function isCaught(item: FallingItem, handX: number, handY: number): boolean {
  const dx = item.x - handX;
  const dy = (item.y - handY) * 1.25; // playfield is taller than wide
  return Math.sqrt(dx * dx + dy * dy) < CATCH_RADIUS;
}

export function isMissed(item: FallingItem): boolean {
  return item.y > 1.05;
}

/** Points for a star, scaled by combo (every 5 combo = +1 bonus, max +5). */
export function starPoints(combo: number): number {
  return 10 + Math.min(5, Math.floor(combo / 5));
}

export function applyCatch(state: GameState, kind: ItemKind): GameState {
  if (state.over) return state;
  switch (kind) {
    case "star": {
      const caught = state.caught + 1;
      return {
        ...state,
        score: state.score + starPoints(state.combo),
        combo: state.combo + 1,
        caught,
        level: levelForCaught(caught),
      };
    }
    case "bomb": {
      const lives = state.lives - 1;
      return { ...state, lives, combo: 0, over: lives <= 0 };
    }
    case "heart":
      return { ...state, lives: Math.min(MAX_LIVES, state.lives + 1), score: state.score + 5 };
    case "clock":
      return { ...state, timeLeft: state.timeLeft + 5, score: state.score + 5 };
  }
}

export function applyMiss(state: GameState, kind: ItemKind): GameState {
  if (state.over || kind !== "star") return state;
  const lives = state.lives - 1;
  return { ...state, lives, combo: 0, missed: state.missed + 1, over: lives <= 0 };
}

export function tick(state: GameState, dt: number): GameState {
  if (state.over) return state;
  const timeLeft = Math.max(0, state.timeLeft - dt);
  return { ...state, timeLeft, over: timeLeft <= 0 };
}

/** Smooth hand movement so jitter does not teleport the catcher. */
export function smooth(prev: number, next: number, factor = 0.35): number {
  return prev + (next - prev) * factor;
}

export function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

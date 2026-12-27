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
  bestCombo: number;
  caught: number;
  missed: number;
  timeLeft: number;
  over: boolean;
};

export type Point = { x: number; y: number };

export const START_LIVES = 3;
export const MAX_LIVES = 5;
export const START_TIME = 60;
/** Generous catch zone — camera play must feel forgiving, not pixel-perfect. */
export const CATCH_RADIUS = 0.15;
/** Beneficial items inside this radius drift toward the catcher. */
export const MAGNET_RADIUS = 0.22;
/** Opening seconds: only slow stars, so players find their hand first. */
export const WARMUP_SECONDS = 5;
/** Palm landmarks: wrist + four knuckles. Averaging them is far steadier than a fingertip. */
export const PALM_LANDMARKS = [0, 5, 9, 13, 17];

export function initialState(): GameState {
  return {
    score: 0, lives: START_LIVES, level: 1, combo: 0, bestCombo: 0,
    caught: 0, missed: 0, timeLeft: START_TIME, over: false,
  };
}

/** Level rises every 10 caught stars, capped at 10. */
export function levelForCaught(caught: number): number {
  return Math.min(10, 1 + Math.floor(caught / 10));
}

/** Gentle start: level 1 falls at 0.11–0.16 of the arena per second. */
export function fallSpeed(level: number, rand: number): number {
  return 0.085 + level * 0.025 + rand * 0.05;
}

/** Spawn interval shrinks with level (seconds between spawns). Level 1 = 1.3s. */
export function spawnInterval(level: number): number {
  return Math.max(0.55, 1.42 - level * 0.12);
}

/** Bomb probability grows with level, capped lower than v1. */
export function bombChance(level: number): number {
  return Math.min(0.32, 0.06 + level * 0.022);
}

export function pickKind(level: number, rand: number): ItemKind {
  if (rand < bombChance(level)) return "bomb";
  if (rand > 0.97) return "heart";
  if (rand > 0.93) return "clock";
  return "star";
}

export function isWarmup(elapsedSeconds: number): boolean {
  return elapsedSeconds < WARMUP_SECONDS;
}

export function spawnItem(
  id: number, level: number, randX: number, randKind: number, randSpeed: number,
  elapsedSeconds = Number.POSITIVE_INFINITY,
): FallingItem {
  const warmup = isWarmup(elapsedSeconds);
  return {
    id,
    kind: warmup ? "star" : pickKind(level, randKind),
    x: 0.08 + randX * 0.84,
    y: -0.05,
    speed: fallSpeed(level, randSpeed) * (warmup ? 0.7 : 1),
    spin: randX * 360,
  };
}

export function stepItem(item: FallingItem, dt: number): FallingItem {
  return { ...item, y: item.y + item.speed * dt, spin: item.spin + dt * 90 };
}

/** Distance in playfield units; y is scaled because the arena is taller than wide. */
export function distanceTo(item: Point, hand: Point): number {
  const dx = item.x - hand.x;
  const dy = (item.y - hand.y) * 1.25;
  return Math.sqrt(dx * dx + dy * dy);
}

export function isCaught(item: FallingItem, handX: number, handY: number): boolean {
  return distanceTo(item, { x: handX, y: handY }) < CATCH_RADIUS;
}

/**
 * Swept catch: checks the whole segment the item travelled this frame, so a
 * fast item can never tunnel past the catcher between frames.
 */
export function isCaughtSwept(prev: Point, item: Point, hand: Point): boolean {
  const ax = prev.x, ay = prev.y * 1.25;
  const bx = item.x, by = item.y * 1.25;
  const px = hand.x, py = hand.y * 1.25;
  const dx = bx - ax, dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  const t = lenSq === 0 ? 0 : Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const cx = ax + t * dx, cy = ay + t * dy;
  return Math.hypot(px - cx, py - cy) < CATCH_RADIUS;
}

/**
 * Magnet: stars/hearts/clocks near the catcher drift toward it, stronger the
 * closer they are. Bombs are never attracted — that would be cruel.
 */
export function magnetPull(item: FallingItem, hand: Point, dt: number): FallingItem {
  if (item.kind === "bomb") return item;
  // Raw (unscaled) distance so the magnet radius feels the same in every direction
  const dist = Math.hypot(item.x - hand.x, item.y - hand.y);
  if (dist >= MAGNET_RADIUS || dist === 0) return item;
  const strength = (1 - dist / MAGNET_RADIUS) * 0.9; // up to 0.9 units/sec at centre
  const pull = Math.min(dist, strength * dt);
  return {
    ...item,
    x: item.x + ((hand.x - item.x) / dist) * pull,
    y: item.y + ((hand.y - item.y) / dist) * pull,
  };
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
      const combo = state.combo + 1;
      return {
        ...state,
        score: state.score + starPoints(state.combo),
        combo,
        bestCombo: Math.max(state.bestCombo, combo),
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

/**
 * Missing a star only resets the combo — no life loss. With camera tracking,
 * punishing misses made the game feel broken; bombs are the real danger.
 */
export function applyMiss(state: GameState, kind: ItemKind): GameState {
  if (state.over || kind !== "star") return state;
  return { ...state, combo: 0, missed: state.missed + 1 };
}

export function tick(state: GameState, dt: number): GameState {
  if (state.over) return state;
  const timeLeft = Math.max(0, state.timeLeft - dt);
  return { ...state, timeLeft, over: timeLeft <= 0 };
}

export function accuracy(state: GameState): number {
  const total = state.caught + state.missed;
  return total === 0 ? 1 : state.caught / total;
}

/** Fixed-factor smoothing (kept for pointer micro-moves / tests). */
export function smooth(prev: number, next: number, factor = 0.45): number {
  return prev + (next - prev) * factor;
}

/**
 * Adaptive smoothing: stable when the hand is nearly still (factor 0.45),
 * snappy when it moves far (factor up to 0.92) — kills the v1 lag without jitter.
 */
export function adaptiveFactor(distance: number): number {
  return Math.min(0.92, 0.45 + distance * 1.6);
}

export function smoothPoint(prev: Point, next: Point): Point {
  const factor = adaptiveFactor(Math.hypot(next.x - prev.x, next.y - prev.y));
  return { x: smooth(prev.x, next.x, factor), y: smooth(prev.y, next.y, factor) };
}

export function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

/**
 * Map a normalised camera point to the playfield: mirrored (moving right on
 * screen feels natural) and expanded past the edges, so the catcher can reach
 * the arena corners without the hand leaving the camera frame.
 */
export function mapHandPoint(x: number, y: number): Point {
  return {
    x: clamp01((1 - x - 0.08) / 0.84),
    y: clamp01((y - 0.04) / 0.92),
  };
}

/**
 * Palm centre from MediaPipe HandLandmarker landmarks, which are already
 * normalised to 0..1 of the video frame. Mapped to the playfield.
 */
export function palmCentre(
  landmarks: Array<{ x: number; y: number }> | null | undefined,
): Point | null {
  if (!landmarks) return null;
  const pts = PALM_LANDMARKS.map((i) => landmarks[i]).filter(
    (p) => p && Number.isFinite(p.x) && Number.isFinite(p.y),
  );
  if (pts.length < 3) return null;
  const avgX = pts.reduce((sum, p) => sum + p.x, 0) / pts.length;
  const avgY = pts.reduce((sum, p) => sum + p.y, 0) / pts.length;
  return mapHandPoint(avgX, avgY);
}

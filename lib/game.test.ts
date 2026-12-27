import { describe, expect, it } from "vitest";
import {
  accuracy, adaptiveFactor, applyCatch, applyMiss, bombChance, clamp01,
  CATCH_RADIUS, fallSpeed, initialState, isCaught, isCaughtSwept, isMissed,
  isWarmup, levelForCaught, MAGNET_RADIUS, magnetPull, mapHandPoint,
  palmCentre, pickKind, smooth, smoothPoint, spawnInterval, spawnItem,
  starPoints, stepItem, tick, type FallingItem,
} from "./game";

const item = (patch: Partial<FallingItem>): FallingItem => ({
  id: 1, kind: "star", x: 0.5, y: 0.8, speed: 0.2, spin: 0, ...patch,
});

describe("spawning", () => {
  it("spawns items inside the playfield", () => {
    const spawned = spawnItem(1, 1, 0, 0.5, 0);
    expect(spawned.x).toBeGreaterThanOrEqual(0.08);
    expect(spawned.x).toBeLessThanOrEqual(0.92);
    expect(spawned.y).toBeLessThan(0);
  });
  it("level 1 is gentle: slow fall, 1.3s spawns", () => {
    expect(fallSpeed(1, 0)).toBeCloseTo(0.11);
    expect(fallSpeed(1, 1)).toBeCloseTo(0.16);
    expect(spawnInterval(1)).toBeCloseTo(1.3);
  });
  it("falls faster and spawns quicker at higher levels, with floors", () => {
    expect(fallSpeed(8, 0)).toBeGreaterThan(fallSpeed(1, 0));
    expect(spawnInterval(8)).toBeLessThan(spawnInterval(1));
    expect(spawnInterval(10)).toBeGreaterThanOrEqual(0.55);
  });
  it("bomb chance grows with level but stays capped", () => {
    expect(bombChance(10)).toBeGreaterThan(bombChance(1));
    expect(bombChance(10)).toBeLessThanOrEqual(0.32);
    expect(pickKind(1, 0)).toBe("bomb");
    expect(pickKind(1, 0.5)).toBe("star");
    expect(pickKind(1, 0.99)).toBe("heart");
  });
  it("warm-up spawns only slow stars for the first 5 seconds", () => {
    expect(isWarmup(0)).toBe(true);
    expect(isWarmup(4.9)).toBe(true);
    expect(isWarmup(5)).toBe(false);
    // randKind 0 would normally be a bomb
    const warm = spawnItem(1, 5, 0.5, 0, 0.5, 2);
    expect(warm.kind).toBe("star");
    expect(warm.speed).toBeLessThan(fallSpeed(5, 0.5));
    expect(spawnItem(2, 5, 0.5, 0, 0.5, 30).kind).toBe("bomb");
  });
  it("stepItem moves items down", () => {
    const spawned = spawnItem(1, 1, 0.5, 0.5, 0);
    expect(stepItem(spawned, 1).y).toBeGreaterThan(spawned.y);
  });
});

describe("forgiving catch", () => {
  it("catch radius is generous", () => {
    expect(CATCH_RADIUS).toBeGreaterThanOrEqual(0.14);
    expect(isCaught(item({ x: 0.62, y: 0.8 }), 0.5, 0.8)).toBe(true);
    expect(isCaught(item({ x: 0.1, y: 0.8 }), 0.5, 0.8)).toBe(false);
  });
  it("swept catch stops fast items tunnelling past the catcher", () => {
    const hand = { x: 0.5, y: 0.8 };
    // Item jumps from above the catcher to below it in one frame
    expect(isCaughtSwept({ x: 0.5, y: 0.55 }, { x: 0.5, y: 1.05 }, hand)).toBe(true);
    expect(isCaught(item({ y: 1.05 }), hand.x, hand.y)).toBe(false);
    // A path far from the hand still misses
    expect(isCaughtSwept({ x: 0.1, y: 0.55 }, { x: 0.1, y: 1.05 }, hand)).toBe(false);
  });
  it("magnet pulls nearby stars toward the catcher", () => {
    const star = item({ x: 0.5, y: 0.62 });
    const pulled = magnetPull(star, { x: 0.5, y: 0.8 }, 0.1);
    expect(pulled.y).toBeGreaterThan(star.y);
    expect(Math.abs(pulled.y - 0.8)).toBeLessThan(Math.abs(star.y - 0.8));
  });
  it("magnet ignores bombs and far-away items", () => {
    const bomb = item({ kind: "bomb", x: 0.5, y: 0.7 });
    expect(magnetPull(bomb, { x: 0.5, y: 0.8 }, 0.1)).toEqual(bomb);
    const far = item({ x: 0.5, y: 0.8 - MAGNET_RADIUS - 0.1 });
    expect(magnetPull(far, { x: 0.5, y: 0.8 }, 0.1)).toEqual(far);
  });
  it("detects missed items below the field", () => {
    expect(isMissed(item({ y: 1.1 }))).toBe(true);
    expect(isMissed(item({ y: 0.9 }))).toBe(false);
  });
});

describe("scoring and lives", () => {
  it("stars add points, combo and best combo grow", () => {
    let s = applyCatch(initialState(), "star");
    expect(s.score).toBe(10);
    expect(s.combo).toBe(1);
    expect(s.bestCombo).toBe(1);
    s = applyCatch({ ...s, combo: 0 }, "star");
    expect(s.bestCombo).toBe(1);
    expect(starPoints(25)).toBe(15);
  });
  it("bombs cost a life and reset combo; three bombs end the game", () => {
    let s = { ...initialState(), combo: 9 };
    s = applyCatch(s, "bomb");
    expect(s.lives).toBe(2);
    expect(s.combo).toBe(0);
    s = applyCatch(applyCatch(s, "bomb"), "bomb");
    expect(s.over).toBe(true);
  });
  it("hearts restore lives up to the cap, clocks add time", () => {
    const hurt = { ...initialState(), lives: 1 };
    expect(applyCatch(hurt, "heart").lives).toBe(2);
    expect(applyCatch({ ...initialState(), lives: 5 }, "heart").lives).toBe(5);
    expect(applyCatch(initialState(), "clock").timeLeft).toBe(65);
  });
  it("missing a star resets combo but costs NO life", () => {
    const s = applyMiss({ ...initialState(), combo: 7 }, "star");
    expect(s.lives).toBe(3);
    expect(s.combo).toBe(0);
    expect(s.missed).toBe(1);
    expect(s.over).toBe(false);
    // Even at 1 life, a miss cannot end the game
    expect(applyMiss({ ...initialState(), lives: 1 }, "star").over).toBe(false);
    expect(applyMiss(initialState(), "bomb")).toEqual(initialState());
  });
  it("accuracy reflects caught vs missed", () => {
    expect(accuracy(initialState())).toBe(1);
    expect(accuracy({ ...initialState(), caught: 3, missed: 1 })).toBeCloseTo(0.75);
  });
});

describe("levels and timer", () => {
  it("level rises every 10 stars, capped at 10", () => {
    expect(levelForCaught(0)).toBe(1);
    expect(levelForCaught(10)).toBe(2);
    expect(levelForCaught(500)).toBe(10);
    let s = initialState();
    for (let i = 0; i < 10; i++) s = applyCatch(s, "star");
    expect(s.level).toBe(2);
  });
  it("timer counts down and ends the game at zero", () => {
    expect(tick(initialState(), 10).timeLeft).toBe(50);
    expect(tick(initialState(), 999).over).toBe(true);
  });
  it("finished games ignore further events", () => {
    const over = { ...initialState(), over: true, score: 50 };
    expect(applyCatch(over, "star").score).toBe(50);
  });
});

describe("hand tracking", () => {
  it("adaptive smoothing: stable when still, snappy when moving far", () => {
    expect(adaptiveFactor(0)).toBeCloseTo(0.45);
    expect(adaptiveFactor(0.01)).toBeLessThan(0.5);
    expect(adaptiveFactor(0.5)).toBeCloseTo(0.92);
    const small = smoothPoint({ x: 0.5, y: 0.5 }, { x: 0.51, y: 0.5 });
    expect(small.x).toBeGreaterThan(0.5);
    expect(small.x).toBeLessThan(0.51);
    const big = smoothPoint({ x: 0.1, y: 0.5 }, { x: 0.9, y: 0.5 });
    expect(big.x).toBeGreaterThan(0.75); // most of the way in one step — no lag
  });
  it("smooth and clamp behave", () => {
    expect(smooth(0, 1, 0.45)).toBeCloseTo(0.45);
    expect(clamp01(2)).toBe(1);
    expect(clamp01(-1)).toBe(0);
  });
  it("hand mapping mirrors and lets edges be reached from inside the frame", () => {
    expect(mapHandPoint(0.5, 0.5).x).toBeCloseTo(0.5);
    // Hand near left of camera frame = catcher at right edge (mirrored), reachable
    expect(mapHandPoint(0.08, 0.5).x).toBeCloseTo(1);
    expect(mapHandPoint(0.92, 0.5).x).toBeCloseTo(0);
    expect(mapHandPoint(0.5, 0.04).y).toBeCloseTo(0);
    expect(mapHandPoint(0.5, 0.96).y).toBeCloseTo(1);
  });
  it("palm centre averages wrist + knuckles from normalised landmarks, ignoring fingertips", () => {
    const lm = Array.from({ length: 21 }, () => ({ x: 0, y: 0 }));
    // HandLandmarker landmarks are normalised 0..1; palm centred, fingertip (8) far away
    for (const i of [0, 5, 9, 13, 17]) lm[i] = { x: 0.5, y: 0.5 };
    lm[8] = { x: 1, y: 0 };
    const centre = palmCentre(lm);
    expect(centre).not.toBeNull();
    expect(centre!.x).toBeCloseTo(0.5);
    expect(centre!.y).toBeCloseTo(0.5);
    // Mirrored: palm at left of frame (x=0.08) maps to right edge of arena
    for (const i of [0, 5, 9, 13, 17]) lm[i] = { x: 0.08, y: 0.5 };
    expect(palmCentre(lm)!.x).toBeCloseTo(1);
    expect(palmCentre([])).toBeNull();
    expect(palmCentre(null)).toBeNull();
    expect(palmCentre(undefined)).toBeNull();
  });
});

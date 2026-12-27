import { describe, expect, it } from "vitest";
import {
  applyCatch, applyMiss, bombChance, clamp01, fallSpeed, initialState,
  isCaught, isMissed, levelForCaught, pickKind, smooth, spawnInterval,
  spawnItem, starPoints, stepItem, tick,
} from "./game";

describe("spawning", () => {
  it("spawns items inside the playfield", () => {
    const item = spawnItem(1, 1, 0, 0.5, 0);
    expect(item.x).toBeGreaterThanOrEqual(0.06);
    expect(item.x).toBeLessThanOrEqual(0.94);
    expect(item.y).toBeLessThan(0);
  });
  it("falls faster and spawns quicker at higher levels", () => {
    expect(fallSpeed(8, 0)).toBeGreaterThan(fallSpeed(1, 0));
    expect(spawnInterval(8)).toBeLessThan(spawnInterval(1));
    expect(spawnInterval(10)).toBeGreaterThanOrEqual(0.45);
  });
  it("bomb chance grows with level but stays capped", () => {
    expect(bombChance(10)).toBeGreaterThan(bombChance(1));
    expect(bombChance(10)).toBeLessThanOrEqual(0.38);
    expect(pickKind(1, 0)).toBe("bomb");
    expect(pickKind(1, 0.5)).toBe("star");
    expect(pickKind(1, 0.99)).toBe("heart");
  });
  it("stepItem moves items down", () => {
    const item = spawnItem(1, 1, 0.5, 0.5, 0);
    expect(stepItem(item, 1).y).toBeGreaterThan(item.y);
  });
});

describe("collision", () => {
  it("catches items near the hand", () => {
    const item = { ...spawnItem(1, 1, 0.5, 0.5, 0), x: 0.5, y: 0.8 };
    expect(isCaught(item, 0.5, 0.8)).toBe(true);
    expect(isCaught(item, 0.1, 0.8)).toBe(false);
  });
  it("detects missed items below the field", () => {
    const item = { ...spawnItem(1, 1, 0.5, 0.5, 0), y: 1.1 };
    expect(isMissed(item)).toBe(true);
  });
});

describe("scoring and lives", () => {
  it("stars add points and combo bonus grows", () => {
    const s = applyCatch(initialState(), "star");
    expect(s.score).toBe(10);
    expect(s.combo).toBe(1);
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
  it("missing a star costs a life; missing a bomb does not", () => {
    expect(applyMiss(initialState(), "star").lives).toBe(2);
    expect(applyMiss(initialState(), "bomb").lives).toBe(3);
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

describe("hand smoothing", () => {
  it("smooth moves partway toward the target", () => {
    expect(smooth(0, 1, 0.35)).toBeCloseTo(0.35);
    expect(clamp01(2)).toBe(1);
    expect(clamp01(-1)).toBe(0);
  });
});

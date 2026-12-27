"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  applyCatch, applyMiss, clamp01, initialState, isCaught, isMissed,
  smooth, spawnInterval, spawnItem, stepItem, tick,
  type FallingItem, type GameState,
} from "../lib/game";
import { loadScores, saveScore, type ScoreEntry } from "../lib/store";

type Mode = "choose" | "camera-loading" | "camera" | "pointer";
type Phase = "ready" | "playing" | "paused" | "over";

const EMOJI: Record<string, string> = { star: "⭐", bomb: "💣", heart: "💖", clock: "⏰" };

export default function Game() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectorRef = useRef<{ estimateHands: (v: HTMLVideoElement) => Promise<Array<{ keypoints: Array<{ x: number; y: number }> }>>; dispose?: () => void } | null>(null);
  const stateRef = useRef<GameState>(initialState());
  const itemsRef = useRef<FallingItem[]>([]);
  const handRef = useRef({ x: 0.5, y: 0.82 });
  const pointerRef = useRef({ x: 0.5, y: 0.82, active: false });
  const modeRef = useRef<Mode>("choose");
  const phaseRef = useRef<Phase>("ready");
  const spawnTimerRef = useRef(0);
  const idRef = useRef(1);
  const flashRef = useRef(0);

  const [mode, setMode] = useState<Mode>("choose");
  const [phase, setPhase] = useState<Phase>("ready");
  const [hud, setHud] = useState<GameState>(initialState());
  const [message, setMessage] = useState("");
  const [handSeen, setHandSeen] = useState(false);
  const [scores, setScores] = useState<ScoreEntry[]>([]);
  const [name, setName] = useState("");
  const [savedScore, setSavedScore] = useState(false);

  useEffect(() => { setScores(loadScores()); }, []);
  useEffect(() => { modeRef.current = mode; }, [mode]);
  useEffect(() => { phaseRef.current = phase; }, [phase]);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    detectorRef.current?.dispose?.();
    detectorRef.current = null;
  }, []);

  useEffect(() => stopCamera, [stopCamera]);

  async function startCamera() {
    setMessage("");
    setMode("camera-loading");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480, facingMode: "user" }, audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setMessage("Camera on. Loading the hand-tracking model…");
      const tf = await import("@tensorflow/tfjs");
      await tf.setBackend("webgl").catch(() => tf.setBackend("cpu"));
      await tf.ready();
      const handPose = await import("@tensorflow-models/hand-pose-detection");
      detectorRef.current = await handPose.createDetector(handPose.SupportedModels.MediaPipeHands, {
        runtime: "tfjs", modelType: "lite", maxHands: 1,
      }) as typeof detectorRef.current;
      setMode("camera");
      setMessage("Model ready. Hold your hand up — your index finger is the catcher. Mouse/touch still works too.");
    } catch {
      stopCamera();
      setMode("pointer");
      setMessage("Camera or model unavailable — no problem. Play with mouse or touch instead; the game is identical.");
    }
  }

  function startPointer() {
    stopCamera();
    setMode("pointer");
    setMessage("Demo mode: move your mouse or finger over the arena to catch stars.");
  }

  function startGame() {
    stateRef.current = initialState();
    itemsRef.current = [];
    spawnTimerRef.current = 0;
    setHud(stateRef.current);
    setSavedScore(false);
    setPhase("playing");
  }

  // Main loop
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let detectBusy = false;

    const loop = async (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const W = canvas.width;
      const H = canvas.height;

      // Hand tracking (throttled by detector speed)
      if (modeRef.current === "camera" && detectorRef.current && videoRef.current && !detectBusy) {
        detectBusy = true;
        try {
          const hands = await detectorRef.current.estimateHands(videoRef.current);
          if (hands.length && hands[0].keypoints[8]) {
            const kp = hands[0].keypoints[8];
            const vw = videoRef.current.videoWidth || 640;
            const vh = videoRef.current.videoHeight || 480;
            handRef.current = {
              x: smooth(handRef.current.x, clamp01(1 - kp.x / vw)),
              y: smooth(handRef.current.y, clamp01(kp.y / vh)),
            };
            setHandSeen(true);
          } else {
            setHandSeen(false);
          }
        } catch { /* keep playing with pointer */ }
        detectBusy = false;
      }
      if (pointerRef.current.active) {
        handRef.current = {
          x: smooth(handRef.current.x, pointerRef.current.x, 0.6),
          y: smooth(handRef.current.y, pointerRef.current.y, 0.6),
        };
      }

      if (phaseRef.current === "playing") {
        let s = tick(stateRef.current, dt);
        spawnTimerRef.current -= dt;
        if (spawnTimerRef.current <= 0) {
          itemsRef.current.push(spawnItem(idRef.current++, s.level, Math.random(), Math.random(), Math.random()));
          spawnTimerRef.current = spawnInterval(s.level);
        }
        const next: FallingItem[] = [];
        for (const raw of itemsRef.current) {
          const item = stepItem(raw, dt);
          if (isCaught(item, handRef.current.x, handRef.current.y)) {
            s = applyCatch(s, item.kind);
            if (item.kind === "bomb") flashRef.current = 0.25;
          } else if (isMissed(item)) {
            s = applyMiss(s, item.kind);
          } else {
            next.push(item);
          }
        }
        itemsRef.current = next;
        stateRef.current = s;
        setHud(s);
        if (s.over) setPhase("over");
      }

      // Draw
      ctx.clearRect(0, 0, W, H);
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, "#2a1656");
      grad.addColorStop(1, "#14101f");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "rgba(255,255,255,0.5)";
      for (let i = 0; i < 40; i++) {
        const sx = ((i * 137) % W);
        const sy = ((i * 89) % H);
        ctx.fillRect(sx, sy, 2, 2);
      }
      if (flashRef.current > 0) {
        flashRef.current -= dt;
        ctx.fillStyle = "rgba(255,60,80,0.35)";
        ctx.fillRect(0, 0, W, H);
      }
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const item of itemsRef.current) {
        ctx.save();
        ctx.translate(item.x * W, item.y * H);
        ctx.rotate((item.spin * Math.PI) / 180);
        ctx.font = "44px serif";
        ctx.fillText(EMOJI[item.kind], 0, 0);
        ctx.restore();
      }
      // Catcher
      const hx = handRef.current.x * W;
      const hy = handRef.current.y * H;
      ctx.beginPath();
      ctx.arc(hx, hy, 34, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(182,240,156,0.9)";
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#14101f";
      ctx.stroke();
      ctx.font = "36px serif";
      ctx.fillText("✋", hx, hy + 2);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  function onPointer(e: React.PointerEvent<HTMLCanvasElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    pointerRef.current = {
      x: clamp01((e.clientX - rect.left) / rect.width),
      y: clamp01((e.clientY - rect.top) / rect.height),
      active: true,
    };
  }

  function saveHighScore() {
    const entry: ScoreEntry = {
      id: String(Date.now()),
      name: name.trim() || "Anonymous star",
      score: hud.score,
      level: hud.level,
      caught: hud.caught,
      mode: mode === "camera" ? "Camera" : "Mouse/touch",
      at: new Date().toLocaleString("en-IN"),
    };
    setScores(saveScore(entry));
    setSavedScore(true);
  }

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[1.15fr_0.85fr]">
      <div className="sticker overflow-hidden">
        <div className="relative">
          <canvas
            ref={canvasRef}
            width={720}
            height={900}
            className="block aspect-[4/5] w-full touch-none select-none"
            onPointerMove={onPointer}
            onPointerDown={onPointer}
            onPointerLeave={() => { pointerRef.current.active = false; }}
          />
          <video ref={videoRef} playsInline muted className={"absolute bottom-3 right-3 w-28 -scale-x-100 rounded-xl border-[3px] border-white shadow-lg " + (mode === "camera" || mode === "camera-loading" ? "" : "hidden")} />
          {phase !== "playing" && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[#14101f]/55 p-6 text-center">
              {phase === "ready" && (
                <>
                  <p className="font-display text-4xl font-black text-white">Catch the stars ⭐<br />Dodge the bombs 💣</p>
                  {mode === "choose" ? (
                    <div className="flex flex-wrap justify-center gap-3">
                      <button onClick={startCamera} className="btn-pop bg-[#8ee63a]">📷 Play with camera</button>
                      <button onClick={startPointer} className="btn-pop bg-white">🖱️ Demo — mouse/touch</button>
                    </div>
                  ) : mode === "camera-loading" ? (
                    <p className="badge bg-[#b6f09c]">Warming up camera + model…</p>
                  ) : (
                    <button onClick={startGame} className="btn-pop bg-[#8ee63a] text-xl">▶ Start game</button>
                  )}
                  <p className="max-w-sm text-sm font-semibold text-white/85">60 seconds. 3 lives. Missing a star or touching a bomb costs a life. Hearts heal, clocks add time.</p>
                </>
              )}
              {phase === "paused" && (
                <>
                  <p className="font-display text-4xl font-black text-white">Paused ⏸️</p>
                  <button onClick={() => setPhase("playing")} className="btn-pop bg-[#8ee63a]">▶ Resume</button>
                </>
              )}
              {phase === "over" && (
                <>
                  <p className="font-display text-5xl font-black text-white">Game over!</p>
                  <p className="badge bg-[#ff5da2] text-white">Score {hud.score} · Level {hud.level} · {hud.caught} stars</p>
                  {!savedScore ? (
                    <div className="flex w-full max-w-sm gap-2">
                      <input className="field" placeholder="Your name for the leaderboard" value={name} onChange={(e) => setName(e.target.value)} />
                      <button onClick={saveHighScore} className="btn-pop shrink-0 bg-[#b6f09c]">Save</button>
                    </div>
                  ) : (
                    <p className="badge bg-[#b6f09c]">Saved to high scores ✓</p>
                  )}
                  <button onClick={startGame} className="btn-pop bg-[#8ee63a] text-xl">↻ Play again</button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-4">
          {[
            ["Score", String(hud.score), "bg-[#b6f09c]"],
            ["Lives", "❤️".repeat(Math.max(0, hud.lives)) || "—", "bg-[#ffd6e7]"],
            ["Level", String(hud.level), "bg-[#ddd0ff]"],
            ["Time", Math.ceil(hud.timeLeft) + "s", "bg-[#fff3b0]"],
          ].map(([label, value, bg]) => (
            <div key={label} className={"sticker p-4 " + bg}>
              <p className="font-mono2 text-[11px] font-semibold uppercase tracking-[0.25em]">{label}</p>
              <p className="font-display mt-1 text-3xl font-black">{value}</p>
            </div>
          ))}
        </div>

        <div className="sticker p-5">
          <p className="font-display text-xl font-black">Controls</p>
          <p className="mt-2 leading-7 text-[#4c4358]">
            {mode === "camera"
              ? handSeen
                ? "Hand detected ✓ — move your index finger to steer the catcher."
                : "No hand in frame — hold your hand up to the camera, or just use mouse/touch."
              : "Mouse, touch, or camera — all steer the same catcher. Switch anytime."}
          </p>
          {message && <p className="mt-2 rounded-xl bg-[#b6f09c]/60 p-3 text-sm font-semibold">{message}</p>}
          <div className="mt-4 flex flex-wrap gap-3">
            {phase === "playing" && <button onClick={() => setPhase("paused")} className="btn-pop bg-white">⏸️ Pause</button>}
            {(phase === "playing" || phase === "paused") && <button onClick={startGame} className="btn-pop bg-[#ddd0ff]">↻ Restart</button>}
            {mode !== "camera" && mode !== "camera-loading" && (
              <button onClick={startCamera} className="btn-pop bg-[#8ee63a]">📷 Use camera</button>
            )}
            {mode === "camera" && (
              <button onClick={startPointer} className="btn-pop bg-white">Camera off</button>
            )}
          </div>
          <p className="mt-3 text-sm font-semibold text-[#4c4358]">🔒 Video never leaves your device. Hand tracking runs locally with TensorFlow.js.</p>
        </div>

        <div className="sticker p-5">
          <p className="font-display text-xl font-black">Top scores</p>
          {scores.length === 0 ? (
            <p className="mt-2 leading-7 text-[#4c4358]">No scores yet — finish a game and claim the first spot.</p>
          ) : (
            <ol className="mt-3 space-y-2">
              {scores.slice(0, 5).map((s, i) => (
                <li key={s.id} className="flex items-center justify-between gap-3 rounded-xl bg-[#fdf6ff] px-3 py-2 font-semibold">
                  <span>{["🥇", "🥈", "🥉", "4.", "5."][i]} {s.name}</span>
                  <span className="font-mono2">{s.score}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </div>
  );
}

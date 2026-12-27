"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  accuracy, applyCatch, applyMiss, clamp01, initialState, isCaughtSwept,
  isMissed, magnetPull, mapHandPoint, palmCentre, smoothPoint, spawnInterval,
  spawnItem, starPoints, stepItem, tick,
  type FallingItem, type GameState, type ItemKind, type Point,
} from "../lib/game";
import { loadScores, saveScore, type ScoreEntry } from "../lib/store";

type Mode = "choose" | "camera-loading" | "camera" | "pointer";
type Phase = "ready" | "playing" | "paused" | "over";

/** Visible tracking diagnostics — hand tracking must never fail silently. */
type Diagnostics = {
  camera: string;
  model: string;
  detection: string;
  fps: number;
  error: string;
};
const IDLE_DIAGNOSTICS: Diagnostics = {
  camera: "off", model: "not loaded", detection: "—", fps: 0, error: "",
};

// MediaPipe Tasks Vision: wasm from jsDelivr pinned to the installed version,
// hand model from Google's MediaPipe model storage. Both load on-device only.
const TASKS_VISION_WASM =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm";
const HAND_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

type Particle = { x: number; y: number; vx: number; vy: number; life: number; color: string; size: number };
type Popup = { x: number; y: number; text: string; color: string; born: number };

const ITEM_COLORS: Record<ItemKind, string> = {
  star: "#ffd93b", bomb: "#ff5da2", heart: "#ff5da2", clock: "#57e6ff",
};
const HAND_CONNECTIONS: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
];

function errorText(error: unknown): string {
  if (error instanceof Error) return error.name + ": " + error.message;
  return String(error);
}

function starPath(ctx: CanvasRenderingContext2D, r: number) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.48;
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const x = Math.cos(a) * rad;
    const y = Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function heartPath(ctx: CanvasRenderingContext2D, r: number) {
  ctx.beginPath();
  ctx.moveTo(0, r * 0.85);
  ctx.bezierCurveTo(-r * 1.3, -r * 0.1, -r * 0.65, -r * 1.05, 0, -r * 0.4);
  ctx.bezierCurveTo(r * 0.65, -r * 1.05, r * 1.3, -r * 0.1, 0, r * 0.85);
  ctx.closePath();
}

export default function Game() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const landmarkerRef = useRef<{
    detectForVideo: (v: HTMLVideoElement, ts: number) => { landmarks?: Array<Array<{ x: number; y: number }>> };
    close?: () => void;
  } | null>(null);
  const lastVideoTimeRef = useRef(-1);
  const detectCountRef = useRef(0);
  const fpsWindowRef = useRef(0);
  const lastErrorRef = useRef("");
  const stateRef = useRef<GameState>(initialState());
  const itemsRef = useRef<FallingItem[]>([]);
  const handRef = useRef<Point>({ x: 0.5, y: 0.8 });
  const skeletonRef = useRef<Point[] | null>(null);
  const trailRef = useRef<Point[]>([]);
  const particlesRef = useRef<Particle[]>([]);
  const popupsRef = useRef<Popup[]>([]);
  const pointerRef = useRef({ x: 0.5, y: 0.8, active: false, lastAt: 0 });
  const modeRef = useRef<Mode>("choose");
  const phaseRef = useRef<Phase>("ready");
  const handSeenRef = useRef(false);
  const spawnTimerRef = useRef(0);
  const elapsedRef = useRef(0);
  const idRef = useRef(1);
  const flashRef = useRef(0);
  const shakeRef = useRef(0);
  const bannerRef = useRef<{ text: string; born: number } | null>(null);

  const [mode, setMode] = useState<Mode>("choose");
  const [phase, setPhase] = useState<Phase>("ready");
  const [hud, setHud] = useState<GameState>(initialState());
  const [message, setMessage] = useState("");
  const [handSeen, setHandSeen] = useState(false);
  const [scores, setScores] = useState<ScoreEntry[]>([]);
  const [name, setName] = useState("");
  const [savedScore, setSavedScore] = useState(false);
  const [diagnostics, setDiagnostics] = useState<Diagnostics>(IDLE_DIAGNOSTICS);
  const diagnosticsRef = useRef<Diagnostics>(IDLE_DIAGNOSTICS);
  const updateDiagnostics = useCallback((patch: Partial<Diagnostics>) => {
    diagnosticsRef.current = { ...diagnosticsRef.current, ...patch };
    setDiagnostics(diagnosticsRef.current);
  }, []);

  useEffect(() => { setScores(loadScores()); }, []);
  useEffect(() => { modeRef.current = mode; }, [mode]);
  useEffect(() => { phaseRef.current = phase; }, [phase]);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    try { landmarkerRef.current?.close?.(); } catch { /* already closed */ }
    landmarkerRef.current = null;
    skeletonRef.current = null;
    handSeenRef.current = false;
    lastVideoTimeRef.current = -1;
    setHandSeen(false);
  }, []);

  useEffect(() => stopCamera, [stopCamera]);

  async function startCamera() {
    setMessage("");
    setMode("camera-loading");
    updateDiagnostics({ camera: "starting…", model: "not loaded", detection: "—", fps: 0, error: "" });
    lastErrorRef.current = "";
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("getUserMedia is not available in this browser (needs HTTPS + a modern browser).");
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "user",
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      });
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) throw new Error("Video element missing.");
      video.srcObject = stream;
      video.playsInline = true;
      video.muted = true;
      await video.play();
      // iOS Safari: detection before real frames exist returns nothing forever.
      await new Promise<void>((resolve, reject) => {
        const check = () => {
          if (video.videoWidth > 0 && video.readyState >= 2) resolve();
          else setTimeout(check, 100);
        };
        setTimeout(() => reject(new Error("Camera started but no frames arrived (videoWidth stayed 0).")), 8000);
        check();
      });
      updateDiagnostics({ camera: "on " + video.videoWidth + "×" + video.videoHeight, model: "loading…" });
      setMessage("Camera on. Loading the MediaPipe hand model…");

      const { FilesetResolver, HandLandmarker } = await import("@mediapipe/tasks-vision");
      const fileset = await FilesetResolver.forVisionTasks(TASKS_VISION_WASM);
      const create = (delegate: "GPU" | "CPU") =>
        HandLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate },
          runningMode: "VIDEO",
          numHands: 1,
          minHandDetectionConfidence: 0.4,
          minHandPresenceConfidence: 0.4,
          minTrackingConfidence: 0.4,
        });
      let delegateUsed = "GPU";
      try {
        landmarkerRef.current = await create("GPU");
      } catch (gpuError) {
        // iOS Safari GPU delegate can fail; CPU is slower but reliable.
        delegateUsed = "CPU (GPU failed: " + errorText(gpuError) + ")";
        landmarkerRef.current = await create("CPU");
      }
      updateDiagnostics({ model: "ready · " + delegateUsed, detection: "waiting for hand…" });
      setMode("camera");
      setMessage("Model ready. Hold your palm up — the glowing ring follows your palm, even before you press Start. Mouse/touch still works too.");
    } catch (error) {
      const text = errorText(error);
      stopCamera();
      setMode("pointer");
      updateDiagnostics({ camera: "failed", model: "failed", detection: "—", fps: 0, error: text });
      setMessage("Hand tracking could not start: " + text + " — playing with mouse/touch instead; the game is identical.");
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
    particlesRef.current = [];
    popupsRef.current = [];
    trailRef.current = [];
    spawnTimerRef.current = 0.4;
    elapsedRef.current = 0;
    flashRef.current = 0;
    shakeRef.current = 0;
    bannerRef.current = { text: "Warm-up — just stars ✦", born: performance.now() };
    setHud(stateRef.current);
    setSavedScore(false);
    setPhase("playing");
  }

  // Main loop
  useEffect(() => {
    let raf = 0;
    let last = performance.now();

    const burst = (x: number, y: number, color: string, count = 22) => {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 0.12 + Math.random() * 0.4;
        particlesRef.current.push({
          x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.12,
          life: 1, color, size: 2 + Math.random() * 4,
        });
      }
    };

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

      // Hand tracking (MediaPipe HandLandmarker): runs in every phase, so the
      // ring moves on the start screen too — proof it works before playing.
      // Errors are surfaced in diagnostics, never swallowed.
      const video = videoRef.current;
      if (
        modeRef.current === "camera" && landmarkerRef.current && video &&
        video.videoWidth > 0 && video.readyState >= 2 &&
        video.currentTime !== lastVideoTimeRef.current
      ) {
        lastVideoTimeRef.current = video.currentTime;
        try {
          const result = landmarkerRef.current.detectForVideo(video, now);
          const landmarks = result.landmarks?.[0];
          const palm = palmCentre(landmarks);
          detectCountRef.current += 1;
          if (now - fpsWindowRef.current >= 1000) {
            const fps = Math.round((detectCountRef.current * 1000) / (now - fpsWindowRef.current));
            detectCountRef.current = 0;
            fpsWindowRef.current = now;
            updateDiagnostics({ fps });
          }
          if (palm && landmarks) {
            handRef.current = smoothPoint(handRef.current, palm);
            skeletonRef.current = landmarks.map((lm) => mapHandPoint(lm.x, lm.y));
            if (!handSeenRef.current) {
              handSeenRef.current = true;
              setHandSeen(true);
              updateDiagnostics({ detection: "hand found ✓", error: "" });
            }
          } else {
            skeletonRef.current = null;
            if (handSeenRef.current) {
              handSeenRef.current = false;
              setHandSeen(false);
              updateDiagnostics({ detection: "no hand in frame" });
            } else if (diagnosticsRef.current.detection !== "no hand in frame") {
              updateDiagnostics({ detection: "no hand in frame" });
            }
          }
        } catch (error) {
          const text = errorText(error);
          if (text !== lastErrorRef.current) {
            lastErrorRef.current = text;
            updateDiagnostics({ detection: "detection error", error: text });
            setMessage("Hand detection error: " + text + " — mouse/touch still works.");
          }
        }
      }
      const pointerFresh =
        pointerRef.current.active && now - pointerRef.current.lastAt < 300;
      const handDriving = modeRef.current === "camera" && handSeenRef.current;
      if (pointerFresh && !handDriving) {
        handRef.current = smoothPoint(handRef.current, pointerRef.current);
      }

      // Catcher trail
      trailRef.current.push({ ...handRef.current });
      if (trailRef.current.length > 14) trailRef.current.shift();

      if (phaseRef.current === "playing") {
        elapsedRef.current += dt;
        let s = tick(stateRef.current, dt);
        const prevLevel = s.level;
        spawnTimerRef.current -= dt;
        if (spawnTimerRef.current <= 0) {
          itemsRef.current.push(
            spawnItem(idRef.current++, s.level, Math.random(), Math.random(), Math.random(), elapsedRef.current),
          );
          spawnTimerRef.current = spawnInterval(s.level);
        }
        const next: FallingItem[] = [];
        for (const raw of itemsRef.current) {
          const stepped = stepItem(raw, dt);
          const item = magnetPull(stepped, handRef.current, dt);
          if (isCaughtSwept(raw, item, handRef.current)) {
            const before = s;
            s = applyCatch(s, item.kind);
            burst(item.x, item.y, ITEM_COLORS[item.kind], item.kind === "bomb" ? 34 : 22);
            if (item.kind === "star") {
              popupsRef.current.push({
                x: item.x, y: item.y, born: now, color: "#ffd93b",
                text: "+" + starPoints(before.combo) + (s.combo >= 5 && s.combo % 5 === 0 ? "  COMBO ×" + s.combo : ""),
              });
            } else if (item.kind === "bomb") {
              flashRef.current = 0.35;
              shakeRef.current = 1;
              popupsRef.current.push({ x: item.x, y: item.y, born: now, color: "#ff5da2", text: "−1 LIFE" });
            } else if (item.kind === "heart") {
              popupsRef.current.push({ x: item.x, y: item.y, born: now, color: "#ff8fbf", text: "+1 LIFE" });
            } else {
              popupsRef.current.push({ x: item.x, y: item.y, born: now, color: "#57e6ff", text: "+5s" });
            }
          } else if (isMissed(item)) {
            s = applyMiss(s, item.kind);
          } else {
            next.push(item);
          }
        }
        itemsRef.current = next;
        if (s.level > prevLevel && !s.over) {
          bannerRef.current = { text: "LEVEL " + s.level + " ✦", born: now };
        }
        stateRef.current = s;
        setHud(s);
        if (s.over) setPhase("over");
      }

      // ---- Draw ----
      ctx.save();
      if (shakeRef.current > 0) {
        shakeRef.current = Math.max(0, shakeRef.current - dt * 3.2);
        const mag = shakeRef.current * 14;
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      // Premium arena: deep violet → indigo, radial glows, grid, parallax stars
      const grad = ctx.createLinearGradient(0, 0, W * 0.3, H);
      grad.addColorStop(0, "#3b1470");
      grad.addColorStop(0.55, "#24104f");
      grad.addColorStop(1, "#120826");
      ctx.fillStyle = grad;
      ctx.fillRect(-20, -20, W + 40, H + 40);
      const glow = (x: number, y: number, r: number, color: string) => {
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, color);
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      };
      glow(W * 0.15, H * 0.08, W * 0.65, "rgba(255,93,162,0.20)");
      glow(W * 0.9, H * 0.3, W * 0.6, "rgba(87,230,255,0.14)");
      glow(W * 0.5, H * 1.02, W * 0.75, "rgba(142,230,58,0.13)");
      ctx.strokeStyle = "rgba(255,255,255,0.045)";
      ctx.lineWidth = 1;
      for (let x = 0; x <= W; x += 60) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
      for (let y = 0; y <= H; y += 60) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
      for (let i = 0; i < 70; i++) {
        const layer = (i % 3) + 1;
        const sx = (i * 173) % W;
        const sy = ((i * 127) + now * 0.008 * layer) % H;
        ctx.globalAlpha = 0.25 + layer * 0.2;
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(sx, sy, layer * 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Items with trails, drawn shapes (no emoji)
      for (const item of itemsRef.current) {
        const x = item.x * W;
        const y = item.y * H;
        const trail = ctx.createLinearGradient(x, y - 90, x, y);
        trail.addColorStop(0, "rgba(255,255,255,0)");
        trail.addColorStop(1, ITEM_COLORS[item.kind] + "55");
        ctx.fillStyle = trail;
        ctx.fillRect(x - 3, y - 90, 6, 90);

        ctx.save();
        ctx.translate(x, y);
        ctx.shadowColor = ITEM_COLORS[item.kind];
        ctx.shadowBlur = 22;
        if (item.kind === "star") {
          ctx.rotate((item.spin * Math.PI) / 180);
          const g = ctx.createRadialGradient(-6, -8, 2, 0, 0, 30);
          g.addColorStop(0, "#fff7c4");
          g.addColorStop(0.55, "#ffd93b");
          g.addColorStop(1, "#f59e0b");
          starPath(ctx, 28);
          ctx.fillStyle = g;
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.lineWidth = 2.5;
          ctx.strokeStyle = "rgba(255,255,255,0.85)";
          ctx.stroke();
        } else if (item.kind === "bomb") {
          const g = ctx.createRadialGradient(-9, -11, 3, 0, 0, 27);
          g.addColorStop(0, "#8b8fa8");
          g.addColorStop(0.45, "#34364d");
          g.addColorStop(1, "#0c0d18");
          ctx.beginPath();
          ctx.arc(0, 2, 25, 0, Math.PI * 2);
          ctx.fillStyle = g;
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.fillStyle = "#1c1e30";
          ctx.fillRect(-7, -30, 14, 9);
          // Flickering spark
          const flick = 7 + Math.random() * 8;
          ctx.strokeStyle = "#ffb020";
          ctx.lineWidth = 2.5;
          for (let i = 0; i < 5; i++) {
            const a = -Math.PI / 2 + (i - 2) * 0.55;
            ctx.beginPath();
            ctx.moveTo(0, -31);
            ctx.lineTo(Math.cos(a) * flick, -31 + Math.sin(a) * flick);
            ctx.stroke();
          }
          ctx.beginPath();
          ctx.arc(0, -31, 3.5, 0, Math.PI * 2);
          ctx.fillStyle = "#ffe08a";
          ctx.fill();
        } else if (item.kind === "heart") {
          const pulse = 1 + Math.sin(now / 160) * 0.08;
          ctx.scale(pulse, pulse);
          const g = ctx.createRadialGradient(-6, -8, 2, 0, 0, 28);
          g.addColorStop(0, "#ffd6e7");
          g.addColorStop(0.6, "#ff5da2");
          g.addColorStop(1, "#e11d78");
          heartPath(ctx, 24);
          ctx.fillStyle = g;
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.lineWidth = 2.5;
          ctx.strokeStyle = "rgba(255,255,255,0.85)";
          ctx.stroke();
        } else {
          const g = ctx.createRadialGradient(-6, -8, 2, 0, 0, 26);
          g.addColorStop(0, "#e0fbff");
          g.addColorStop(0.6, "#57e6ff");
          g.addColorStop(1, "#0891b2");
          ctx.beginPath();
          ctx.arc(0, 0, 24, 0, Math.PI * 2);
          ctx.fillStyle = g;
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.lineWidth = 3;
          ctx.strokeStyle = "rgba(255,255,255,0.9)";
          ctx.stroke();
          ctx.strokeStyle = "#0b2b3a";
          ctx.lineWidth = 3.5;
          ctx.lineCap = "round";
          ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -14); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(10, 5); ctx.stroke();
        }
        ctx.restore();
      }

      // Particles
      particlesRef.current = particlesRef.current.filter((p) => p.life > 0);
      for (const p of particlesRef.current) {
        p.life -= dt * 1.6;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 0.35 * dt;
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x * W, p.y * H, p.size * p.life + 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Hand skeleton (camera mode)
      if (skeletonRef.current && modeRef.current === "camera") {
        const pts = skeletonRef.current;
        ctx.strokeStyle = "rgba(142,230,58,0.55)";
        ctx.lineWidth = 2.5;
        for (const [a, b] of HAND_CONNECTIONS) {
          if (!pts[a] || !pts[b]) continue;
          ctx.beginPath();
          ctx.moveTo(pts[a].x * W, pts[a].y * H);
          ctx.lineTo(pts[b].x * W, pts[b].y * H);
          ctx.stroke();
        }
        ctx.fillStyle = "#d9ffb8";
        for (const p of pts) {
          ctx.beginPath();
          ctx.arc(p.x * W, p.y * H, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Catcher: trail + glowing ring/orb + combo arc
      const handLost = modeRef.current === "camera" && !handSeenRef.current && !(pointerRef.current.active && now - pointerRef.current.lastAt < 300);
      trailRef.current.forEach((p, i) => {
        ctx.globalAlpha = (i / trailRef.current.length) * 0.28;
        ctx.fillStyle = "#8ee63a";
        ctx.beginPath();
        ctx.arc(p.x * W, p.y * H, 6 + i * 1.6, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.globalAlpha = handLost ? 0.35 : 1;
      const hx = handRef.current.x * W;
      const hy = handRef.current.y * H;
      const pulse = 1 + Math.sin(now / 220) * 0.05;
      const ringR = 46 * pulse;
      ctx.save();
      ctx.shadowColor = "#8ee63a";
      ctx.shadowBlur = 30;
      ctx.beginPath();
      ctx.arc(hx, hy, ringR, 0, Math.PI * 2);
      ctx.lineWidth = 6;
      ctx.strokeStyle = "#8ee63a";
      if (handLost) ctx.setLineDash([10, 9]);
      ctx.stroke();
      ctx.restore();
      ctx.setLineDash([]);
      // Combo arc
      const comboFrac = Math.min(1, (stateRef.current.combo % 10) / 10 || (stateRef.current.combo > 0 ? 1 : 0));
      if (comboFrac > 0) {
        ctx.beginPath();
        ctx.arc(hx, hy, ringR + 11, -Math.PI / 2, -Math.PI / 2 + comboFrac * Math.PI * 2);
        ctx.lineWidth = 5;
        ctx.lineCap = "round";
        ctx.strokeStyle = "#ffd93b";
        ctx.stroke();
      }
      const orb = ctx.createRadialGradient(hx - 8, hy - 10, 2, hx, hy, 30);
      orb.addColorStop(0, "#ffffff");
      orb.addColorStop(0.5, "#d9ffb8");
      orb.addColorStop(1, "#65c92e");
      ctx.beginPath();
      ctx.arc(hx, hy, 24, 0, Math.PI * 2);
      ctx.fillStyle = orb;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = "rgba(20,16,31,0.65)";
      ctx.stroke();
      starPathAt(ctx, hx, hy, 13);
      ctx.fillStyle = "#3b1470";
      ctx.fill();
      ctx.globalAlpha = 1;

      if (handLost && phaseRef.current === "playing") {
        ctx.font = "800 30px system-ui, sans-serif";
        ctx.textAlign = "center";
        const label = "✋ Show your hand";
        const w = ctx.measureText(label).width + 44;
        ctx.fillStyle = "rgba(18,8,38,0.82)";
        ctx.strokeStyle = "#8ee63a";
        ctx.lineWidth = 3;
        roundRect(ctx, W / 2 - w / 2, 34, w, 54, 27);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#ffffff";
        ctx.textBaseline = "middle";
        ctx.fillText(label, W / 2, 62);
      }

      // Popups
      popupsRef.current = popupsRef.current.filter((p) => now - p.born < 950);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const p of popupsRef.current) {
        const age = (now - p.born) / 950;
        ctx.globalAlpha = 1 - age;
        ctx.font = "900 " + Math.round(30 + (1 - age) * 8) + "px system-ui, sans-serif";
        ctx.lineWidth = 5;
        ctx.strokeStyle = "rgba(18,8,38,0.85)";
        const y = p.y * H - 44 - age * 56;
        ctx.strokeText(p.text, p.x * W, y);
        ctx.fillStyle = p.color;
        ctx.fillText(p.text, p.x * W, y);
      }
      ctx.globalAlpha = 1;

      // Level / warm-up banner
      if (bannerRef.current) {
        const age = now - bannerRef.current.born;
        if (age > 1700) {
          bannerRef.current = null;
        } else {
          const t = age / 1700;
          const scale = t < 0.18 ? 0.7 + (t / 0.18) * 0.3 : 1;
          ctx.globalAlpha = t > 0.75 ? 1 - (t - 0.75) / 0.25 : 1;
          ctx.save();
          ctx.translate(W / 2, H * 0.32);
          ctx.scale(scale, scale);
          ctx.font = "900 52px system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          const w = ctx.measureText(bannerRef.current.text).width + 64;
          ctx.fillStyle = "rgba(18,8,38,0.85)";
          ctx.strokeStyle = "#ffd93b";
          ctx.lineWidth = 4;
          roundRect(ctx, -w / 2, -46, w, 92, 46);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = "#ffffff";
          ctx.fillText(bannerRef.current.text, 0, 2);
          ctx.restore();
          ctx.globalAlpha = 1;
        }
      }

      if (flashRef.current > 0) {
        flashRef.current -= dt;
        ctx.fillStyle = "rgba(255,45,85," + Math.max(0, flashRef.current) * 0.9 + ")";
        ctx.fillRect(-20, -20, W + 40, H + 40);
      }
      ctx.restore();
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [updateDiagnostics]);

  function onPointer(e: React.PointerEvent<HTMLCanvasElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    pointerRef.current = {
      x: clamp01((e.clientX - rect.left) / rect.width),
      y: clamp01((e.clientY - rect.top) / rect.height),
      active: true,
      lastAt: performance.now(),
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

  const comboPct = Math.min(100, ((hud.combo % 10) / 10) * 100 || (hud.combo > 0 ? 100 : 0));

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
            onPointerUp={() => { pointerRef.current.active = false; }}
            onPointerCancel={() => { pointerRef.current.active = false; }}
          />
          <div className={"absolute bottom-3 right-3 overflow-hidden rounded-2xl border-[3px] border-[#8ee63a] shadow-[0_10px_30px_rgba(0,0,0,0.45)] " + (mode === "camera" || mode === "camera-loading" ? "" : "hidden")}>
            <video ref={videoRef} playsInline muted className="block w-28 -scale-x-100 sm:w-32" />
            <p className="bg-[#120826] py-0.5 text-center font-mono2 text-[10px] font-bold uppercase tracking-[0.25em] text-[#b6f09c]">
              {diagnostics.error ? "⚠ tracking error" : handSeen ? "● hand locked" + (diagnostics.fps ? " · " + diagnostics.fps + "fps" : "") : "○ show hand"}
            </p>
          </div>
          {phase !== "playing" && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[#120826]/60 p-6 text-center backdrop-blur-[2px]">
              {phase === "ready" && (
                <>
                  <p className="font-display text-4xl font-black text-white">Catch the stars ✦<br />Dodge the bombs</p>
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
                  <p className="max-w-sm text-sm font-semibold text-white/90">
                    60 seconds · 3 lives. Stars drift toward your palm — missing one only resets your combo.
                    Bombs cost a life. Hearts heal, clocks add time.
                  </p>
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
                  <div className="grid w-full max-w-sm grid-cols-3 gap-2 text-[#14101f]">
                    {[
                      ["Score", String(hud.score)],
                      ["Stars", String(hud.caught)],
                      ["Accuracy", Math.round(accuracy(hud) * 100) + "%"],
                      ["Best combo", "×" + hud.bestCombo],
                      ["Missed", String(hud.missed)],
                      ["Level", String(hud.level)],
                    ].map(([label, value]) => (
                      <div key={label} className="rounded-2xl border-[2.5px] border-[#14101f] bg-white/95 px-2 py-2.5 shadow-[3px_3px_0_#14101f]">
                        <p className="font-mono2 text-[10px] font-bold uppercase tracking-[0.18em] text-[#7c3aed]">{label}</p>
                        <p className="font-display text-2xl font-black">{value}</p>
                      </div>
                    ))}
                  </div>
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

        <div className="sticker p-4">
          <div className="flex items-center justify-between">
            <p className="font-mono2 text-[11px] font-semibold uppercase tracking-[0.25em]">Combo</p>
            <p className="font-display text-xl font-black">×{hud.combo}{hud.bestCombo > 0 ? " · best ×" + hud.bestCombo : ""}</p>
          </div>
          <div className="mt-2 h-4 overflow-hidden rounded-full border-[2.5px] border-[#14101f] bg-white">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#8ee63a] via-[#ffd93b] to-[#ff5da2] transition-[width] duration-200"
              style={{ width: comboPct + "%" }}
            />
          </div>
          <p className="mt-1.5 text-xs font-semibold text-[#4c4358]">Every 5 in a row = bonus points. A miss resets it — but never costs a life.</p>
        </div>

        <div className="sticker p-5">
          <p className="font-display text-xl font-black">Controls</p>
          <p className="mt-2 leading-7 text-[#4c4358]">
            {mode === "camera"
              ? handSeen
                ? "Hand locked ✓ — the ring follows your palm. Stars near it drift in on their own."
                : "No hand in frame — hold your palm up to the camera, or just use mouse/touch. Nothing punishes you while the hand is lost."
              : "Mouse, touch, or camera — all steer the same catcher. Switch anytime."}
          </p>
          {message && <p className="mt-2 rounded-xl bg-[#b6f09c]/60 p-3 text-sm font-semibold">{message}</p>}
          {(mode === "camera" || mode === "camera-loading" || diagnostics.error) && (
            <p className="mt-2 rounded-xl bg-[#14101f] p-3 font-mono2 text-[11px] leading-5 text-[#b6f09c]">
              camera: {diagnostics.camera} · model: {diagnostics.model}
              <br />
              detection: {diagnostics.detection}
              {diagnostics.fps > 0 ? " · " + diagnostics.fps + " fps" : ""}
              {diagnostics.error && <><br />error: {diagnostics.error}</>}
            </p>
          )}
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
          <p className="mt-3 text-sm font-semibold text-[#4c4358]">🔒 Video never leaves your device. Hand tracking runs locally with MediaPipe HandLandmarker.</p>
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

function starPathAt(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.save();
  ctx.translate(x, y);
  starPath(ctx, r);
  ctx.restore();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

# ✋ PosePlay

![CI](https://github.com/kamletanushka-cloud/poseplay/actions/workflows/ci.yml/badge.svg)

### Catch stars with your hand.

**Live demo:** https://poseplay-three.vercel.app

PosePlay is a webcam arcade game powered by **MediaPipe HandLandmarker** hand tracking.
The glowing ring follows the centre of your palm; nearby stars drift into it.
Grab falling stars, dodge bombs,
grab hearts and clocks — 60 seconds, 3 lives, 10 levels. No camera?
Mouse and touch play the exact same game, and every camera failure path
falls back gracefully instead of breaking.

## 📸 Screenshots

### The game
![PosePlay game](screenshots/s1-game.png)

### How to play
![How to play](screenshots/s2-how-to-play.png)

### High scores
![High scores](screenshots/s3-scores.png)

### About the model
![About the model](screenshots/s4-about-the-model.png)

## ✨ Features

- **Real hand tracking** — MediaPipe HandLandmarker (Tasks Vision, GPU delegate with CPU fallback), palm-centre control (wrist + knuckles), mirrored, edge-expanded mapping, adaptive smoothing (stable when still, snappy when moving), live hand-skeleton overlay and camera PiP
- **Forgiving by design** — generous catch radius, magnet pull on nearby stars/hearts/clocks, swept collision (no tunnelling), 5-second warm-up of slow stars, and missing a star only resets your combo — bombs are the only life risk
- **Effortless fallbacks** — mouse/touch always works; no-camera demo mode; visible tracking diagnostics (camera/model/detection/FPS) so failures are never silent, with exact error messages
- **Full game loop** — score, combo meter + bonus, lives, levels with banner, timer, pause/restart, game-over stats (caught / missed / accuracy / best combo)
- **Premium canvas arena** — violet-indigo gradient, parallax starfield, glowing drawn stars/bombs/hearts/clocks with trails, particle bursts, score popups, screen shake on bombs
- **Power-ups** — hearts restore lives, clocks add time
- **Persistent leaderboard** — high scores saved on-device with a visible list
- **Y2K arcade sticker design** — lime + violet, checker accents, chunky type, hard shadows; phone playable with touch

## 🗂️ Pages

- **/** — the game
- **/how-to-play** — controls and camera privacy
- **/scores** — saved high scores
- **/about-the-model** — how hand tracking works, and its honest limitations

## 🔒 Privacy

Video never leaves your device. Frames are analysed locally in the browser
and discarded. Nothing is recorded or uploaded. The MediaPipe runtime and model load
dynamically only when you choose camera mode.

## 🧪 Tested like a pro

Pure game logic (`lib/game.ts` — spawning, warm-up, magnet, swept collision,
adaptive smoothing, palm tracking, scoring, levels, lives, timer) is covered
by **23 Vitest unit tests**. **GitHub Actions CI**
runs tests and a production build on every push.

```bash
npm test
```

## 🛠️ Tech Stack

Next.js · TypeScript · Tailwind CSS · MediaPipe Tasks Vision (HandLandmarker) · Vitest · GitHub Actions

## 🚀 Run Locally

```bash
git clone https://github.com/kamletanushka-cloud/poseplay.git
cd poseplay
npm install --legacy-peer-deps
npm run dev
```

Open http://localhost:3000 — no API keys, no environment variables.
Camera mode needs a browser with webcam permission (localhost counts as secure).

## 🌱 Future Improvements

- Two-hand mode and gesture power-ups (pinch to shield)
- Pose-based full-body mode
- Sound effects and combo announcements
- Shareable score cards

---

Built by **Tanushka Kamle** — MCA student, aspiring AI engineer,
content creator & video editor.

import Link from "next/link";

const SECTIONS = [
  ["The model", "PosePlay uses MediaPipe HandLandmarker from Google's MediaPipe Tasks Vision, running entirely on your device. (An earlier version used TensorFlow.js; it proved unreliable on iPhone Safari, so it was replaced.) It detects 21 hand landmarks per frame — knuckles, joints and fingertips. The game follows the centre of your palm — the average of the wrist and four knuckle landmarks (0, 5, 9, 13, 17) — which is far steadier than a single fingertip. It is mirrored so moving right on screen feels natural, and the mapping expands past the frame edges so the catcher can reach the corners."],
  ["How a frame becomes movement", "Each camera frame is analysed locally (GPU delegate, CPU fallback). The palm position is normalised to the playfield and adaptively smoothed: stable when your hand is still, snappy when you move fast, so there is no lag. A generous catch radius, magnet pull on nearby stars, and swept collision checks make catches feel fair. If tracking drops, the ring fades with a “show your hand” hint and nothing punishes you; pointer control also works at any time."],
  ["Why it loads when you ask", "The MediaPipe runtime and hand model are a few megabytes, so they are imported dynamically only when you choose camera mode. The page, menus and mouse/touch game load instantly without it — and the production build needs no camera at all."],
  ["Limitations, honestly", "Tracking struggles in dim light, with hands partly out of frame, very fast motion, or busy backgrounds. It tracks one hand. Model download takes a few seconds on slow connections. None of this can break the game: every failure path lands in mouse/touch mode with a clear message."],
  ["Privacy by architecture", "There is no server in the loop. Frames exist only in your browser's memory while being analysed. No recording, no upload, no analytics on your video. Scores are stored in localStorage on your device."],
];

export default function AboutModel() {
  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <span className="badge bg-[#ddd0ff]">under the hood</span>
      <h1 className="font-display mt-3 text-5xl font-black sm:text-6xl">About the model 🤖</h1>
      <div className="mt-8 space-y-5">
        {SECTIONS.map(([title, body]) => (
          <section key={title} className="sticker p-6 sm:p-8">
            <h2 className="font-display text-2xl font-black">{title}</h2>
            <p className="mt-2 leading-8 text-[#4c4358]">{body}</p>
          </section>
        ))}
      </div>
      <Link href="/" className="btn-pop mt-8 inline-block bg-[#8ee63a]">▶ Try it with your hand</Link>
    </main>
  );
}

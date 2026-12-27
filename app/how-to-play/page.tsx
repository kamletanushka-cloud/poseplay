import Link from "next/link";

const CARDS = [
  ["📷 Camera mode", "Allow camera access and hold one hand up. The glowing ring follows the centre of your palm — steadier than a fingertip, and stars near the ring drift toward it. Sit facing a light source and keep your palm inside the frame. The first 5 seconds are a warm-up: only slow stars."],
  ["🖱️ Mouse / touch demo", "No camera, no problem. Move your mouse or drag your finger across the arena. Same stars, same bombs, same leaderboard. This is also the automatic fallback if camera permission is denied."],
  ["⭐ Catch stars", "Each star is 10 points, plus a combo bonus that grows every 5 catches in a row. Stars close to your ring get pulled in — you do not need pixel-perfect aim. Every 10 stars raises your level: items fall faster, spawn quicker, and bombs get more common."],
  ["💣 Dodge bombs", "Touching a bomb costs a life and resets your combo. Letting a star fall past you only resets your combo — it never costs a life. Let bombs fall — they cannot hurt you at the bottom."],
  ["💖⏰ Power-ups", "Hearts restore a life (max 5). Clocks add 5 seconds. Both give 5 bonus points. Rare — grab them when safe."],
  ["🏆 High scores", "You have 60 seconds and 3 lives. When the game ends, save your name to the leaderboard. Scores live in your browser and survive refreshes."],
];

export default function HowToPlay() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <span className="badge bg-[#b6f09c]">manual</span>
      <h1 className="font-display mt-3 text-5xl font-black sm:text-6xl">How to play</h1>
      <div className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        {CARDS.map(([title, body]) => (
          <article key={title} className="sticker p-6">
            <h2 className="font-display text-2xl font-black">{title}</h2>
            <p className="mt-2 leading-7 text-[#4c4358]">{body}</p>
          </article>
        ))}
      </div>
      <section className="sticker mt-6 bg-[#ddd0ff] p-6 sm:p-8">
        <h2 className="font-display text-3xl font-black">🔒 Camera privacy</h2>
        <p className="mt-3 max-w-3xl leading-8">
          Your video never leaves this device. Hand tracking runs locally in your browser with MediaPipe HandLandmarker —
          frames are analysed on your machine and discarded. Nothing is recorded, uploaded, or shared.
          Turn the camera off anytime with the “Camera off” button, and the game continues with mouse or touch.
        </p>
        <Link href="/" className="btn-pop mt-5 inline-block bg-[#8ee63a]">▶ Play now</Link>
      </section>
    </main>
  );
}

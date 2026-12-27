import Game from "../components/Game";

export default function Home() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="badge bg-[#ddd0ff]">TensorFlow.js · hand tracking · arcade</span>
          <h1 className="font-display mt-3 text-5xl font-black leading-none sm:text-7xl">
            Catch stars<br />with your <span className="text-[#7c3aed]">hand.</span> ✋⭐
          </h1>
          <p className="mt-4 max-w-xl text-lg font-semibold leading-8 text-[#4c4358]">
            Your webcam becomes the controller. The glowing ring follows your palm and nearby stars drift into it.
            Grab every star, dodge every bomb. No camera? Mouse and touch play the exact same game.
          </p>
        </div>
        <div className="badge rotate-3 bg-[#8ee63a] text-base">60 seconds · 3 lives · 10 levels</div>
      </div>
      <div className="mt-8">
        <Game />
      </div>
    </main>
  );
}

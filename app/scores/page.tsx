"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { clearScores, loadScores, type ScoreEntry } from "../../lib/store";

export default function ScoresPage() {
  const [scores, setScores] = useState<ScoreEntry[]>([]);
  useEffect(() => { setScores(loadScores()); }, []);

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <span className="badge bg-[#ff5da2] text-white">leaderboard</span>
      <h1 className="font-display mt-3 text-5xl font-black sm:text-6xl">High scores 🏆</h1>
      <p className="mt-4 text-lg font-semibold leading-8 text-[#4c4358]">
        Saved on this device, newest champions first. Beat your own record, then beat your friends on the same screen.
      </p>
      <section className="sticker mt-8 p-6 sm:p-8">
        {scores.length === 0 ? (
          <div className="text-center">
            <p className="font-display text-3xl font-black">No scores yet ⭐</p>
            <p className="mt-2 font-semibold text-[#4c4358]">Finish a 60-second game and your name lands here.</p>
            <Link href="/" className="btn-pop mt-5 inline-block bg-[#8ee63a]">▶ Play first game</Link>
          </div>
        ) : (
          <>
            <ol className="space-y-3">
              {scores.map((s, i) => (
                <li key={s.id} className={"flex flex-wrap items-center justify-between gap-3 rounded-2xl border-[3px] border-[#14101f] px-4 py-3 " + (i === 0 ? "bg-[#fff3b0]" : "bg-white")}>
                  <span className="font-display text-xl font-black">
                    {["🥇", "🥈", "🥉"][i] ?? (i + 1) + "."} {s.name}
                  </span>
                  <span className="font-mono2 text-sm font-semibold text-[#4c4358]">
                    Level {s.level} · {s.caught} stars · {s.mode} · {s.at}
                  </span>
                  <span className="badge bg-[#b6f09c]">{s.score}</span>
                </li>
              ))}
            </ol>
            <button
              onClick={() => { clearScores(); setScores([]); }}
              className="btn-pop mt-6 bg-white"
            >
              Clear all scores
            </button>
          </>
        )}
      </section>
    </main>
  );
}

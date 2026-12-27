"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "▶ Play" },
  { href: "/how-to-play", label: "How to play" },
  { href: "/scores", label: "High scores" },
  { href: "/about-the-model", label: "About the model" },
];

export default function Nav() {
  const pathname = usePathname();
  return (
    <header>
      <div className="checker h-4 w-full" aria-hidden />
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2">
          <span className="badge bg-[#8ee63a] text-lg">✋</span>
          <span className="font-display text-3xl font-black tracking-tight">
            Pose<span className="text-[#7c3aed]">Play</span>
          </span>
          <span className="badge hidden bg-[#ff5da2] text-xs text-white sm:inline-block">webcam arcade</span>
        </Link>
        <nav className="flex flex-wrap gap-2">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={
                "rounded-full border-[2.5px] border-[#14101f] px-4 py-2 text-sm font-extrabold transition " +
                (pathname === l.href
                  ? "bg-[#14101f] text-[#b6f09c] shadow-[3px_3px_0_#7c3aed]"
                  : "bg-white shadow-[3px_3px_0_#14101f] hover:bg-[#b6f09c]")
              }
            >
              {l.label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}

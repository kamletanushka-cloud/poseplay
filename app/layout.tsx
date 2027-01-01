import type { Metadata } from "next";
import { Fraunces, Manrope, Space_Mono } from "next/font/google";
import Nav from "../components/Nav";
import "./globals.css";

const display = Fraunces({
  variable: "--font-display",
  subsets: ["latin"],
});

const body = Manrope({
  variable: "--font-body",
  subsets: ["latin"],
});

const mono = Space_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  weight: ["400", "700"],
});

export const metadata: Metadata = {
  title: "PosePlay — Catch stars with your hand",
  description:
    "A webcam arcade game powered by MediaPipe hand tracking. Catch falling stars, dodge bombs, chase high scores — or play with mouse/touch.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${display.variable} ${body.variable} ${mono.variable}`}>
        <Nav />
        {children}
        <footer className="border-t-2 border-[var(--ink)] bg-[var(--paper)]">
          <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-2 px-5 py-6 text-sm font-semibold sm:flex-row sm:items-center">
            <span>PosePlay — a hand-tracking arcade experiment.</span>
            <span className="font-mono2 text-xs uppercase tracking-widest">
              Built by Tanushka Kamle
            </span>
          </div>
        </footer>
      </body>
    </html>
  );
}

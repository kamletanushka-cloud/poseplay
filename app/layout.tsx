import type { Metadata } from "next";
import { Baloo_2, IBM_Plex_Mono, Nunito } from "next/font/google";
import Nav from "../components/Nav";
import "./globals.css";

const baloo = Baloo_2({ subsets: ["latin"], variable: "--font-display", weight: ["600", "700", "800"] });
const nunito = Nunito({ subsets: ["latin"], variable: "--font-body" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "600"], variable: "--font-mono" });

export const metadata: Metadata = {
  title: "PosePlay — Catch stars with your hand",
  description: "A webcam arcade game powered by TensorFlow.js hand tracking. Catch falling stars, dodge bombs — or play with mouse and touch. Video never leaves your device.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={baloo.variable + " " + nunito.variable + " " + mono.variable}>
        <Nav />
        {children}
        <footer className="mx-auto max-w-6xl px-4 pb-10 pt-6 sm:px-6">
          <div className="checker h-4 w-full rounded" aria-hidden />
          <div className="mt-4 flex flex-wrap justify-between gap-3 text-sm font-semibold text-[#4c4358]">
            <p>Camera video is processed on your device only — nothing is uploaded, ever.</p>
            <p className="font-mono2 uppercase tracking-widest">Built by Tanushka Kamle</p>
          </div>
        </footer>
      </body>
    </html>
  );
}

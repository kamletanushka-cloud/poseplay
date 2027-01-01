import type { Metadata } from "next";
import { Fraunces, IBM_Plex_Mono, Manrope } from "next/font/google";
import Nav from "../components/Nav";
import "./globals.css";

const fraunces = Fraunces({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-baloo" });
const manrope = Manrope({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-nunito" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-mono" });

export const metadata: Metadata = {
  title: "PosePlay — Catch stars with your hand",
  description: "A webcam arcade game powered by on-device hand tracking.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={fraunces.variable + " " + manrope.variable + " " + mono.variable}>
        <Nav />
        {children}
        <footer className="mx-auto max-w-6xl px-5 pb-10 pt-4 sm:px-8">
          <div className="checker h-4 w-full rounded-full opacity-70" />
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm font-semibold">
            <p>Camera video is processed on your device. Nothing is uploaded.</p>
            <p className="font-mono2 uppercase tracking-widest">PosePlay · Hand tracking arcade</p>
          </div>
        </footer>
      </body>
    </html>
  );
}

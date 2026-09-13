import type { Metadata } from "next";
import { Inter, Orbitron, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import Navbar from "@/components/layout/Navbar";
import SpaceBackground from "@/components/layout/SpaceBackground";
import LuffyMissionCompanion from "@/components/companion/LuffyMissionCompanion";
import { MissionRunProvider } from "@/hooks/MissionRunProvider";
import { PRODUCT } from "@/lib/brand";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const orbitron = Orbitron({ subsets: ["latin"], variable: "--font-orbitron" });
const jetbrains = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono" });

export const metadata: Metadata = {
  title: {
    default: `${PRODUCT.name} — ${PRODUCT.tagline}`,
    template: `%s · ${PRODUCT.name}`,
  },
  description: PRODUCT.description,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body
        className={`${inter.variable} ${orbitron.variable} ${jetbrains.variable} font-sans antialiased bg-void`}
        suppressHydrationWarning
      >
        {/* One run, one companion, mounted above every route. */}
        <MissionRunProvider>
          <SpaceBackground />
          <Navbar />
          <main className="pt-16 min-h-screen">{children}</main>
          <LuffyMissionCompanion />
        </MissionRunProvider>
      </body>
    </html>
  );
}

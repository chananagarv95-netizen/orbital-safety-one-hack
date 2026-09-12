"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Crosshair, Radar, BookOpen, Menu, X, Shield } from "lucide-react";
import OptiTrackLogo from "@/components/brand/OptiTrackLogo";

const navLinks = [
  { href: "/", icon: <Radar size={15} />, text: "Mission" },
  { href: "/dashboard", icon: <Crosshair size={15} />, text: "Mission Control" },
  { href: "/research", icon: <BookOpen size={15} />, text: "Methodology" },
  { href: "/mission-control", icon: <Shield size={15} />, text: "Orbital Safety" },
];

export default function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();

  if (pathname === "/") return null;

  return (
    <nav className="fixed top-0 left-0 w-full z-50 glass-panel border-b-0 border-t-0 border-l-0 border-r-0 border-b-[1px] border-[rgba(0,212,255,0.1)]">
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          <Link
            href="/"
            className="flex items-center gap-2.5"
            onClick={() => setMobileOpen(false)}
          >
            <OptiTrackLogo height={34} priority />
            <span className="font-orbitron font-bold text-lg tracking-[0.12em] text-star-white">
              OPTI<span className="text-plasma-blue">TRACK</span>
            </span>
            <span className="hidden sm:inline text-[10px] font-mono tracking-[0.16em] text-star-white/35 border-l border-white/10 pl-2.5">
              SIH26169
            </span>
          </Link>

          <div className="hidden lg:block">
            <div className="flex space-x-1">
              {navLinks.map((link) => (
                <NavLink
                  key={link.href}
                  href={link.href}
                  icon={link.icon}
                  text={link.text}
                  active={pathname === link.href}
                />
              ))}
            </div>
          </div>

          <button
            className="lg:hidden p-2 rounded-lg text-star-white/80 hover:text-plasma-blue hover:bg-white/5 transition-colors"
            onClick={() => setMobileOpen(!mobileOpen)}
            aria-label="Toggle navigation menu"
          >
            {mobileOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="lg:hidden border-t border-white/5 bg-space-dark/95 backdrop-blur-xl">
          <div className="px-4 py-3 space-y-1">
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-colors ${
                  pathname === link.href
                    ? "text-plasma-blue bg-plasma-blue/10 border border-plasma-blue/20"
                    : "text-star-white/80 hover:text-plasma-blue hover:bg-white/5"
                }`}
              >
                {link.icon}
                {link.text}
              </Link>
            ))}
          </div>
        </div>
      )}
    </nav>
  );
}

function NavLink({
  href,
  icon,
  text,
  active,
}: {
  href: string;
  icon: React.ReactNode;
  text: string;
  active: boolean;
}) {
  return (
    <Link
      href={href}
      className={`flex items-center gap-1.5 px-3.5 py-2 rounded-md text-sm font-medium transition-colors ${
        active
          ? "text-plasma-blue bg-plasma-blue/10"
          : "text-star-white/75 hover:text-plasma-blue hover:bg-space-deep/50"
      }`}
    >
      {icon}
      {text}
    </Link>
  );
}

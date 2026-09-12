"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Globe2, Activity, Radar, BookOpen, Menu, X } from "lucide-react";
import Wordmark from "@/components/brand/Wordmark";
import BackendStatusPill from "@/components/layout/BackendStatusPill";
import { ROUTES } from "@/lib/brand";

const ICONS: Record<string, React.ReactNode> = {
  "/": <Globe2 size={15} />,
  "/dashboard": <Activity size={15} />,
  "/mission-control": <Radar size={15} />,
  "/methodology": <BookOpen size={15} />,
};

export default function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();

  return (
    <nav className="fixed top-0 left-0 w-full z-50 border-b border-white/[0.07] bg-void/80 backdrop-blur-xl">
      <div className="max-w-[1720px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          <Link href="/" className="flex items-center" onClick={() => setMobileOpen(false)}>
            <Wordmark size={28} />
          </Link>

          <div className="hidden lg:flex items-center gap-1">
            {ROUTES.map((r) => (
              <NavLink
                key={r.href}
                href={r.href}
                icon={ICONS[r.href]}
                label={r.label}
                active={pathname === r.href}
              />
            ))}
          </div>

          <div className="flex items-center gap-3">
            <BackendStatusPill />
            <button
              className="lg:hidden p-2 rounded-lg text-star-white/80 hover:text-orbit-cyan hover:bg-white/5 transition-colors"
              onClick={() => setMobileOpen(!mobileOpen)}
              aria-label="Toggle navigation menu"
            >
              {mobileOpen ? <X size={22} /> : <Menu size={22} />}
            </button>
          </div>
        </div>
      </div>

      {mobileOpen && (
        <div className="lg:hidden border-t border-white/5 bg-void/95 backdrop-blur-xl">
          <div className="px-4 py-3 space-y-1">
            {ROUTES.map((r) => (
              <Link
                key={r.href}
                href={r.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 px-4 py-3 rounded-lg text-sm transition-colors ${
                  pathname === r.href
                    ? "text-orbit-cyan bg-orbit-cyan/10 border border-orbit-cyan/20"
                    : "text-star-white/80 hover:text-orbit-cyan hover:bg-white/5"
                }`}
              >
                {ICONS[r.href]}
                <span className="flex flex-col">
                  <span className="font-medium">{r.label}</span>
                  <span className="text-[10px] font-mono text-star-white/35">{r.blurb}</span>
                </span>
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
  label,
  active,
}: {
  href: string;
  icon: React.ReactNode;
  label: string;
  active: boolean;
}) {
  return (
    <Link
      href={href}
      className={`relative flex items-center gap-1.5 px-3.5 py-2 rounded-md text-sm transition-colors ${
        active
          ? "text-orbit-cyan"
          : "text-star-white/65 hover:text-star-white hover:bg-white/[0.04]"
      }`}
    >
      {icon}
      {label}
      {active && (
        <span className="absolute inset-x-3 -bottom-[9px] h-px bg-orbit-cyan shadow-[0_0_8px_rgba(53,224,255,0.8)]" />
      )}
    </Link>
  );
}

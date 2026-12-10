"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ClipboardCheck, FileText, QrCode, ShieldCheck } from "lucide-react";

export function Navbar({ plantName }: { plantName?: string }) {
  const pathname = usePathname();

  const links = [
    { href: "/", label: "Tablero", icon: ClipboardCheck },
    { href: "/qr", label: "Carteles QR", icon: QrCode },
    { href: "/auditoria", label: "Auditoría PDF", icon: FileText },
  ];

  return (
    <header className="no-print sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <Link href="/" className="flex items-center gap-2 font-semibold text-slate-900">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <span className="text-lg tracking-tight">Delta</span>
          </Link>
          {plantName && (
            <span className="hidden border-l border-slate-200 pl-3 text-sm text-slate-500 md:inline">
              {plantName}
            </span>
          )}
        </div>

        <nav className="flex items-center gap-1 sm:gap-2">
          {links.map(({ href, label, icon: Icon }) => {
            const active = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
                  active
                    ? "bg-emerald-50 text-emerald-700"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <Icon className="h-4 w-4" />
                <span className="hidden sm:inline">{label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ClipboardCheck, FileSignature, FileText, FlaskConical, ListTodo, LogOut, QrCode, Settings, ShieldCheck } from "lucide-react";
import { usePlant } from "@/components/PlantProvider";

export function Navbar() {
  const pathname = usePathname();
  const { plants, plant, selectPlant, userEmail, signOut, mustChangePassword } = usePlant();

  const links = [
    { href: "/", label: "Tablero", icon: ClipboardCheck },
    { href: "/pendientes", label: "Qué falta", icon: ListTodo },
    { href: "/informe", label: "Informe DT", icon: FileSignature },
    { href: "/especificaciones", label: "COAs", icon: FlaskConical },
    { href: "/auditoria", label: "Carpeta", icon: FileText },
    { href: "/qr", label: "QR", icon: QrCode },
    { href: "/configuracion", label: "Ajustes", icon: Settings },
  ];

  return (
    <header className="no-print sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Link href="/" className="flex items-center gap-2 font-semibold text-slate-900">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <span className="text-lg tracking-tight">Delta</span>
          </Link>
          {plants.length > 1 ? (
            <select
              aria-label="Planta"
              value={plant?.slug ?? ""}
              onChange={(e) => selectPlant(e.target.value)}
              className="max-w-[12rem] truncate rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm text-slate-700"
            >
              {plants.map((p) => (
                <option key={p.id} value={p.slug}>
                  {p.name}
                </option>
              ))}
            </select>
          ) : (
            plant && (
              <span className="hidden border-l border-slate-200 pl-3 text-sm text-slate-500 md:inline">
                {plant.name}
              </span>
            )
          )}
        </div>

        <nav className="flex items-center gap-1 sm:gap-2">
          {links.map(({ href, label, icon: Icon }) => {
            const active = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                title={label}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
                  active
                    ? "bg-emerald-50 text-emerald-700"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <Icon className="h-4 w-4" />
                <span className="hidden md:inline">{label}</span>
              </Link>
            );
          })}
          <button
            onClick={signOut}
            title={userEmail ? `Salir (${userEmail})` : "Salir"}
            className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <LogOut className="h-4 w-4" />
            <span className="hidden lg:inline">Salir</span>
          </button>
        </nav>
      </div>
      {mustChangePassword && pathname !== "/cuenta" && (
        <Link href="/cuenta" className="block bg-amber-50 px-4 py-2 text-center text-sm text-amber-900 hover:bg-amber-100">
          Estás usando una contraseña temporal. <span className="font-semibold underline">Cambiala acá</span>.
        </Link>
      )}
    </header>
  );
}

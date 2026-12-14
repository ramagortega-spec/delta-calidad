"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, Boxes, ClipboardCheck, FileImage, FileSignature, FileText, FlaskConical, ListTodo, LogOut, MessageSquare, QrCode, Settings, ShieldCheck, UserRound } from "lucide-react";
import { usePlant } from "@/components/PlantProvider";
import { acceso } from "@/lib/plan-acceso";
import { FormComentario } from "@/components/FormComentario";
import { ListChecks, ShieldAlert } from "lucide-react";

const fechaCorta = (iso: string) =>
  new Date(iso).toLocaleDateString("es-AR", { day: "numeric", month: "long", timeZone: "America/Argentina/Buenos_Aires" });

/** Franja con el estado del plan de la planta elegida (prueba, días de gracia, solo lectura, pago). */
function AvisoPlan() {
  const pathname = usePathname();
  const { plant, canWrite } = usePlant();
  if (!plant || pathname === "/plan") return null;
  const estado = plant.plan_estado;
  const a = acceso(plant);
  let texto: string | null = null;
  let urgente = false;
  if (a.soloLectura) {
    texto = "Terminó la prueba gratis: Grapalia está en solo lectura. Podés ver y exportar todo; para volver a cargar registros, contratá el plan.";
    urgente = true;
  } else if (a.enGracia && a.graciaHasta) {
    texto = `Tu prueba gratis terminó. Podés seguir cargando hasta el ${fechaCorta(a.graciaHasta)}; después Grapalia queda en solo lectura si no contratás el plan.`;
    urgente = true;
  } else if (estado === "prueba" && plant.prueba_hasta) {
    const dias = Math.ceil((new Date(plant.prueba_hasta).getTime() - Date.now()) / 86400_000);
    texto = `Prueba gratis: ${dias <= 1 ? "queda 1 día" : `quedan ${dias} días`}.`;
  } else if (estado === "pendiente") texto = "Falta confirmar el pago del plan en Mercado Pago.";
  else if (estado === "pausada") texto = "El cobro del plan está pausado en Mercado Pago.";
  else if (estado === "cancelada") texto = "El plan de esta planta está cancelado.";
  if (!texto) return null;
  const clase = urgente
    ? "block bg-amber-50 px-4 py-2 text-center text-sm text-amber-900"
    : "block bg-sky-50 px-4 py-2 text-center text-sm text-sky-900";
  return canWrite ? (
    <Link href="/plan" className={`${clase} ${urgente ? "hover:bg-amber-100" : "hover:bg-sky-100"}`}>
      {texto} <span className="font-semibold underline">Ver plan</span>
    </Link>
  ) : (
    <p className={clase}>{texto}</p>
  );
}

export function Navbar() {
  const pathname = usePathname();
  const { plants, plant, selectPlant, userEmail, signOut, mustChangePassword } = usePlant();
  const [comentando, setComentando] = useState(false);

  const links = [
    { href: "/", label: "Tablero", icon: ClipboardCheck },
    { href: "/pendientes", label: "Qué falta", icon: ListTodo },
    { href: "/informe", label: "Informe DT", icon: FileSignature },
    { href: "/especificaciones", label: "COAs", icon: FlaskConical },
    { href: "/trazabilidad", label: "Lotes", icon: Boxes },
    { href: "/haccp", label: "HACCP", icon: ShieldAlert },
    { href: "/autoinspeccion", label: "Autoinspección", icon: ListChecks },
    { href: "/auditoria", label: "Carpeta", icon: FileText },
    { href: "/papel", label: "Papel", icon: FileImage },
    { href: "/poe", label: "POE", icon: BookOpen },
    { href: "/qr", label: "QR", icon: QrCode },
    { href: "/configuracion", label: "Ajustes", icon: Settings },
  ];

  // Título de la pestaña del navegador según la sección ("Qué falta · Delta").
  useEffect(() => {
    const extra: Record<string, string> = { "/cuenta": "Mi cuenta", "/plan": "Plan", "/comentarios": "Comentarios" };
    const seccion = links.find((l) => l.href === pathname)?.label ?? extra[pathname];
    document.title = seccion ? `${seccion} · Grapalia` : "Grapalia";
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  return (
    <header className="no-print sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Link href="/" aria-label="Grapalia, ir al tablero" className="flex items-center gap-2 font-semibold text-slate-900">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white" aria-hidden="true">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <span className="text-lg tracking-tight">Grapalia</span>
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

        <nav aria-label="Secciones del panel" className="-mx-1 flex max-w-full items-center gap-1 overflow-x-auto px-1 sm:gap-2">
          {links.map(({ href, label, icon: Icon }) => {
            const active = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                title={label}
                aria-label={label}
                aria-current={active ? "page" : undefined}
                className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
                  active
                    ? "bg-emerald-50 text-emerald-700"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span className="hidden md:inline">{label}</span>
              </Link>
            );
          })}
          <button
            onClick={() => setComentando(true)}
            title="Mandar un comentario"
            aria-label="Mandar un comentario"
            className="flex shrink-0 items-center rounded-lg px-3 py-2 text-sm font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <MessageSquare className="h-4 w-4" aria-hidden="true" />
          </button>
          <Link
            href="/cuenta"
            title={userEmail ? `Mi cuenta (${userEmail})` : "Mi cuenta"}
            aria-label="Mi cuenta"
            aria-current={pathname === "/cuenta" ? "page" : undefined}
            className={`flex shrink-0 items-center rounded-lg px-3 py-2 text-sm font-medium ${
              pathname === "/cuenta" ? "bg-emerald-50 text-emerald-700" : "text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            <UserRound className="h-4 w-4" aria-hidden="true" />
          </Link>
          <button
            onClick={signOut}
            title={userEmail ? `Salir (${userEmail})` : "Salir"}
            aria-label="Salir"
            className="flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span className="hidden lg:inline">Salir</span>
          </button>
        </nav>
      </div>
      <AvisoPlan />
      {comentando && <FormComentario destino={{ plantId: plant?.id }} onClose={() => setComentando(false)} />}
      {mustChangePassword && pathname !== "/cuenta" && (
        <Link href="/cuenta" className="block bg-amber-50 px-4 py-2 text-center text-sm text-amber-900 hover:bg-amber-100">
          Estás usando una contraseña temporal. <span className="font-semibold underline">Cambiala acá</span>.
        </Link>
      )}
    </header>
  );
}

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, Boxes, ClipboardCheck, FileImage, FileSignature, FileText, FlaskConical, ListChecks, ListTodo, LogOut, Menu, MessageSquare, QrCode, Settings, ShieldAlert, UserRound, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { LogoGrapalia } from "@/components/Logo";
import { usePlant } from "@/components/PlantProvider";
import { acceso } from "@/lib/plan-acceso";
import { FormComentario } from "@/components/FormComentario";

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

interface Enlace {
  href: string;
  label: string;
  icon: LucideIcon;
}

// Menú agrupado por para qué se usa cada sección, de lo diario a lo que se toca de vez en cuando.
const GRUPOS: { titulo: string; links: Enlace[] }[] = [
  {
    titulo: "Día a día",
    links: [
      { href: "/", label: "Tablero", icon: ClipboardCheck },
      { href: "/pendientes", label: "Pendientes", icon: ListTodo },
      { href: "/informe", label: "Informe DT", icon: FileSignature },
    ],
  },
  {
    titulo: "Registros",
    links: [
      { href: "/especificaciones", label: "Especificaciones y COAs", icon: FlaskConical },
      { href: "/trazabilidad", label: "Lotes", icon: Boxes },
      { href: "/papel", label: "Planillas en papel", icon: FileImage },
    ],
  },
  {
    titulo: "Sistema de calidad",
    links: [
      { href: "/haccp", label: "HACCP", icon: ShieldAlert },
      { href: "/autoinspeccion", label: "Autoinspección BPM", icon: ListChecks },
      { href: "/poe", label: "Procedimientos (POE)", icon: BookOpen },
    ],
  },
  {
    titulo: "Inspección",
    links: [
      { href: "/auditoria", label: "Carpeta de auditoría", icon: FileText },
      { href: "/qr", label: "Códigos QR", icon: QrCode },
    ],
  },
];

const TODOS: Enlace[] = [...GRUPOS.flatMap((g) => g.links), { href: "/configuracion", label: "Ajustes", icon: Settings }];

function claseEnlace(activo: boolean) {
  return `flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
    activo ? "bg-emerald-50 text-emerald-800" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
  }`;
}

/**
 * Menú del panel: barra lateral fija en computadora y, en el celular, una barra arriba con un
 * botón que abre el mismo menú como panel deslizable. Reemplaza la fila de pestañas con scroll.
 */
export function Navbar() {
  const pathname = usePathname();
  const { plants, plant, selectPlant, userEmail, signOut, mustChangePassword } = usePlant();
  const [comentando, setComentando] = useState(false);
  const [abierto, setAbierto] = useState(false);

  // Título de la pestaña del navegador según la sección ("Pendientes · Grapalia").
  useEffect(() => {
    const extra: Record<string, string> = { "/cuenta": "Mi cuenta", "/plan": "Plan", "/comentarios": "Comentarios" };
    const seccion = TODOS.find((l) => l.href === pathname)?.label ?? extra[pathname];
    document.title = seccion ? `${seccion} · Grapalia` : "Grapalia";
  }, [pathname]);

  // Al cambiar de sección se cierra el menú del celular.
  useEffect(() => setAbierto(false), [pathname]);

  // Escape cierra el menú del celular.
  useEffect(() => {
    if (!abierto) return;
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && setAbierto(false);
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [abierto]);

  const selector =
    plants.length > 1 ? (
      <select
        aria-label="Planta"
        value={plant?.slug ?? ""}
        onChange={(e) => selectPlant(e.target.value)}
        title={plant?.name}
        className="w-full truncate rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm text-slate-700"
      >
        {plants.map((p) => (
          <option key={p.id} value={p.slug}>
            {p.name}
          </option>
        ))}
      </select>
    ) : plant ? (
      <p className="break-words px-1 text-sm leading-snug text-slate-500">{plant.name}</p>
    ) : null;

  const menu = (
    <div className="flex h-full flex-col">
      <div className="space-y-3 px-4 pb-3 pt-4">
        <Link href="/" aria-label="Grapalia, ir al tablero" className="inline-flex rounded-lg">
          <LogoGrapalia />
        </Link>
        {selector}
      </div>
      <nav aria-label="Secciones del panel" className="flex-1 space-y-4 overflow-y-auto px-3 py-2">
        {GRUPOS.map((g) => (
          <div key={g.titulo}>
            <p className="mb-1 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{g.titulo}</p>
            <ul className="space-y-0.5">
              {g.links.map(({ href, label, icon: Icon }) => {
                const activo = pathname === href;
                return (
                  <li key={href}>
                    <Link href={href} aria-current={activo ? "page" : undefined} className={claseEnlace(activo)}>
                      <Icon className={`h-4 w-4 shrink-0 ${activo ? "text-emerald-700" : "text-slate-400"}`} aria-hidden="true" />
                      {label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="space-y-0.5 border-t border-slate-200 px-3 py-3">
        <Link href="/configuracion" aria-current={pathname === "/configuracion" ? "page" : undefined} className={claseEnlace(pathname === "/configuracion")}>
          <Settings className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" /> Ajustes
        </Link>
        <button onClick={() => setComentando(true)} className={`${claseEnlace(false)} w-full`}>
          <MessageSquare className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" /> Mandar un comentario
        </button>
        <Link
          href="/cuenta"
          title={userEmail ?? undefined}
          aria-current={pathname === "/cuenta" ? "page" : undefined}
          className={claseEnlace(pathname === "/cuenta")}
        >
          <UserRound className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
          <span className="min-w-0 truncate">Mi cuenta</span>
        </Link>
        <button onClick={signOut} title={userEmail ? `Salir (${userEmail})` : "Salir"} className={`${claseEnlace(false)} w-full`}>
          <LogOut className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" /> Salir
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Computadora: barra lateral fija. El contenido se corre con lg:pl-64 (ver (panel)/layout.tsx). */}
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-slate-200 bg-white lg:block">{menu}</aside>

      {/* Celular y tablet: barra arriba con el botón del menú. */}
      <header className="no-print sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur lg:hidden">
        <div className="flex items-center justify-between gap-3 px-4 py-2.5">
          <Link href="/" aria-label="Grapalia, ir al tablero" className="flex min-w-0 items-center gap-3">
            <LogoGrapalia tamano="sm" />
            {plant && <span className="hidden truncate border-l border-slate-200 pl-3 text-sm text-slate-500 sm:inline">{plant.name}</span>}
          </Link>
          <button
            onClick={() => setAbierto(true)}
            aria-label="Abrir el menú"
            aria-expanded={abierto}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Menu className="h-4 w-4" aria-hidden="true" /> Menú
          </button>
        </div>
      </header>

      {abierto && (
        <div className="no-print fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menú">
          <button className="absolute inset-0 bg-slate-900/40" aria-label="Cerrar el menú" onClick={() => setAbierto(false)} />
          <div className="absolute inset-y-0 left-0 w-72 max-w-[85vw] bg-white shadow-xl">
            <button
              onClick={() => setAbierto(false)}
              aria-label="Cerrar el menú"
              className="absolute right-3 top-3 rounded-lg p-2 text-slate-500 hover:bg-slate-100"
            >
              <X className="h-5 w-5" />
            </button>
            {menu}
          </div>
        </div>
      )}

      <div className="no-print">
        <AvisoPlan />
        {mustChangePassword && pathname !== "/cuenta" && (
          <Link href="/cuenta" className="block bg-amber-50 px-4 py-2 text-center text-sm text-amber-900 hover:bg-amber-100">
            Estás usando una contraseña temporal. <span className="font-semibold underline">Cambiala acá</span>.
          </Link>
        )}
      </div>
      {comentando && <FormComentario destino={{ plantId: plant?.id }} onClose={() => setComentando(false)} />}
    </>
  );
}

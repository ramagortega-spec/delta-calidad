"use client";

// Plan de la planta: estado de la prueba o de la suscripción y pago mensual con Mercado Pago.
import { useCallback, useEffect, useState } from "react";
import { CreditCard } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { usePlant } from "@/components/PlantProvider";
import { acceso, DIAS_GRACIA } from "@/lib/plan-acceso";

interface Plan {
  estado: string;
  pruebaHasta: string | null;
  tieneSuscripcion: boolean;
  proximoPago: string | null;
  precioUsd: number;
  precioArs: number | null;
  cobroConfigurado: boolean;
}

const ESTADO: Record<string, string> = {
  manual: "Alta manual (sin cobro automático)",
  prueba: "Prueba gratis",
  pendiente: "Esperando el pago en Mercado Pago",
  activa: "Plan activo",
  pausada: "Cobro pausado",
  cancelada: "Plan cancelado",
};

const fecha = (s: string) =>
  new Date(s).toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Argentina/Buenos_Aires" });

export default function PlanPage() {
  const { plant, canWrite, userEmail } = usePlant();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [payerEmail, setPayerEmail] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    if (!plant) return;
    const res = await fetch(`/api/suscripcion?plantId=${plant.id}`).catch(() => null);
    const data = res ? await res.json().catch(() => null) : null;
    if (!res?.ok) return setError(data?.error ?? "No se pudo leer el plan.");
    setPlan(data);
  }, [plant]);

  useEffect(() => {
    cargar();
  }, [cargar]);
  useEffect(() => {
    if (userEmail && !payerEmail) setPayerEmail(userEmail);
  }, [userEmail, payerEmail]);

  const pagar = async () => {
    if (!plant) return;
    setEnviando(true);
    setError(null);
    const res = await fetch("/api/suscripcion", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plantId: plant.id, payerEmail }),
    }).catch(() => null);
    const data = res ? await res.json().catch(() => null) : null;
    if (!res?.ok || !data?.url) {
      setError(data?.error ?? "No se pudo iniciar el pago.");
      setEnviando(false);
      return;
    }
    window.location.href = data.url;
  };

  const acc = plan ? acceso({ plan_estado: plan.estado, prueba_hasta: plan.pruebaHasta }) : null;
  const puedePagar = plan && plan.cobroConfigurado && canWrite && plan.estado !== "activa";

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />
      <main className="mx-auto max-w-md px-4 py-8">
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="mb-4 flex items-center gap-2">
            <CreditCard className="h-5 w-5 text-slate-500" />
            <h1 className="text-lg font-semibold text-slate-900">Plan de {plant?.name ?? "la planta"}</h1>
          </div>
          {!plan && !error && <p className="text-sm text-slate-500">Cargando...</p>}
          {plan && (
            <div className="space-y-3 text-sm text-slate-700">
              <p>
                <span className="font-medium">Estado:</span> {ESTADO[plan.estado] ?? plan.estado}
                {plan.estado === "prueba" && plan.pruebaHasta && ` hasta el ${fecha(plan.pruebaHasta)}`}
              </p>
              {acc?.soloLectura && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
                  Grapalia está en solo lectura desde el {fecha(acc.graciaHasta!)}: podés ver, exportar y emitir documentos,
                  pero no cargar registros. Al contratar el plan se vuelve a cargar enseguida, con todo tu historial.
                </p>
              )}
              {acc?.enGracia && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
                  La prueba terminó. Podés seguir cargando hasta el {fecha(acc.graciaHasta!)}; si para entonces no
                  contrataste el plan, Grapalia queda en solo lectura (vas a poder ver y exportar todo).
                </p>
              )}
              {plan.estado === "prueba" && acc && !acc.enGracia && !acc.soloLectura && acc.graciaHasta && (
                <p className="text-slate-500">
                  Al terminar la prueba tenés {DIAS_GRACIA} días más para contratar sin dejar de cargar.
                </p>
              )}
              {plan.proximoPago && plan.estado === "activa" && <p>Próximo cobro: {fecha(plan.proximoPago)}.</p>}
              <p>
                Precio: USD {plan.precioUsd} por planta por mes, operarios ilimitados.
                {plan.precioArs !== null &&
                  ` Se cobra en pesos: $ ${plan.precioArs.toLocaleString("es-AR")} por mes con Mercado Pago.`}
              </p>
              {puedePagar && (
                <div className="space-y-2 rounded-lg border border-slate-200 p-3">
                  <label className="block">
                    <span className="font-medium">Email de tu cuenta de Mercado Pago</span>
                    <input
                      type="email"
                      value={payerEmail}
                      onChange={(e) => setPayerEmail(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
                    />
                  </label>
                  <p className="text-xs text-slate-500">
                    Tiene que ser el mismo email con el que entrás a Mercado Pago. Podés cancelar cuando quieras desde
                    Mercado Pago.
                  </p>
                  <button
                    onClick={pagar}
                    disabled={enviando}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
                  >
                    {enviando ? "Abriendo Mercado Pago..." : "Pagar con Mercado Pago"}
                  </button>
                </div>
              )}
              {plan && !plan.cobroConfigurado && plan.estado !== "activa" && (
                <p className="rounded-lg bg-slate-50 p-3 text-slate-600">
                  El pago en línea todavía no está habilitado. Escribinos para activar el plan.
                </p>
              )}
              {!canWrite && <p className="text-slate-500">Solo el DT o el dueño pueden gestionar el pago.</p>}
            </div>
          )}
          {error && <p className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        </div>
      </main>
    </div>
  );
}

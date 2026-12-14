// Vista pública de solo lectura para el inspector o auditor (link de inspección).
// Se valida el token en el servidor: si venció o fue revocado, no muestra nada de la planta.
// Muestra los registros del período del link tal como estaban al crearlo; cada apertura queda
// registrada. No tiene enlaces a archivos (los COA se ven solo desde el panel), salvo las fotos de
// las planillas en papel archivadas y de los POE vigentes: se abren con un link temporal que se
// genera en cada apertura.
import { LogoIcono } from "@/components/Logo";
import type { Metadata } from "next";
import { ShieldAlert } from "lucide-react";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { linkVigente } from "@/lib/inspeccion";
import { recolectar } from "@/lib/documentos";
import { formatDateAR, formatDateTimeAR } from "@/lib/format";
import { coaEstadoTexto, fallasRecepcion } from "@/lib/recepciones";
import { TablaBpm } from "@/components/TablaBpm";
import { ListaCorrecciones } from "@/components/CorreccionForm";
import { estaAnulado, porRegistro, recepcionVigente } from "@/lib/correcciones";
import type { PoesLog, TemperatureLog } from "@/lib/types";
import { PAPEL_BUCKET, textoPeriodo } from "@/lib/papel";
import { listaMaestra, POE_BUCKET } from "@/lib/poe";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Carpeta para inspección",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

const th = "p-2";
const td = "p-2 align-top";

export default async function InspeccionPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const db = getSupabaseAdmin();
  const link = await linkVigente(db, token);

  if (!link) {
    return (
      <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-5 py-10">
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
          <ShieldAlert className="mb-2 h-6 w-6" />
          Este link no existe, venció o fue revocado. Pedile a la planta uno nuevo.
        </div>
      </main>
    );
  }

  await db.from("inspection_link_views").insert({ link_id: link.id });
  const [{ data: plant }, r] = await Promise.all([
    db.from("plants").select("name, industry, location, rne, technical_director").eq("id", link.plant_id).single(),
    recolectar(db, link.plant_id, link.period_from, link.period_to, link.created_at),
  ]);
  const puntos = new Map(r.checkpoints.map((c) => [c.id, c]));
  const nombre = (id: string | null) => (id ? puntos.get(id)?.name ?? "—" : "—");
  const ultima = <T extends { amends_id?: string | null; recorded_at: string }>(xs: T[]) => {
    const m = new Map<string, T>();
    for (const a of [...xs].sort((x, y) => (x.recorded_at < y.recorded_at ? -1 : 1))) m.set(a.amends_id!, a);
    return m;
  };
  const tempA = ultima<TemperatureLog>(r.tempAmends);
  const poesA = ultima<PoesLog>(r.poesAmends);
  const corr = porRegistro(r.correcciones ?? []);
  const papel = [...(r.papel ?? [])].sort((a, b) =>
    a.periodo_desde === b.periodo_desde ? (a.created_at < b.created_at ? -1 : 1) : a.periodo_desde < b.periodo_desde ? -1 : 1
  );
  const fotosPapel = new Map<string, string>();
  if (papel.length) {
    const vigentes = papel.filter((h) => !h.anulado_at && h.path);
    const { data: firmadas } = await db.storage
      .from(PAPEL_BUCKET)
      .createSignedUrls(vigentes.map((h) => h.path as string), 60 * 60);
    (firmadas ?? []).forEach((f, i) => {
      if (f.signedUrl) fotosPapel.set(vigentes[i].id, f.signedUrl);
    });
  }
  // Lista maestra de POE tal como regía al crear el link.
  const poes = listaMaestra(r.poe ?? [], link.created_at);
  const archivosPoe = new Map<string, string>();
  if (poes.length) {
    const { data: firmadas } = await db.storage
      .from(POE_BUCKET)
      .createSignedUrls(poes.map((d) => d.path as string), 60 * 60);
    (firmadas ?? []).forEach((f, i) => {
      if (f.signedUrl) archivosPoe.set(poes[i].id, f.signedUrl);
    });
  }
  const porFecha = <T extends { recorded_at: string; paper_recorded_at?: string | null }>(xs: T[]) =>
    [...xs].sort((a, b) => ((b.paper_recorded_at ?? b.recorded_at) < (a.paper_recorded_at ?? a.recorded_at) ? -1 : 1));

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      <header className="border-b-2 border-slate-900 pb-4">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-700">
          <LogoIcono className="h-4 w-4" /> Carpeta para inspección · solo lectura
        </div>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">{plant?.name ?? "Establecimiento"}</h1>
        <p className="text-sm text-slate-600">
          {[plant?.industry, plant?.location, plant?.rne].filter(Boolean).join(" · ")}
        </p>
        <p className="mt-2 text-xs text-slate-600">
          DT: {plant?.technical_director ?? "—"} · Período: {formatDateAR(link.period_from)} al {formatDateAR(link.period_to)} ·
          Preparado para {link.destinatario} por {link.created_by_name} · Este link vence el {formatDateTimeAR(link.expires_at)}.
        </p>
        <p className="mt-1 text-[11px] text-slate-500">
          Cada registro tiene la hora del servidor y la firma con PIN de quien lo cargó. Ninguno se puede editar ni borrar;
          las correcciones figuran como enmiendas junto al valor original.
        </p>
      </header>

      <div className="mt-6 space-y-8 text-xs">
        <Seccion titulo={`1. Temperaturas (${r.temps.length})`}>
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-slate-300 bg-slate-50 text-slate-600">
                <th className={th}>Fecha / Hora</th><th className={th}>Equipo</th><th className={th}>Límite</th>
                <th className={th}>Lectura</th><th className={th}>Operario</th><th className={th}>Acción / Notas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {porFecha(r.temps).map((o) => {
                const a = tempA.get(o.id);
                const t = a ?? o;
                return (
                  <tr key={o.id}>
                    <td className={td}>{formatDateTimeAR(o.paper_recorded_at ?? o.recorded_at)}{o.origin === "foto" ? " (planilla)" : ""}</td>
                    <td className={td}>{nombre(o.checkpoint_id)}</td>
                    <td className={td}>{t.min_allowed}–{t.max_allowed} °C</td>
                    <td className={`${td} font-semibold ${t.is_out_of_range ? "text-red-700" : ""}`}>
                      {t.recorded_temp} °C{t.is_out_of_range ? " · FUERA DE RANGO" : ""}
                      {a && <span className="block font-normal text-slate-500">(orig. {o.recorded_temp} °C)</span>}
                    </td>
                    <td className={td}>{o.operator_name}</td>
                    <td className={td}>
                      {t.corrective_action || t.notes || "—"}
                      {a && <span className="block text-amber-800">Enmienda {formatDateTimeAR(a.recorded_at)}: {a.amendment_reason}</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Seccion>

        <Seccion titulo={`2. POES de limpieza y desinfección (${r.poes.length})`}>
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-slate-300 bg-slate-50 text-slate-600">
                <th className={th}>Fecha / Hora</th><th className={th}>Sector</th><th className={th}>Turno</th>
                <th className={th}>Resultado</th><th className={th}>Operario</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {porFecha(r.poes).map((o) => {
                const a = poesA.get(o.id);
                const p = a ?? o;
                const fallas = p.items_checked.filter((i) => !i.ok).map((i) => i.item);
                return (
                  <tr key={o.id}>
                    <td className={td}>{formatDateTimeAR(o.paper_recorded_at ?? o.recorded_at)}</td>
                    <td className={td}>{nombre(o.checkpoint_id)}</td>
                    <td className={td}>{p.shift}</td>
                    <td className={`${td} ${fallas.length ? "text-red-700" : "text-emerald-700"}`}>
                      {fallas.length ? `No conforme: ${fallas.join("; ")}` : "Conforme"}
                      {a && <span className="block text-amber-800">Enmienda {formatDateTimeAR(a.recorded_at)}: {a.amendment_reason}</span>}
                    </td>
                    <td className={td}>{o.operator_name}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Seccion>

        <Seccion titulo={`3. Recepción de materias primas (${r.receptions.length})`}>
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-slate-300 bg-slate-50 text-slate-600">
                <th className={th}>Fecha / Hora</th><th className={th}>Producto / Proveedor</th><th className={th}>Lote · Vence</th>
                <th className={th}>COA</th><th className={th}>Resultado</th><th className={th}>Operario</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {porFecha(r.receptions).map((orig) => {
                const cs = corr.get(orig.id);
                const anulado = estaAnulado(cs);
                const x = recepcionVigente(orig, cs);
                const f = fallasRecepcion(x);
                return (
                  <tr key={orig.id}>
                    <td className={td}>{formatDateTimeAR(x.recorded_at)}</td>
                    <td className={td}>{x.product} · {x.supplier}</td>
                    <td className={td}>{x.lot ?? "—"} · {x.expiry_date ?? "—"}</td>
                    <td className={td}>{coaEstadoTexto(x)}</td>
                    <td className={`${td} ${anulado ? "text-slate-500" : !x.accepted || f.length ? "text-red-700" : "text-emerald-700"}`}>
                      {anulado ? "Anulada" : x.accepted ? "Aceptada" : `Rechazada: ${x.rejection_reason ?? ""}`}
                      {!anulado && f.length > 0 && ` · ${f.join(", ")}`}
                    </td>
                    <td className={td}>
                      {x.operator_name}
                      <ListaCorrecciones lista={cs} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Seccion>

        <Seccion titulo={`4. Otros registros BPM (${r.bpm.length})`}>
          <TablaBpm logs={porFecha(r.bpm)} puntos={puntos} detalle correcciones={corr} />
        </Seccion>

        <Seccion titulo={`5. Desvíos y acciones correctivas (${r.capas.length})`}>
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-slate-300 bg-slate-50 text-slate-600">
                <th className={th}>Fecha</th><th className={th}>Desvío</th><th className={th}>Acción correctiva</th>
                <th className={th}>Responsable</th><th className={th}>Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {[...r.capas].sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).map((c) => (
                <tr key={c.id}>
                  <td className={td}>{formatDateTimeAR(c.created_at)}</td>
                  <td className={td}>
                    <b>{c.title}</b>
                    <span className="block text-slate-600">{c.description}</span>
                    {c.root_cause && <span className="block text-slate-600">Causa raíz: {c.root_cause}</span>}
                  </td>
                  <td className={td}>{c.corrective_action ?? "—"}</td>
                  <td className={td}>{c.responsible}</td>
                  <td className={`${td} uppercase`}>
                    {c.status.replace("_", " ")}
                    {c.closed_at && <span className="block normal-case text-slate-500">{formatDateAR(c.closed_at)}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Seccion>

        <Seccion titulo={`6. Actividades del Director Técnico (${r.activities.length})`}>
          <table className="w-full text-left">
            <tbody className="divide-y divide-slate-200">
              {r.activities.map((a) => (
                <tr key={a.id}>
                  <td className={td}>{a.activity_date.split("-").reverse().join("/")}</td>
                  <td className={td}>{a.description}</td>
                  <td className={td}>{a.author_name}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Seccion>

        {papel.length > 0 && (
          <Seccion titulo={`7. Planillas en papel archivadas (${papel.length})`}>
            <p className="mb-2 text-slate-600">
              Fotos de las planillas completadas en papel, tal cual se archivaron. La huella SHA-256 identifica cada foto: si
              el archivo se cambiara, no coincidiría.
            </p>
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-slate-300 bg-slate-50 text-slate-600">
                  <th className={th}>Período</th><th className={th}>Punto de control</th><th className={th}>Archivada</th>
                  <th className={th}>Huella</th><th className={th}>Foto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {papel.map((h) => (
                  <tr key={h.id} className={h.anulado_at ? "text-slate-400" : ""}>
                    <td className={td}>{textoPeriodo(h.periodo_desde, h.periodo_hasta)}</td>
                    <td className={td}>
                      {nombre(h.checkpoint_id)}
                      {h.nota && <span className="block text-slate-500">{h.nota}</span>}
                    </td>
                    <td className={td}>
                      {formatDateTimeAR(h.created_at)} · {h.subida_por_nombre}
                      {h.anulado_at && (
                        <span className="block text-red-700">Anulada: {h.anulado_motivo}</span>
                      )}
                    </td>
                    <td className={`${td} font-mono text-[11px]`}>{h.sha256.slice(0, 16)}…</td>
                    <td className={td}>
                      {fotosPapel.has(h.id) ? (
                        <a href={fotosPapel.get(h.id)} target="_blank" rel="noreferrer" className="text-emerald-700 underline">
                          Ver
                        </a>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Seccion>
        )}

        {poes.length > 0 && (
          <Seccion titulo={`${papel.length > 0 ? 8 : 7}. Procedimientos (POE) vigentes (${poes.length})`}>
            <p className="mb-2 text-slate-600">
              Versión que regía de cada procedimiento al preparar esta carpeta. Las versiones anteriores quedan guardadas en
              Grapalia.
            </p>
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-slate-300 bg-slate-50 text-slate-600">
                  <th className={th}>Código</th><th className={th}>Título</th><th className={th}>Versión</th>
                  <th className={th}>Rige desde</th><th className={th}>Archivo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {poes.map((d) => (
                  <tr key={d.id}>
                    <td className={`${td} font-medium`}>{d.codigo}</td>
                    <td className={td}>
                      {d.titulo}
                      {d.motivo && <span className="block text-slate-500">Cambios: {d.motivo}</span>}
                    </td>
                    <td className={td}>{d.version}</td>
                    <td className={td}>{d.vigente_desde.split("-").reverse().join("/")}</td>
                    <td className={td}>
                      {archivosPoe.has(d.id) ? (
                        <a href={archivosPoe.get(d.id)} target="_blank" rel="noreferrer" className="text-emerald-700 underline">
                          Ver
                        </a>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Seccion>
        )}
      </div>
    </main>
  );
}

function Seccion({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="overflow-x-auto">
      <h2 className="mb-2 border-b border-slate-200 pb-1 text-base font-bold text-slate-900">{titulo}</h2>
      {children}
    </section>
  );
}

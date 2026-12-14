// Página de inicio pública. Quien entra a "/" sin sesión la ve acá (el middleware reescribe la
// ruta); con sesión, "/" sigue siendo el tablero. Sin testimonios ni logos de clientes: se
// agregan cuando haya plantas reales que acepten aparecer.
import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  Boxes,
  ClipboardList,
  FileSignature,
  Link2,
  QrCode,
  ShieldAlert,
  Smartphone,
  Thermometer,
  Truck,
  WifiOff,
} from "lucide-react";
import { Marca } from "@/components/Marca";
import { PiePublico } from "@/components/PiePublico";
import { contacto } from "@/lib/contacto";
import { pruebaDias, pruebaGratisHabilitada } from "@/lib/flags";
import { PRECIO_USD } from "@/lib/mercadopago";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: { absolute: "Grapalia · Registros de BPM sin papel para plantas de alimentos" },
};

const FUNCIONES = [
  {
    icono: QrCode,
    titulo: "Carga por QR y PIN",
    texto: "Cada equipo o sector tiene su cartel. El operario lo escanea con su celular y carga en segundos, sin usuario ni contraseña.",
  },
  {
    icono: Thermometer,
    titulo: "Temperaturas con alerta",
    texto: "Si una cámara sale de rango, Grapalia abre el desvío solo y lo marca en el tablero.",
  },
  {
    icono: ClipboardList,
    titulo: "POES y registros de BPM",
    texto: "Limpieza, plagas, agua, calibración, capacitaciones, alérgenos y carnets, con la frecuencia que fijes.",
  },
  {
    icono: Truck,
    titulo: "Recepción con COA",
    texto: "Cada entrega se compara con la especificación del proveedor. Lo que no cumple queda rechazado o con desvío.",
  },
  {
    icono: ShieldAlert,
    titulo: "Desvíos con causa raíz",
    texto: "Responsable, fecha límite y acción correctiva. No se cierra un desvío sin la causa.",
  },
  {
    icono: Boxes,
    titulo: "Trazabilidad y retiro",
    texto: "De la materia prima al cliente. El simulacro de retiro te muestra en un clic qué lotes y clientes están involucrados.",
  },
  {
    icono: WifiOff,
    titulo: "Funciona sin señal",
    texto: "En la cámara o en el sótano se guarda en el teléfono y se sube solo cuando vuelve la conexión.",
  },
  {
    icono: FileSignature,
    titulo: "Informe del DT",
    texto: "El informe mensual y la bitácora del Director Técnico, pensados para el art. 17 del Código Alimentario Argentino.",
  },
];

const PASOS = [
  { titulo: "Creás tu planta", texto: "Elegís el rubro y Grapalia arma los puntos de control típicos. Después los ajustás vos." },
  { titulo: "Pegás los carteles QR", texto: "Imprimís un cartel por equipo o sector y le das un PIN a cada operario." },
  { titulo: "La planta carga sola", texto: "Vos ves el tablero al día, lo que falta y los desvíos abiertos, desde cualquier lado." },
];

const PREGUNTAS = [
  {
    p: "¿Los operarios necesitan usuario o una aplicación?",
    r: "No. Escanean el QR con la cámara del celular y firman con su PIN. Funciona en cualquier teléfono con navegador.",
  },
  {
    p: "¿Qué ve el inspector?",
    r: "Una carpeta ordenada por requisito legal, en PDF o Excel, con un QR que permite comprobar que los registros no se modificaron. También podés darle un enlace de solo lectura que vence solo.",
  },
  {
    p: "¿Se pueden corregir los registros si alguien se equivoca?",
    r: "Sí, sin perder el original. Quien cargó el registro tiene 15 minutos para corregir un error de tipeo con su PIN; después, lo corrige el Director Técnico desde el panel. En los dos casos el dato original queda a la vista, con el valor corregido, quién lo cambió, cuándo y por qué. Nada se borra, así que los errores se corrigen pero los registros no se pueden falsear.",
  },
  {
    p: "¿Sirve si soy DT de varias plantas?",
    r: "Sí. Con un solo usuario cambiás de planta desde la barra superior y ves los pendientes de todas.",
  },
  {
    p: "¿Mis datos quedan atados a Grapalia?",
    r: "No. Desde Ajustes descargás todos los datos de tu planta cuando quieras.",
  },
];

export default function InicioPage() {
  const prueba = pruebaGratisHabilitada();
  const dias = pruebaDias();
  const c = contacto();
  const ctaPrincipal = prueba
    ? { href: "/registro", texto: `Probá gratis ${dias} días`, externo: false }
    : c.href
      ? { href: c.href, texto: "Pedí una demostración", externo: true }
      : { href: "/registro", texto: "Quiero probarla", externo: false };

  const Cta = ({ clase }: { clase: string }) =>
    ctaPrincipal.externo ? (
      <a href={ctaPrincipal.href} className={clase} rel="noopener noreferrer" target="_blank">
        {ctaPrincipal.texto} <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </a>
    ) : (
      <Link href={ctaPrincipal.href} className={clase}>
        {ctaPrincipal.texto} <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    );

  const boton =
    "inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600";

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Marca href="/" />
          <nav aria-label="Principal" className="flex items-center gap-1 text-sm font-medium">
            <a href="#funciones" className="hidden rounded-lg px-3 py-2 text-slate-600 hover:bg-slate-100 sm:inline">Funciones</a>
            <a href="#precio" className="hidden rounded-lg px-3 py-2 text-slate-600 hover:bg-slate-100 sm:inline">Precio</a>
            <Link href="/login" className="rounded-lg px-3 py-2 text-slate-700 hover:bg-slate-100">Ingresar</Link>
          </nav>
        </div>
      </header>

      <main>
        {/* Portada */}
        <section className="bg-gradient-to-b from-emerald-50 to-white">
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:py-24">
            <div>
              <p className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">
                <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" /> Para plantas de alimentos de Argentina
              </p>
              <h1 className="mt-4 text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
                Los registros de BPM de tu planta, al día y listos para el inspector.
              </h1>
              <p className="mt-5 text-lg text-slate-600">
                Grapalia reemplaza las planillas en papel: los operarios cargan desde el celular con un QR, los desvíos se
                siguen hasta cerrarse y la carpeta de inspección se arma sola.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Cta clase={boton} />
                <a href="#como-funciona" className="rounded-lg px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-100">
                  Ver cómo funciona
                </a>
              </div>
              {prueba && <p className="mt-3 text-xs text-slate-500">Sin tarjeta. Tu planta queda lista en minutos.</p>}
            </div>

            {/* Vista del celular del operario (ilustrativa) */}
            <div className="mx-auto w-full max-w-sm" aria-hidden="true">
              <div className="rounded-[2rem] border border-slate-200 bg-white p-5 shadow-xl">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                  <Smartphone className="h-4 w-4" /> Cámara de frío 1
                </div>
                <p className="mt-3 text-sm font-semibold text-slate-900">Temperatura (0 a 4 °C)</p>
                <div className="mt-2 rounded-xl border border-slate-200 px-4 py-3 text-3xl font-bold text-slate-900">3,2 °C</div>
                <p className="mt-3 text-sm font-semibold text-slate-900">PIN del operario</p>
                <div className="mt-2 flex gap-2">
                  {[0, 1, 2, 3].map((i) => (
                    <span key={i} className="h-10 flex-1 rounded-lg border border-slate-200 bg-slate-50 text-center text-xl leading-10">•</span>
                  ))}
                </div>
                <div className="mt-4 rounded-lg bg-emerald-600 py-3 text-center text-sm font-semibold text-white">Guardar registro</div>
                <p className="mt-3 text-center text-xs text-emerald-700">Guardado con la hora del servidor</p>
              </div>
            </div>
          </div>
        </section>

        {/* Problema */}
        <section className="border-y border-slate-100 bg-slate-50">
          <div className="mx-auto grid max-w-6xl gap-6 px-4 py-12 sm:px-6 md:grid-cols-3">
            {[
              ["Planillas que se pierden", "Hojas mojadas, firmas que faltan y registros completados a fin de mes."],
              ["Desvíos sin seguimiento", "Se anota que la cámara estaba alta, pero nadie sabe qué se hizo después."],
              ["La inspección, a las corridas", "Juntar papeles de varios meses para mostrar que se cumple."],
            ].map(([t, d]) => (
              <div key={t}>
                <h2 className="font-semibold text-slate-900">{t}</h2>
                <p className="mt-1 text-sm text-slate-600">{d}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Cómo funciona */}
        <section id="como-funciona" className="scroll-mt-20">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
            <h2 className="text-3xl font-bold tracking-tight">Cómo funciona</h2>
            <ol className="mt-8 grid gap-6 md:grid-cols-3">
              {PASOS.map((paso, i) => (
                <li key={paso.titulo} className="rounded-2xl border border-slate-200 p-6">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-600 text-sm font-bold text-white">
                    {i + 1}
                  </span>
                  <h3 className="mt-4 font-semibold">{paso.titulo}</h3>
                  <p className="mt-1 text-sm text-slate-600">{paso.texto}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Funciones */}
        <section id="funciones" className="scroll-mt-20 bg-slate-50">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
            <h2 className="text-3xl font-bold tracking-tight">Todo lo que pide una auditoría de BPM</h2>
            <p className="mt-2 max-w-2xl text-slate-600">
              Organizado según el Código Alimentario Argentino (arts. 16 y 17), la Res. GMC 80/96 y la Res. SENASA 233/98.
            </p>
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {FUNCIONES.map(({ icono: Icono, titulo, texto }) => (
                <div key={titulo} className="rounded-2xl border border-slate-200 bg-white p-5">
                  <Icono className="h-6 w-6 text-emerald-600" aria-hidden="true" />
                  <h3 className="mt-3 font-semibold">{titulo}</h3>
                  <p className="mt-1 text-sm text-slate-600">{texto}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Carpeta verificable */}
        <section>
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-16 sm:px-6 lg:grid-cols-2">
            <div>
              <h2 className="text-3xl font-bold tracking-tight">Una carpeta que el inspector puede verificar</h2>
              <p className="mt-4 text-slate-600">
                Cada carpeta y cada informe del DT llevan un QR. Al escanearlo, cualquiera comprueba que los registros
                siguen exactamente como estaban cuando se emitió el documento, sin ver su contenido.
              </p>
              <ul className="mt-6 space-y-3 text-sm text-slate-700">
                <li className="flex gap-2"><BadgeCheck className="h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" /> Registros con hora del servidor y firma del operario.</li>
                <li className="flex gap-2"><BadgeCheck className="h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" /> Correcciones como enmiendas visibles, nunca borrados.</li>
                <li className="flex gap-2"><Link2 className="h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" /> Enlace de solo lectura para el inspector o el auditor de tu cliente, que vence solo.</li>
              </ul>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6" aria-hidden="true">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Verificación de documento</p>
              <p className="mt-2 text-lg font-semibold text-slate-900">Carpeta de inspección · noviembre</p>
              <div className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-800">
                <BadgeCheck className="h-5 w-5" /> Los registros están intactos
              </div>
              <p className="mt-3 text-xs text-slate-500">Huella SHA-256 recalculada al momento de abrir el QR.</p>
            </div>
          </div>
        </section>

        {/* Precio */}
        <section id="precio" className="scroll-mt-20 bg-slate-50">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
            <h2 className="text-center text-3xl font-bold tracking-tight">Un precio por planta, sin contar usuarios</h2>
            <div className="mx-auto mt-8 max-w-md rounded-2xl border border-emerald-200 bg-white p-8 shadow-sm">
              <p className="text-sm font-semibold text-emerald-700">Plan por planta</p>
              <p className="mt-2">
                <span className="text-4xl font-bold">USD {PRECIO_USD}</span>
                <span className="text-slate-500"> por mes</span>
              </p>
              <p className="mt-1 text-sm text-slate-500">Se cobra en pesos con Mercado Pago.</p>
              <ul className="mt-6 space-y-2 text-sm text-slate-700">
                {[
                  "Operarios ilimitados",
                  "Todos los registros, la carpeta y el informe del DT",
                  "Usuarios para el dueño y el DT",
                  "Configuración a distancia incluida, sin costo de instalación",
                ].map((t) => (
                  <li key={t} className="flex gap-2">
                    <BadgeCheck className="h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" /> {t}
                  </li>
                ))}
              </ul>
              <div className="mt-8">
                <Cta clase={`${boton} w-full`} />
              </div>
            </div>
          </div>
        </section>

        {/* Preguntas */}
        <section>
          <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
            <h2 className="text-3xl font-bold tracking-tight">Preguntas frecuentes</h2>
            <div className="mt-6 divide-y divide-slate-200 border-y border-slate-200">
              {PREGUNTAS.map(({ p, r }) => (
                <details key={p} className="group py-4">
                  <summary className="cursor-pointer list-none font-semibold text-slate-900 marker:hidden">
                    <span className="flex items-center justify-between gap-4">
                      {p}
                      <span className="text-slate-400 transition group-open:rotate-45" aria-hidden="true">+</span>
                    </span>
                  </summary>
                  <p className="mt-2 text-sm text-slate-600">{r}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Cierre */}
        <section className="bg-emerald-700">
          <div className="mx-auto flex max-w-6xl flex-col items-center gap-5 px-4 py-14 text-center sm:px-6">
            <h2 className="text-3xl font-bold tracking-tight text-white">Dejá el papel en la próxima inspección</h2>
            <Cta clase="inline-flex items-center justify-center gap-2 rounded-lg bg-white px-5 py-3 text-sm font-semibold text-emerald-800 hover:bg-emerald-50" />
          </div>
        </section>
      </main>

      <PiePublico contacto={c} />
    </div>
  );
}

"use client";

// Recuperar la contraseña del panel. Dos pasos en la misma página:
// 1. Sin sesión de recuperación: se pide el email y Supabase manda un enlace (redirige acá).
// 2. Al volver por el enlace (?code=... con PKCE, o el evento PASSWORD_RECOVERY): se elige la
//    contraseña nueva. Requiere que https://<dominio>/restablecer esté en Supabase → Auth →
//    URL Configuration → Redirect URLs.
import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { KeyRound, Mail } from "lucide-react";
import { Marca } from "@/components/Marca";
import { supabase } from "@/lib/supabase";

const campo = "w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm";
const boton =
  "inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60";

function PedirEnlace() {
  const [email, setEmail] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setEnviando(true);
    setError(null);
    const { error: err } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/restablecer`,
    });
    setEnviando(false);
    // Se responde igual exista o no el usuario, para no revelar qué emails usan Delta.
    if (err && /rate|limit|seconds/i.test(err.message)) {
      setError("Ya pediste un enlace hace poco. Esperá un minuto y probá de nuevo.");
      return;
    }
    setEnviado(true);
  };

  if (enviado) {
    return (
      <div role="status" className="rounded-lg bg-emerald-50 p-4 text-sm text-emerald-900">
        Si <strong>{email.trim()}</strong> tiene usuario en Grapalia, te llegó un correo con un enlace para elegir una
        contraseña nueva. Revisá también la carpeta de spam.
      </div>
    );
  }

  return (
    <form onSubmit={enviar} className="space-y-4">
      <p className="text-sm text-slate-600">Escribí el email con el que ingresás y te mandamos un enlace.</p>
      <div>
        <label htmlFor="email" className="mb-1 block text-sm font-medium text-slate-700">Email</label>
        <input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={campo} />
      </div>
      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <button type="submit" disabled={enviando} className={boton}>
        <Mail className="h-4 w-4" aria-hidden="true" />
        {enviando ? "Enviando..." : "Mandarme el enlace"}
      </button>
    </form>
  );
}

function ElegirContrasena() {
  const router = useRouter();
  const [nueva, setNueva] = useState("");
  const [repetida, setRepetida] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (nueva.length < 10) return setError("Usá al menos 10 caracteres.");
    if (nueva !== repetida) return setError("Las dos contraseñas no coinciden.");
    setGuardando(true);
    const { error: err } = await supabase.auth.updateUser({ password: nueva, data: { must_change_password: false } });
    setGuardando(false);
    if (err) {
      setError(
        /same|different/i.test(err.message)
          ? "Elegí una contraseña distinta de la anterior."
          : "No se pudo guardar. Pedí un enlace nuevo y probá otra vez."
      );
      return;
    }
    router.replace("/");
    router.refresh();
  };

  return (
    <form onSubmit={guardar} className="space-y-4">
      <p className="text-sm text-slate-600">Elegí tu contraseña nueva.</p>
      <div>
        <label htmlFor="nueva" className="mb-1 block text-sm font-medium text-slate-700">Contraseña nueva (10 caracteres o más)</label>
        <input id="nueva" type="password" autoComplete="new-password" required minLength={10} maxLength={72} value={nueva} onChange={(e) => setNueva(e.target.value)} className={campo} />
      </div>
      <div>
        <label htmlFor="repetida" className="mb-1 block text-sm font-medium text-slate-700">Repetila</label>
        <input id="repetida" type="password" autoComplete="new-password" required value={repetida} onChange={(e) => setRepetida(e.target.value)} className={campo} />
      </div>
      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <button type="submit" disabled={guardando} className={boton}>
        <KeyRound className="h-4 w-4" aria-hidden="true" />
        {guardando ? "Guardando..." : "Guardar y entrar"}
      </button>
    </form>
  );
}

function Restablecer() {
  const params = useSearchParams();
  const code = params.get("code");
  const [modo, setModo] = useState<"cargando" | "pedir" | "elegir" | "vencido">(code ? "cargando" : "pedir");

  useEffect(() => {
    let recuperado = false;
    const { data } = supabase.auth.onAuthStateChange((evento) => {
      if (evento === "PASSWORD_RECOVERY" || (code && evento === "SIGNED_IN")) {
        recuperado = true;
        setModo("elegir");
      }
    });
    if (code) {
      // El cliente de Supabase a veces canjea el código solo; si el canje falla, se mira si
      // igual quedó la sesión de recuperación.
      supabase.auth.exchangeCodeForSession(code).then(async ({ error }) => {
        if (!error) return setModo("elegir");
        const {
          data: { session },
        } = await supabase.auth.getSession();
        setModo(recuperado || session ? "elegir" : "vencido");
      });
    }
    return () => data.subscription.unsubscribe();
  }, [code]);

  if (modo === "cargando") return <p className="text-sm text-slate-500">Verificando el enlace...</p>;
  if (modo === "elegir") return <ElegirContrasena />;
  return (
    <>
      {modo === "vencido" && (
        <p role="alert" className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          El enlace venció o ya se usó. Pedí uno nuevo desde el mismo navegador.
        </p>
      )}
      <PedirEnlace />
    </>
  );
}

export default function RestablecerPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-6">
          <Marca bajada="Panel del Director Técnico y del dueño" />
        </div>
        <h1 className="mb-3 text-base font-semibold text-slate-900">Recuperar la contraseña</h1>
        <Suspense fallback={null}>
          <Restablecer />
        </Suspense>
        <p className="mt-6 text-sm">
          <Link href="/login" className="font-medium text-emerald-700 hover:underline">Volver a ingresar</Link>
        </p>
      </div>
    </div>
  );
}

"use client";

// Cambio de contraseña del usuario del panel. Obligatorio después de un alta con clave temporal.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { usePlant } from "@/components/PlantProvider";
import { supabase } from "@/lib/supabase";

const input = "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm";

export default function CuentaPage() {
  const router = useRouter();
  const { userEmail, mustChangePassword, reload } = usePlant();
  const [nueva, setNueva] = useState("");
  const [repetida, setRepetida] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (nueva.length < 10) return setError("Usá al menos 10 caracteres.");
    if (nueva !== repetida) return setError("Las dos contraseñas no coinciden.");
    setSaving(true);
    const { error: err } = await supabase.auth.updateUser({ password: nueva, data: { must_change_password: false } });
    setSaving(false);
    if (err) {
      setError(/same|different/i.test(err.message) ? "Elegí una contraseña distinta de la actual." : "No se pudo cambiar la contraseña.");
      return;
    }
    setOk(true);
    setNueva("");
    setRepetida("");
    reload();
    setTimeout(() => router.push("/"), 1200);
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />
      <main className="mx-auto max-w-md px-4 py-8">
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="mb-4 flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-slate-500" />
            <h1 className="text-lg font-semibold text-slate-900">Mi contraseña</h1>
          </div>
          {userEmail && <p className="mb-4 text-sm text-slate-600">Usuario: {userEmail}</p>}
          {mustChangePassword && !ok && (
            <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
              Entraste con una contraseña temporal. Elegí una propia para seguir.
            </p>
          )}
          {ok ? (
            <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">Listo, contraseña cambiada.</p>
          ) : (
            <form onSubmit={guardar} className="space-y-3">
              <label className="block text-sm">
                <span className="font-semibold text-slate-800">Nueva contraseña</span>
                <input type="password" autoComplete="new-password" required value={nueva} onChange={(e) => setNueva(e.target.value)} className={input} />
              </label>
              <label className="block text-sm">
                <span className="font-semibold text-slate-800">Repetila</span>
                <input type="password" autoComplete="new-password" required value={repetida} onChange={(e) => setRepetida(e.target.value)} className={input} />
              </label>
              {error && <p className="text-sm text-red-700">{error}</p>}
              <button disabled={saving} className="w-full rounded-lg bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
                {saving ? "Guardando…" : "Cambiar contraseña"}
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}

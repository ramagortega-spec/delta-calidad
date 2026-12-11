import Link from "next/link";
import { Marca } from "@/components/Marca";

export default function NoEncontrada() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <div className="flex justify-center">
          <Marca />
        </div>
        <p className="mt-6 text-sm font-semibold text-emerald-700">Error 404</p>
        <h1 className="mt-1 text-xl font-semibold text-slate-900">No encontramos esta página</h1>
        <p className="mt-2 text-sm text-slate-600">
          Puede que el enlace esté mal escrito o que ya no exista. Si escaneaste un QR, pedile al encargado el cartel nuevo.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          Ir al inicio
        </Link>
      </div>
    </div>
  );
}

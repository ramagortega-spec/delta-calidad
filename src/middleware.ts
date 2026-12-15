// Renueva la sesión de Supabase en cada pedido y exige login para el panel del DT.
// La carga por QR (/c/...) y sus APIs siguen sin login: se validan con QR firmado + PIN.
// El link de inspección (/i/...) se valida con su token; la vigencia de un POE (/vp/...) es pública; el alta de prueba (/registro) es pública.
// Sin sesión, "/" muestra la página de inicio pública (/inicio); con sesión, el tablero.
import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

const PUBLIC_PREFIXES = [
  "/login",
  "/c/",
  "/api/",
  "/v/",
  "/vp/",
  "/i/",
  "/p/",
  "/registro",
  "/sw.js",
  "/inicio",
  "/landing/",
  "/terminos",
  "/privacidad",
  "/restablecer",
  "/manifest.webmanifest",
];

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;
  const isPublic = PUBLIC_PREFIXES.some((p) => path.startsWith(p));
  if (!user && path === "/") {
    const url = request.nextUrl.clone();
    url.pathname = "/inicio";
    const reescrita = NextResponse.rewrite(url, { request });
    response.cookies.getAll().forEach((c) => reescrita.cookies.set(c));
    return reescrita;
  }
  if (!user && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(path + request.nextUrl.search)}`;
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  // Todo menos archivos estáticos.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};

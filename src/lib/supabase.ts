// Cliente de Supabase para el navegador. Lleva la sesión del DT en cookies (@supabase/ssr),
// así el servidor y el RLS saben quién está mirando. Sin sesión no se lee ningún dato.
import { createBrowserClient } from "@supabase/ssr";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

if (!supabaseUrl || !supabaseKey) {
  throw new Error(
    "Faltan NEXT_PUBLIC_SUPABASE_URL o NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY en .env.local"
  );
}

export const supabase = createBrowserClient(supabaseUrl, supabaseKey);

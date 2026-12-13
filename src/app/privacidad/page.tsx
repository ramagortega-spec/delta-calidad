// BORRADOR para revisar con un abogado antes de abrir la prueba gratis al público. Faltan los
// datos del responsable de la base (nombre o razón social, CUIT y domicilio): ver el pull request.
import type { Metadata } from "next";
import { PaginaLegal } from "@/components/PaginaLegal";

export const metadata: Metadata = { title: "Política de privacidad" };

export default function PrivacidadPage() {
  return (
    <PaginaLegal titulo="Política de privacidad">
      <p>
        Esta política explica qué datos personales trata Grapalia, para qué y cuáles son tus derechos, según la Ley 25.326
        de Protección de los Datos Personales.
      </p>

      <h2>1. Qué datos tratamos</h2>
      <ul>
        <li>De los usuarios del panel (Director Técnico, dueño, lectura): nombre, email y contraseña (guardada cifrada).</li>
        <li>
          De los operarios: nombre y PIN. El PIN se guarda solo como hash, de forma que nadie, ni siquiera Grapalia, puede
          leerlo.
        </li>
        <li>
          De los registros: lo que se carga en cada control (temperaturas, limpiezas, recepciones, desvíos, fotos de
          evidencia, lotes y despachos), con la fecha, la hora y quién lo firmó.
        </li>
        <li>
          Datos técnicos: dirección IP y datos del navegador para seguridad y para limitar abusos. En el alta de prueba,
          la IP y el email se guardan solo como hash.
        </li>
      </ul>

      <h2>2. Para qué los usamos</h2>
      <ul>
        <li>Prestar el servicio: guardar los registros, armar los documentos y mostrar el tablero.</li>
        <li>Mandar avisos que la planta configure (por ejemplo, un desvío abierto o un recordatorio de carga).</li>
        <li>Cobrar el plan y atender consultas.</li>
        <li>Proteger el servicio contra accesos indebidos.</li>
      </ul>
      <p>No vendemos datos ni los usamos para publicidad.</p>

      <h2>3. Con quién los compartimos</h2>
      <p>Solo con proveedores que hacen funcionar Grapalia, cada uno para su tarea:</p>
      <ul>
        <li>Supabase: base de datos, archivos y autenticación.</li>
        <li>Vercel: alojamiento del sitio.</li>
        <li>Resend: envío de correos de aviso, si la planta los activa.</li>
        <li>Meta (WhatsApp): envío de avisos por WhatsApp, si la planta los activa.</li>
        <li>Mercado Pago: cobro de la suscripción.</li>
        <li>Anthropic: lectura automática de certificados de análisis (COA) y planillas, solo si la planta la activa con su propia cuenta de Anthropic.</li>
      </ul>
      <p>
        Algunos de estos proveedores procesan datos fuera de la Argentina. Elegimos proveedores con medidas de seguridad
        adecuadas. También compartimos datos cuando una autoridad competente lo exige por ley, y los que la planta decide
        mostrar con un enlace para inspección o a sus proveedores.
      </p>

      <h2>4. Cuánto tiempo los guardamos</h2>
      <p>
        Mientras la cuenta esté activa, porque los registros de BPM deben estar disponibles para las inspecciones. Al
        cerrar la cuenta podés descargarlos y pedir que se eliminen, salvo lo que debamos conservar por obligación legal.
      </p>

      <h2>5. Seguridad</h2>
      <p>
        Las conexiones van cifradas (HTTPS). Cada usuario ve solo las plantas a las que tiene acceso. Los registros no se
        pueden borrar ni editar, y los PIN y contraseñas se guardan cifrados.
      </p>

      <h2>6. Tus derechos</h2>
      <p>
        Podés pedir acceso, rectificación, actualización o supresión de tus datos escribiéndonos a los datos de contacto
        de esta página. Respondemos dentro de los plazos de la Ley 25.326 (10 días corridos para el acceso y 5 días
        hábiles para la rectificación o supresión).
      </p>
      <p>
        La Agencia de Acceso a la Información Pública, en su carácter de órgano de control de la Ley 25.326, tiene la
        atribución de atender las denuncias y reclamos que interpongan quienes resulten afectados en sus derechos por
        incumplimiento de las normas vigentes en materia de protección de datos personales.
      </p>

      <h2>7. Cookies</h2>
      <p>
        Usamos solo las cookies necesarias para mantener tu sesión iniciada. No usamos cookies de publicidad ni de
        seguimiento de terceros.
      </p>
    </PaginaLegal>
  );
}

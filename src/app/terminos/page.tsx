// BORRADOR para revisar con un abogado antes de abrir la prueba gratis al público. Faltan los
// datos del titular (nombre o razón social, CUIT y domicilio): ver el pull request.
import type { Metadata } from "next";
import Link from "next/link";
import { PaginaLegal } from "@/components/PaginaLegal";
import { pruebaDias } from "@/lib/flags";
import { PRECIO_USD } from "@/lib/mercadopago";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Términos y condiciones" };

export default function TerminosPage() {
  return (
    <PaginaLegal titulo="Términos y condiciones">
      <p>
        Estos términos regulan el uso de Grapalia, un servicio en línea para llevar registros de Buenas Prácticas de
        Manufactura (BPM) en establecimientos elaboradores de alimentos. Al crear una cuenta o usar Grapalia aceptás estos
        términos y la <Link href="/privacidad" className="text-emerald-700 underline">Política de privacidad</Link>.
      </p>

      <h2>1. El servicio</h2>
      <p>
        Grapalia permite cargar registros desde el celular mediante códigos QR, seguir desvíos y acciones correctivas, y
        generar documentos como la carpeta de inspección y el informe del Director Técnico. Grapalia es una herramienta de
        registro: no reemplaza el criterio del Director Técnico ni la responsabilidad del establecimiento por la
        inocuidad de sus alimentos y el cumplimiento de la normativa.
      </p>

      <h2>2. Cuentas y responsables</h2>
      <ul>
        <li>Quien crea la cuenta declara que tiene autorización del establecimiento para cargar sus datos.</li>
        <li>Cada usuario cuida su contraseña. Los operarios firman con un PIN personal que no deben compartir.</li>
        <li>
          El titular de la cuenta decide quién accede a cada planta y con qué rol, y es responsable de la exactitud de
          los datos que se cargan.
        </li>
      </ul>

      <h2>3. Prueba gratis</h2>
      <p>
        La prueba gratis dura {pruebaDias()} días desde el alta y no requiere tarjeta. Al terminar, para seguir usando Grapalia hay
        que contratar el plan. Los datos cargados durante la prueba se conservan y se pueden exportar.
      </p>

      <h2>4. Precio y pago</h2>
      <p>
        El plan cuesta el equivalente a USD {PRECIO_USD} por planta por mes, con operarios ilimitados. Se cobra en
        pesos argentinos por mes adelantado mediante una suscripción de Mercado Pago. El monto en pesos se informa
        antes de suscribirte y puede actualizarse con aviso previo. Podés cancelar la suscripción en cualquier momento
        desde Mercado Pago.
      </p>

      <h2>5. Integridad de los registros</h2>
      <p>
        Para que los registros sirvan como evidencia, Grapalia no permite editarlos ni borrarlos. Los errores se corrigen
        sin perder el original: quien cargó un registro puede corregirlo con su PIN dentro de los 15 minutos, y después lo
        corrige el Director Técnico o el dueño como enmienda. Toda corrección lleva motivo y firma, y queda visible junto al
        original. Los documentos emitidos llevan una
        huella digital (SHA-256) que permite comprobar que los registros no cambiaron.
      </p>

      <h2>6. Tus datos</h2>
      <p>
        Los datos que cargás son del establecimiento. Grapalia los usa solo para prestar el servicio, según la Política de
        privacidad. Podés descargar todos los datos de tu planta en cualquier momento desde Ajustes. Si cerrás la
        cuenta, podés pedir que se eliminen, salvo lo que debamos conservar por obligación legal.
      </p>

      <h2>7. Uso aceptable</h2>
      <p>
        No está permitido usar Grapalia para cargar información falsa, intentar acceder a datos de otros
        establecimientos, interferir con el funcionamiento del servicio ni revender el acceso sin autorización.
      </p>

      <h2>8. Disponibilidad</h2>
      <p>
        Trabajamos para que Grapalia esté disponible de forma continua. Puede haber interrupciones por mantenimiento o fallas de proveedores. La carga sin señal permite seguir registrando en
        el teléfono y sube los datos cuando vuelve la conexión.
      </p>

      <h2>9. Responsabilidad</h2>
      <p>
        Grapalia se ofrece como herramienta de apoyo. En la medida que lo permita la ley, no somos responsables por
        decisiones sanitarias, productivas o comerciales tomadas a partir de los registros, ni por daños indirectos. Nada
        de esto limita los derechos que te reconoce la Ley 24.240 de Defensa del Consumidor cuando corresponda.
      </p>

      <h2>10. Cambios</h2>
      <p>
        Si cambiamos estos términos, lo avisaremos en el panel o por correo con anticipación razonable. Seguir usando
        Grapalia después del cambio implica aceptarlo.
      </p>

      <h2>11. Ley aplicable</h2>
      <p>Estos términos se rigen por las leyes de la República Argentina.</p>
    </PaginaLegal>
  );
}

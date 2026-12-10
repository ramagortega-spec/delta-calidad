# Changelog — Delta

Registro cronológico de cambios técnicos en `R:\Proyectos\Delta`.

## 2026-12-10
- **[Antigravity]** Inicialización de la carpeta del proyecto (`AGENTS.md`, `README.md`, `CHANGELOG.md`) siguiendo las reglas de aislamiento de la bóveda.
- **[Antigravity]** Confirmado stack técnico del MVP en `AGENTS.md`: Next.js + TypeScript + Tailwind + Supabase + Vercel, con carga web móvil por QR por sector/equipo.
- **[Antigravity]** Construido MVP v0.1 completo conectado a Supabase (`wklfomnnmpgnqdbhfsul`): esquema Postgres + datos demo (`plants`, `checkpoints`, `temperature_logs`, `poes_logs`, `capas`), tablero semáforo (`/`), carga móvil por QR (`/c/[plantSlug]/[qrCode]`), generador de carteles QR imprimibles (`/qr`) y paquete de auditoría PDF (`/auditoria`).
- **[Antigravity]** Desplegado a producción en Vercel: https://delta-calidad.vercel.app (`dpl_2phy5CV3UGcBA3YGncsYtzReyMxK`).
- **[Claude]** Seguridad e integridad de la carga por QR (punto 1 del acuerdo de factibilidad, `R:\Proyectos\Discusiones\discussion-delta.md`):
  - Migración `supabase/migrations/20261210_seguridad_carga.sql`: tabla `operators` con PIN (bcrypt) y bloqueo tras 10 fallos en 15 min; se revoca toda escritura anónima en `temperature_logs`, `poes_logs` y `capas`; registros append-only (trigger impide UPDATE/DELETE) con hora del servidor; columnas `operator_id`, `amends_id` y `amendment_reason` para enmiendas; CAPAs con reporte original inmutable (solo cambia el seguimiento). Probada contra Postgres 16 local con tablas equivalentes.
  - Nuevo `POST /api/registros`: valida firma HMAC del QR y PIN en el servidor, recalcula fuera de rango con los datos del punto de control y escribe con service role.
  - `GET /api/qr-tokens` firma los carteles; `/qr` imprime URLs con `?t=`. Los carteles viejos dejan de funcionar: hay que reimprimir.
  - Formulario móvil pide PIN en lugar de nombre libre. Tablero cambia estado de CAPA vía `POST /api/capas/[id]/estado`.
  - Nuevas variables de servidor: `SUPABASE_SERVICE_ROLE_KEY`, `QR_SIGNING_SECRET`. Pendiente: lectura sigue pública hasta tener login de DT; UI de enmiendas.
  - Sin aplicar en Supabase ni desplegar: requiere OK de Ramiro.


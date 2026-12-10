# Changelog — Delta

Registro cronológico de cambios técnicos en `R:\Proyectos\Delta`.

## 2026-12-10
- **[Antigravity]** Inicialización de la carpeta del proyecto (`AGENTS.md`, `README.md`, `CHANGELOG.md`) siguiendo las reglas de aislamiento de la bóveda.
- **[Antigravity]** Confirmado stack técnico del MVP en `AGENTS.md`: Next.js + TypeScript + Tailwind + Supabase + Vercel, con carga web móvil por QR por sector/equipo.
- **[Antigravity]** Construido MVP v0.1 completo conectado a Supabase (`wklfomnnmpgnqdbhfsul`): esquema Postgres + datos demo (`plants`, `checkpoints`, `temperature_logs`, `poes_logs`, `capas`), tablero semáforo (`/`), carga móvil por QR (`/c/[plantSlug]/[qrCode]`), generador de carteles QR imprimibles (`/qr`) y paquete de auditoría PDF (`/auditoria`).
- **[Antigravity]** Desplegado a producción en Vercel: https://delta-calidad.vercel.app (`dpl_2phy5CV3UGcBA3YGncsYtzReyMxK`).

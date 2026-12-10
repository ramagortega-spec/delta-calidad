# AGENTS.md — Reglas para agentes en Delta (código)

## Proyecto
Delta: sistema de calidad alimentaria sin papel + IA (BPM, POES, controles diarios, CAPAs y paquete PDF de auditoría) para PyMEs alimentarias y Directores Técnicos (DTs). Diseño, negocio y decisiones viven en la bóveda de Ramiro: `01-notas/proyectos/Delta/` (`R:\Bovedas\Segundo Cerebro`).

## Reglas
- Esta carpeta es solo para código, assets, tareas técnicas y `CHANGELOG.md` de Delta. Nada de Alfa, Gamma ni otros proyectos.
- Las decisiones de diseño, negocio, precios y validación se anotan en la bóveda, no acá.
- Interfaz diseñada para ser internacionalizable desde el inicio (ES por defecto en MVP, preparada para EN al escalar a USD). Documentación técnica, commits y changelog en español.
- Ramiro decide producto y valida con clientes reales. Si un cambio altera el alcance del MVP, proponerlo antes de implementarlo.
- Registrar cada cambio relevante en `CHANGELOG.md` con fecha y autor (`Ramiro` / `Claude` / `Antigravity`).
- Stack técnico: Next.js (App Router) + TypeScript + Tailwind CSS + Supabase (Postgres/Auth/Storage) + Vercel. Carga de operarios en MVP vía web móvil con QR por sector/equipo (WhatsApp en Fase 2).

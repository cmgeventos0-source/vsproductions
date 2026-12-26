<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Stack y contexto del proyecto
- Frontend/Server: Next.js (consultar `node_modules/next/dist/docs/` antes de usar APIs o convenciones).
- Persistencia y Auth: Supabase (PostgreSQL, RLS, Auth SSR, Storage, Edge Functions).
- Agentes locales en `.agents/agents/` (`explorer`, `designer`, `architect`, `coder`, `reviewer`, `db-guardian`).

## Reglas de Next.js + Supabase SSR
- Usa el cliente SSR adecuado por contexto (browser client solo en Client Components; server client en Server Components, Server Actions y Route Handlers).
- Valida la sesión en servidor (`supabase.auth.getUser()`) para cualquier operación protegida; nunca confíes solo en datos enviados por el cliente ni en el estado de UI.
- Prohibido importar o exponer `SUPABASE_SERVICE_ROLE_KEY` en código cliente o bundles públicos; úsalo solo en servidor/Edge Functions con validación explícita de permisos o firma.
- Server Actions y Route Handlers deben validar entradas, manejar errores sin filtrar stacktraces ni PII y mantener idempotencia en operaciones críticas (pagos, cierres, webhooks).

## Persistencia (Supabase / PostgreSQL)
- Toda tabla de usuario debe tener RLS habilitado y políticas explícitas (`auth.uid()` / roles). Prohibido usar `USING (true)` en escritura o deshabilitar RLS para pasar pruebas.
- En funciones `SECURITY DEFINER`, fija siempre `search_path`.
- Todo cambio de esquema va en migraciones SQL versionadas (considerando rollback y locks en tablas grandes). Tras cambios de esquema, regenera tipos TypeScript (`supabase gen types`).
- Consultas: proyecta solo las columnas necesarias (evita `select('*')`), pagina listas, evita N+1 y usa RPC/transacciones SQL para escrituras multi-tabla o cálculos de saldos/cierres.

## UI y accesibilidad (cuando aplica)
- Reutiliza primero componentes, tokens y patrones existentes antes de crear nuevos.
- Cubre siempre estados reales: `loading` (skeleton/reserva de espacio), `empty` (causa + acción), `error` (recuperable), `overflow`, `disabled` y foco visible/navegación por teclado.

## Higiene de tokens y protocolo de agentes (Antigravity CLI)
- Lee y edita únicamente los archivos referenciados (`@`) o autorizados en `Allow`; no pegues archivos completos cuando basta un delta/diff.
- Cero saludos, relleno narrativo ni refactors cosméticos fuera de alcance.
- Entre cambios de agente, transfiere solo el `HANDOFF` compacto (`TASK`, `FACTS`, `DECISION`, `STATE`, `NEXT`) y ejecuta `/clear` al cerrar cada micro-tarea.
- Definición de hecho: código/migración en `Allow`, tipos alineados, pruebas/typecheck/lint reportados (`PASS/FAIL/NO_RUN`), verificación de RLS/seguridad y riesgos residuales explícitos.


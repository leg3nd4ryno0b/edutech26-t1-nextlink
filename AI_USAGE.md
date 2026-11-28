# Uso de IA (AI_USAGE)

## 1. IA dentro del producto (en construcción)
- **Modelo:** OpenAI gpt-5-mini, en el nodo AI Agent de n8n.
- **Qué hará:** responderá las preguntas del docente, armará planes de intervención citando la base de conocimiento (`data/kb/`) y redactará recordatorios.
- **Límites de diseño:**
  - La IA **no detecta ni decide**. La detección usa reglas fijas (`src/reglas.mjs`).
  - **No se envía nada sin la confirmación escrita del docente.** Esa verificación irá en el subworkflow `SW-enviar` (en construcción), no en el prompt.
  - Las herramientas solo le entregan códigos EST, materias, notas y pendientes. No entregan nombres, necesidades educativas, datos del representante, pensiones ni información del DECE.
  - Lo que el docente escriba en el chat sí llega a OpenAI.

## 2. IA usada para construir el proyecto

| Herramienta | Para qué |
|---|---|
| **Claude Code (Anthropic)**, con subagentes: Opus planifica y revisa, Sonnet programa, Haiku busca | Investigación legal e institucional, arquitectura, código de `src/`, generación de datos, fichas de la base de conocimiento, borradores de documentación y diagrama |
| **Google Gemini (Deep Research)** | Dos informes de investigación: normativa ecuatoriana sobre datos e IA en colegios, e información pública de Eight Academy |

## 3. Detalle por archivo

"Revisado por" se llena solo cuando la revisión ya se hizo.

| Archivo | Hecho por IA | Revisado por | Qué cambió el equipo |
|---|---|---|---|
| `README.md` | Borrador (Claude) | _pendiente_ | El problema, el flujo y los hallazgos vienen de las entrevistas |
| `docs/entrevistas/resumen.md` | Redacción a partir de las notas del equipo (Claude) | _pendiente_ | Las respuestas son del equipo; la IA solo ordenó el texto |
| `docs/arquitectura.svg` / `.png` | Diagrama (Claude) | _pendiente_ | — |
| `src/reglas.mjs`, `src/reglas.test.mjs` | Código (Claude) | _pendiente_ | Reglas tomadas de las entrevistas (5 días hábiles, tope 7, flujo) |
| `src/generar-datos.mjs`, `src/generar-datos.test.mjs` | Código (Claude) | _pendiente_ | Escenario de la demo |
| `src/kb-buscar.mjs`, `src/build-kb.mjs`, `src/kb-buscar.test.mjs` | Código (Claude) | _pendiente_ | — |
| `dist/kb-tool.js` | Generado por `src/build-kb.mjs` | — | — |
| `data/kb/*.md` (12 fichas) | Redacción (Claude) | _pendiente_ | KB-R1 a KB-R4 vienen de las entrevistas; KB-R5 está por verificar |
| `data/README.md`, `data/seed/*` | Generados por script (Claude) | _pendiente_ | — |
| `n8n/README.md`, `n8n/*.json` | Borrador (Claude); workflows en construcción | _pendiente_ | — |
| `PRIOR_WORK.md`, `AI_USAGE.md`, `.env.example`, `package.json`, `LICENSE`, `.gitignore`, `.gitattributes` | Borrador (Claude) | _pendiente_ | — |
| `src/panel.mjs`, `src/build-panel.mjs`, `src/panel.test.mjs`, `data/panel/*` | Código y datos generados (Claude) | _pendiente_ | — |
| `n8n/W-aprobar.json`, `src/w-aprobar.test.mjs` | Workflow y pruebas (Claude) | _pendiente_ | — |
| `sqlserver/README.md`, adaptación de los scripts a Azure SQL | Guía y despliegue en Azure (Claude) | _pendiente_ | — |
| `alternativas/supabase/*` (propuesta alternativa, no usada) | SQL, generador y guía (Claude) | _pendiente_ | El equipo eligió SQL Server |
| Web del docente: login y chat (repo `eight-academy-student-studio`) | Interfaz generada con Lovable; login y chat con Claude | _pendiente_ | — |
| Workflows `W-login`, `W-agente-web` (n8n Cloud) | _completar por quien los hizo_ | _pendiente_ | — |
| Investigación legal (notas internas, no están en el repo) | Claude + Gemini | Equipo | Todo lo legal del README está marcado como "lectura preliminar, por verificar con un abogado" |

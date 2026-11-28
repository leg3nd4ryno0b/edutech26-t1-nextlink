# Seguimiento Docente: un agente de IA para nivelar a quienes se quedan atrás

**Equipo NextLink** · Track **T1: Problemáticas de la educación** · Hackatón EduTech n8n 2026, Eight Academy (Quito)

> Objetivo: que el docente pregunte "¿quiénes están peor?" y reciba en segundos la respuesta, un plan de intervención y recordatorios listos para enviar con un "confirmo".

## Problema

En Eight Academy, cuando un estudiante baja sus notas, falta o no entrega una tarea, el docente hace todo a mano:
1. Revisa las calificaciones y los pendientes en la plataforma académica.
2. Controla el plazo de **5 días hábiles** que tiene el estudiante para entregar.
3. Decide a quién avisar y en qué orden: mentoría, coordinación académica, padre o DECE.
4. Redacta cada mensaje.

Es trabajo repetitivo y crece con cada curso a su cargo. En la segunda sesión de entrevistas (D4) surgió la necesidad de **nivelar a los estudiantes que se quedan atrás**, a quienes se describió como "la última rueda del tren", y de **automatizar** ese seguimiento.

**Pregunta del track:** ¿qué impide que un estudiante aprenda, permanezca o se sienta bien en el colegio? → **Nuestra hipótesis: que nadie se entera a tiempo de que necesita ayuda y que el docente no tiene tiempo para actuar.**

## Usuario

- **Usuario principal: el docente** de Eight Academy. Pregunta, decide, aprueba y envía.
- **Beneficiario: el estudiante**, que recibe apoyo antes de reprobar.
- **Otros actores:**
  - los padres, que reciben avisos;
  - mentoría y coordinación académica, que reciben los escalamientos;
  - el DECE, que interviene solo por decisión humana;
  - el colegio y su administración, interesados en mejores resultados académicos.

## Evidencia

| Fuente | Hallazgo | Estado |
|---|---|---|
| **Entrevistas a 3 docentes de Eight Academy** (D1–D3, anónimos) | El seguimiento sigue este orden: **nota → docente → mentoría → coordinación académica → padre → DECE** | ✅ trabajo de campo |
| Entrevistas D1–D3 | Si el estudiante **falta o no entrega**, tiene **5 días hábiles** para entregar | ✅ trabajo de campo |
| Entrevistas D1–D3 | Si entrega **atrasado por olvido**, se califica **sobre 7** | ✅ trabajo de campo |
| Entrevistas D1–D3 | El docente lleva ese control a mano: plazos, nota máxima y a quién avisar | ✅ trabajo de campo |
| Segunda sesión (D4) | Objetivo: nivelar a quienes se quedan atrás y automatizar el proceso. El actor principal es el docente | ✅ trabajo de campo |
| [Sitio oficial de Eight Academy](https://eightacademy.ec/runachay/) | Tareas, recursos y comunicados a familias se manejan en **Runachay** | ✅ público |
| [Banco Mundial: ensayo aleatorizado en 4.000 escuelas de Guatemala](https://www.worldbank.org/en/brief/2025/10/30/guatemala-scalable-early-warning-systems-for-school-dropout-prevention) | Un sistema de alerta temprana redujo el abandono en la transición primaria–secundaria: 1,3 puntos porcentuales (≈4 % relativo) en las escuelas asignadas, con un costo menor a USD 3 por estudiante | ✅ fuente oficial |

Resumen de las entrevistas: [`docs/entrevistas/resumen.md`](docs/entrevistas/resumen.md).

## Solución

> **Estado (sábado madrugada):**
> - ✅ **En este repo** (`npm test`, 70 pruebas): reglas de detección, generador de datos sintéticos, base de conocimiento y buscador, lógica del panel (`src/panel.mjs`) y workflow de aprobación (`n8n/W-aprobar.json`).
> - ✅ **En n8n Cloud:** inicio de sesión del docente (`W-login`, contraseña con hash PBKDF2 y token de 8 h) y agente del docente (`W-agente-web`), que valida el token antes de responder. _Pendiente exportarlos a `n8n/`._
> - ✅ **Web del docente:** código en [`web/`](web/) (copia del proyecto de Lovable `eight-academy-student-studio`, commit 97c4e53). Incluye inicio de sesión, Hoy, lista de Estudiantes con filtros, ficha, asistente y mensajes por aprobar. Para correrla: `cd web && npm install && npm run dev`.
> - ✅ **Base académica en Azure SQL Database** (`NextLinkSeguimiento`): modelo, datos sintéticos, procedimientos por docente y los 3 casos de la demo. Conexión y scripts en [`sqlserver/`](sqlserver/README.md).
> - 🛠️ **En construcción:** webhook del panel sobre la base (n8n ya se conecta a Azure SQL), las pantallas de la web con datos reales y el MCP.
> - 📁 `alternativas/supabase/` es una **propuesta alternativa, no usada** (PostgreSQL con permisos por docente). La base elegida es SQL Server.

Un **agente de IA para el docente**, construido en **n8n**, que responderá con los datos de sus cursos y conocerá las reglas del colegio.

| El docente podrá preguntar… | El agente deberá… |
|---|---|
| "¿Qué estudiantes están peor en mi materia?" | Dar un ranking de riesgo con el motivo de cada caso (p. ej. "EST-042: 5,86, baja de 6,37 a 5,31, día 4 de 5") |
| "¿Qué grupo tiene peor desempeño?" | Comparar sus grupos (curso y paralelo) por promedio y por número de estudiantes bajo 7 |
| "Dame un plan de intervención para 10mo A" | Armar un plan de 2 semanas con la **base de conocimiento** (refuerzo, tutoría entre pares, re-entrega en 5 días, cuándo escalar), citando las fichas que usó |
| "Manda recordatorios a los que tienen pendientes" | Preparar los mensajes y **enviarlos solo cuando el docente escriba «confirmo»** |
| "¿Qué hago con EST-093?" | Explicar en qué nivel del flujo está el caso y cuál sería el siguiente paso. Pasar al DECE es siempre **decisión del docente** |

**Cómo se decide quién está en riesgo:** con **reglas fijas y transparentes**, no con puntajes predictivos. Las reglas, con sus pruebas, están en [`src/reglas.mjs`](src/reglas.mjs):
- promedio bajo 7;
- tendencia a la baja;
- tareas pendientes dentro de los 5 días hábiles;
- entrega tardía por olvido (nota máxima 7);
- faltas.

## Arquitectura

![Arquitectura](docs/arquitectura.png)

| Pieza | Tecnología | Estado |
|---|---|---|
| Datos de la demo | Dataset ficticio oficial, transformado con `src/generar-datos.mjs` y `src/reglas.mjs` | ✅ |
| Base de conocimiento ("RAG ligero") | 12 fichas en `data/kb/`: 4 reglas del colegio (entrevistas), 1 norma MinEduc por verificar y 7 estrategias de intervención. Se buscan por palabras clave (`src/kb-buscar.mjs`) | ✅ |
| Almacenamiento | Data Tables de n8n: `resumen`, `pendientes`, `envios` | 🛠️ |
| Agente | n8n Chat Trigger + AI Agent (OpenAI gpt-5-mini) con memoria | 🛠️ |
| Herramientas del agente | `ranking_riesgo`, `comparar_grupos`, `detalle_estudiante`, `pendientes`, `buscar_kb`, `enviar_mensaje` | 🛠️ |
| Notificaciones | Telegram (un chat de demo), solo después de la confirmación del docente | 🛠️ |
| Interfaz | Chat del agente + panel del docente (top-5 en riesgo, grupos, envíos, "Lo que ve la IA") | 🛠️ |
| MCP de notas | MCP Server Trigger de n8n: expondrá las herramientas de consulta (solo lectura) a otros asistentes de IA | 🛠️ |

Workflows: [`n8n/`](n8n/README.md).

## Datos y privacidad

- **Solo datos sintéticos.** Usamos el dataset ficticio oficial (estudiantes EST-###). No hay datos reales de estudiantes, familias ni docentes. Ver [`data/README.md`](data/README.md).
- **No accedemos a Runachay ni usamos credenciales de nadie.** Según nuestra lectura preliminar (por verificar con un abogado), acceder sin autorización del colegio podría vulnerar la LOPDP y el COIP (art. 234). En la demo, el MCP lee el dataset ficticio. En un uso real, el colegio, como responsable de los datos, tendría que autorizar una API oficial o la carga de un CSV exportado.
- **Minimización.** Las herramientas solo le entregan a la IA códigos EST, materias, notas y pendientes, sin nombres, necesidades educativas, datos del representante, pensiones ni información del DECE. Lo que el docente escriba en el chat sí llega a OpenAI.
- **El docente decide.** Las reglas detectan, la IA explica y redacta, y nada se envía sin su confirmación.

## Cómo correrlo

Requisito: **Node 22 o superior**, sin dependencias.

```bash
# 1. Descarga y descomprime el dataset ficticio oficial:
#    https://edutech-hackathon-2026.netlify.app/dataset-ficticio-colegio.zip
# 2. Pruebas (reglas, datos y base de conocimiento).
#    Sin DATASET_DIR, la prueba del generador se omite.
DATASET_DIR=<ruta>/dataset-ficticio-colegio npm test
# 3. Regenerar data/seed/ (determinista)
node src/generar-datos.mjs --dataset <ruta>/dataset-ficticio-colegio
# 4. Generar el código de la herramienta buscar_kb (dist/kb-tool.js)
node src/build-kb.mjs
```

_La importación de los workflows en n8n se documentará en el checkpoint 2._

## Equipo

| Integrante | Rol |
|---|---|
| Julián | Agente de IA en n8n, MCP e integración |
| Cristopher | Agente de IA en n8n, problema, entrevistas y pitch |
| Isaac | Base de datos: dataset, reglas de detección y casos de demo |
| Esteban | Apoyo |

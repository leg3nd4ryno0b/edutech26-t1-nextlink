# Datos que carga n8n (W0-siembra)

**Todos los datos de este repositorio son sintéticos.** No hay datos reales de estudiantes, familias ni docentes. Los estudiantes se identifican solo con códigos `EST-###` y los docentes con `DOC-##`.

Estos CSV son los que usa la demo en vivo de n8n. Son distintos de `data/seed/`, que genera `src/generar-datos.mjs`.

## Origen

| Archivo | Origen |
|---|---|
| Dataset base (no está en el repo) | [Dataset ficticio oficial del hackatón](https://edutech-hackathon-2026.netlify.app/dataset-ficticio-colegio.zip): 240 estudiantes ficticios, notas, asistencia, horarios y docentes. |
| `resumen.csv` | Generado por el equipo con [`src/datos/generar-resumen.mjs`](../../src/datos/generar-resumen.mjs) a partir del dataset oficial. Una fila por estudiante, materia y docente: notas p1–p3 del primer quimestre, promedio, tendencia, faltas injustificadas, motivos de alerta y nivel del flujo. 1.680 filas. |
| `pendientes.csv` | **Sintético, generado por el equipo** con el mismo script. El dataset oficial no trae tareas, así que los pendientes (tarea no entregada o falta, con su plazo de 5 días hábiles) se generan de forma determinista para estudiantes con promedio menor a 7, más 4 casos fijos para la demo de DOC-01 (EST-092, EST-093, EST-096, EST-100). 155 filas. Fecha de referencia: 2026-01-15. |
| `kb-fichas.json` | Base de conocimiento del agente. Las reglas `KB-R1` a `KB-R5` salen de entrevistas a 3 docentes (anónimos, D1–D3). Las estrategias `KB-01` a `KB-07` son un borrador del equipo basado en práctica docente general. |

## Reglas usadas para generar los datos

- Nota baja: promedio menor a 7/10.
- Tendencia: `sube` o `baja` si la diferencia entre p3 y p1 es mayor a 0,3; si no, `estable`.
- Faltas reiteradas: 6 o más faltas injustificadas.
- Plazo: 5 días hábiles desde la falta o la tarea no entregada.

## Cómo regenerarlos

```bash
# 1. Descarga y descomprime el dataset ficticio oficial en ./dataset
# 2. Genera resumen.csv y pendientes.csv en ./data
node src/datos/generar-resumen.mjs ./dataset ./n8n/datos
```

## Cómo llegan a n8n

El workflow `n8n/W0-siembra.json` descarga `n8n/datos/resumen.csv` y `n8n/datos/pendientes.csv` de la rama `main` de este repositorio y llena las tablas de n8n `nl_resumen` y `nl_pendientes`. También crea vacías `nl_envios` y `nl_borradores`.

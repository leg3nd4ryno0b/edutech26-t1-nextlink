# Datos de Seguimiento Docente

**Todos los datos de esta carpeta son sintéticos.** No corresponden a ninguna persona real.

## Origen

Partimos del dataset oficial del hackatón ("Dataset ficticio de un colegio", EduTech 2026): 240 estudiantes de 8vo EGB a 3ro BGU, dos paralelos por curso, año lectivo 2025-2026, con corte en enero de 2026. Es un dataset sintético, generado con semilla fija y publicado como dominio público (CC0).

## Qué derivamos

`src/generar-datos.mjs` lee ese dataset y escribe `data/seed/`:

| Archivo | Origen | Contenido |
| --- | --- | --- |
| `estudiantes_min.csv` | derivado de `estudiantes.csv` | solo `codigo`, `curso`, `paralelo` (los 240) |
| `notas_q1.csv` | derivado de `notas.csv` | solo quimestre 1, los 240 estudiantes: `docente, est, curso, paralelo, materia, parcial, fecha, nota` |
| `faltas.csv` | derivado de `asistencia.csv` | solo `falta_injustificada`: `docente, est, curso, paralelo, materia, fecha` |
| `tareas.csv` | **generado por nosotros** | tareas sintéticas de los 240 estudiantes, últimas 6 semanas: `tarea_id, curso, paralelo, materia, est, fecha_limite, fecha_entrega, estado` |
| `resumen.csv` | **calculado** con `src/reglas.mjs` | una fila por estudiante y materia (1.680 filas), con `docente` (ver abajo) |
| `pendientes.csv` | **calculado** | una fila por tarea no entregada: `docente, est, curso, paralelo, materia, tarea_id, fecha_limite, dia_plazo, estado` |
| `casos_demo.json` | **generado por nosotros** | los 4 casos del escenario de DOC-01 (A, B, C, D), su bitácora, los borradores por nivel y los promedios por grupo |

El seed pesa unos 1,47 MB (tareas ~0,89 MB). `tareas.csv` no trae `fecha_asignada` (es `fecha_limite` menos 5 días hábiles) para caber en el presupuesto de ~1,5 MB y en un POST a n8n. Las tareas se recortaron a las últimas 6 semanas. n8n solo necesita `resumen.csv` y `pendientes.csv`; los otros archivos son la base de esos cálculos.

### Docente

`docente` (DOC-##) sale de `horarios.csv`: cada curso + paralelo + materia tiene un único docente (el script falla si hubiera más de uno). DOC-01 enseña Matemática en los seis paralelos A (8vo EGB a 3ro BGU); el script lo verifica contra `horarios.csv` y `docentes.csv` (de este último solo lee `codigo` y `materia_principal`, nunca el nombre). `docente` está en `resumen.csv`, `pendientes.csv`, `notas_q1.csv`, `faltas.csv` y `casos_demo.json`.

### resumen.csv

Se calcula con las funciones de `src/reglas.mjs` (`detectar`, `diaPlazo`, `siguienteNivel`) a `hoy = 2026-01-15`; el generador no duplica esa lógica.

| Columna | Significado |
| --- | --- |
| `docente`, `est`, `curso`, `paralelo`, `materia` | identificadores |
| `p1`, `p2`, `p3`, `promedio` | notas de los 3 parciales del quimestre 1 y su media (2 decimales) |
| `tendencia` | `baja` si P3 - P1 <= -0,5; `sube` si >= +0,5; `estable` en otro caso |
| `pendientes` | tareas no entregadas (vencidas y sin entrega) en las últimas 6 semanas |
| `faltas` | faltas injustificadas (asignadas a la primera clase del día) |
| `motivos` | separados por el carácter barra vertical. Los de `detectar` (`nota_baja`, `tarea_no_entregada`, `falta_injustificada`, `entrega_tardia_olvido`) y los visibles de prioridad: `promedio_bajo` (promedio < 7), `tendencia_baja`, `pendientes` (hay pendientes y no hay caso de tarea) y `faltas_reiteradas` (3 o más) |
| `dia_plazo` | día del plazo de 5 días hábiles del caso más urgente (vencido primero, luego el día mayor); 0 si no hay caso |
| `nivel` | 0 docente, 1 mentoría, 2 coordinación, 3 padre, 4 DECE |
| `estado` | `abierto`, `vencido`, `informativo` (solo entrega tardía por olvido: ya entregada, tope 7, sin plazo ni propuesta) o `sin_caso` |
| `propuesta` | `ninguna`, `escalar` o `dece` (desde nivel padre, con confirmación humana) |

No hay puntaje predictivo: la prioridad se explica solo con estas reglas visibles.

### pendientes.csv

Solo tareas con estado `no_entregada` (las `pendiente` aún no vencen y no se listan). Para los recordatorios de DOC-01: `docente = DOC-01`, `materia = Matemática`, `estado = en_plazo`. `dia_plazo` cuenta los días hábiles desde la fecha límite de la tarea (día 1 = primer día hábil posterior); `estado` es `en_plazo` (día 5 o menos) o `vencido`. En `resumen.csv` el `dia_plazo` de un estudiante en nivel padre (6) es el día dentro del plazo del nivel actual, no desde la tarea original.

### Fechas de los parciales (mapeo fijo)

El dataset oficial no trae fecha de las notas. Asignamos una fecha fija a cada parcial del quimestre 1:

| Parcial | Fecha |
| --- | --- |
| P1 | 2025-10-10 |
| P2 | 2025-11-21 |
| P3 | 2026-01-09 |

Como P3 cae dentro de los últimos 10 días hábiles de la fecha de demo (2026-01-15), una nota de P3 menor a 7 abre un caso `nota_baja`.

### Materia de las faltas

La asistencia oficial es diaria, sin materia. Para cumplir la forma que esperan las reglas, cada falta se asocia a la primera clase de ese día según `horarios.csv` (curso, paralelo y día de la semana). Las faltas del dataset terminan en diciembre de 2025, así que quedan fuera de la ventana de 10 días hábiles y no abren casos en la demo.

## Las tareas son sintéticas

El dataset oficial no trae tareas. Las generamos nosotros: una tarea por semana y materia para cada estudiante, desde el 2025-09-01 hasta el 2026-01-16 (en el seed solo se conservan las asignadas desde el 2025-12-01, las últimas 6 semanas), con fecha límite 5 días hábiles después de la asignación. Usamos un generador pseudoaleatorio con semilla fija, así que la salida es idéntica en cada ejecución. La mayoría son `entregada`; hay `tardia_olvido`, `no_entregada` y `pendiente` (fecha límite de hoy o posterior). La probabilidad de `no_entregada` es mayor en quienes tienen notas bajas en esa materia.

Para la demo, el script fuerza un escenario de **DOC-01, Matemática, 10mo EGB A** (hoy = 2026-01-15):

- **10mo EGB A es el peor grupo de DOC-01** en Matemática por promedio. El dataset original lo tiene en 7,82; el script resta una constante a sus notas de Matemática del quimestre 1 (mínimo 0) hasta dejarlo al menos 0,4 por debajo del siguiente peor grupo: queda en 6,92 frente a 7,33 de 1ro BGU A, y el mejor es 3ro BGU A con 8,03. Es el único ajuste a notas reales y está declarado aquí.
- **Tres estudiantes con una tarea pendiente dentro del plazo**: A (EST-096, día 4), B (EST-100, día 5 de 5) y D (EST-092, día 2). Sus casos están abiertos y los borradores al estudiante quedan pendientes de aprobación.
- **Un estudiante en nivel padre, vencido, con propuesta DECE**: C (EST-093). Pasó por docente, mentoría y coordinación; la derivación al DECE usa una plantilla neutra, sin IA, y exige confirmación del docente.
- Los demás estudiantes de DOC-01 Matemática no tienen tareas no entregadas dentro de la ventana de 10 días hábiles ni entregas tardías vencidas, así que esos tres son los únicos pendientes en plazo del docente y C el único caso vencido. Siguen existiendo casos `nota_baja` abiertos, que son naturales en el dataset.

Los borradores son neutros, en español, y usan solo códigos EST. `casos_demo.json` guarda los 4 casos, la bitácora de C y los borradores de los cinco niveles.

## Solo quimestre 1

Usamos únicamente el quimestre 1 porque el corte de datos es enero de 2026: el quimestre 2 está incompleto y es incoherente con ese corte, así que no lo usamos.

## Feriados

Los días hábiles son de lunes a viernes. **No se consideran feriados** (por ejemplo, 1 de enero cuenta como día hábil). Es una simplificación declarada.

## Qué datos NO usamos

No entran al sistema ni a esta carpeta: nombres, necesidades educativas, representantes, becas ni pensiones. Los estudiantes se identifican solo por su código (EST-###), y los borradores de mensajes usan solo esos códigos.

## Regenerar

```
node src/generar-datos.mjs --dataset <ruta-al-dataset> [--out <carpeta>]
node src/generar-datos.mjs --dataset <ruta-al-dataset> --seed-url <url-webhook-siembra> [--reset]
```

Sin flags solo escribe archivos en `data/seed/` (o en `--out`). La salida es determinista: dos ejecuciones dan los mismos hashes sha256. Imprime los promedios de los grupos de DOC-01 y los códigos EST del escenario. `npm test` lo verifica. Con `--seed-url` hace POST de `{"tablas":{...}}` (incluye `resumen` y `pendientes`) al webhook de siembra; con `--reset` agrega `"reset":true`.

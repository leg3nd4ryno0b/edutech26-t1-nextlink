# Datos del panel del docente

**Datos sintéticos.** Solo códigos EST: sin nombres, necesidades educativas, representantes, becas ni pensiones.

Estos JSON permiten que la app de Lovable funcione sin servidor.

| Archivo | Contenido |
| --- | --- |
| `panel-DOC-01.json` | panel completo, salida de `construirPanel` |
| `lovable/students.json` | todos los estudiantes del docente, con las formas de la UI |
| `lovable/drafts.json` | borradores que esperan confirmación |

## Regenerar

```
npm run build:panel
node src/build-panel.mjs --docente DOC-01 --hoy 2026-01-15 [--out <carpeta>]
```

La salida es determinista. `npm test` falla si los JSON de `DOC-01` no coinciden con una generación nueva. `lovable/*.json` tiene nombre fijo: generar otro docente en la misma carpeta lo sobrescribe.

**Límite de `--hoy`:** el seed tiene corte 2026-01-15. Con otra fecha solo se recalculan los plazos de las tareas que ya están en `pendientes.csv`. El estado de los casos sigue siendo el del corte y no aparecen las tareas que vencieran después. El script muestra un aviso.

## Usar el módulo

`src/panel.mjs` no usa APIs de Node y solo importa `src/reglas.mjs`.

```js
import { construirPanel, filtrarRiesgo, detalleEstudiante, borradorRecordatorio, adaptarParaUI } from './panel.mjs';
const panel = construirPanel({ resumen, pendientes, notas, faltas, casos }, { docente: 'DOC-01', hoy: '2026-01-15' });
```

- En React, copia `panel.mjs` y `reglas.mjs` juntos (en TypeScript, activa `allowJs`; no hay archivo de tipos).
- En un Code node de n8n, pega el bloque pegable de `reglas.mjs` y después el de `panel.mjs`.
- Las entradas son arreglos de objetos como salen de los CSV. `casos` es el arreglo `casos` de `casos_demo.json`. Los números pueden venir como texto.
- El filtro por docente usa la columna `docente` en las cinco entradas. Una fila sin ella se ignora.
- Se admite una materia por estudiante para cada docente (así es el seed). Si hay dos, la función lanza un error.

| Selector | Resultado |
| --- | --- |
| `filtrarRiesgo(panel, {grupo, prioridad, texto})` | filas de `en_riesgo`; `grupo` es como `10mo EGB A`; `texto` ignora tildes y mayúsculas |
| `detalleEstudiante(panel, est)` | detalle, o `null` |
| `borradorRecordatorio(panel, est, {tarea_id}?)` | `{est, para, tarea_ids, texto, requiere_confirmacion: true}`. Devuelve `null` si el caso es de nivel DECE, si no hay entregas que recordar o si el código no existe |

Un caso es de **nivel DECE** si está en nivel 4, si propone `dece`, o si está en nivel Padre, vencido y sin propuesta `recuperar`. Ni la IA ni la app redactan mensajes para esos casos. La derivación usa la plantilla neutra de KB-R4 y la decide el docente.

## Qué significa "pendientes"

Todo sale de `pendientes.csv` (tareas `no_entregada`), con el plazo recalculado por `diaPlazo` de `reglas.mjs`:

- `pendientes_en_plazo`: día 5 o menos después de la fecha límite de la tarea.
- `entregas_vencidas`: día 6 o más.
- `lo_que_ve_la_ia.pendientes`: la suma de ambas.

**No coincide** con `explicacion` ni `payload_ia` de `casos_demo.json`: esos usan `detectar()`, que también cuenta las tareas `pendiente` (aún no vencidas). Por ejemplo, EST-096 aparece allí con 3 y aquí con 1. `resumen.pendientes` no se usa. El panel no copia textos libres de la tabla de casos.

Hay dos "días de plazo" distintos:

- en `no_entregados` y `pending`, el de la **tarea**;
- en casos, `en_riesgo` y `flujo`, el del **caso** en su nivel actual. EST-093: tarea en día 26, caso en día 6.

## Reglas de prioridad

Son reglas fijas y visibles. No hay puntajes ni predicciones.

| Prioridad | Se cumple si |
| --- | --- |
| `alta` | (promedio < 7 **y** (entrega en plazo **o** tendencia baja)), **o** una entrega vence hoy (día 5 de 5), **o** hay un caso en nivel Padre o superior y vencido |
| `media` | promedio < 7, **o** entrega en plazo |
| `baja` | tendencia baja, **o** último parcial (P3) < 7 |

- Gana la prioridad más alta. `razones_prioridad` lista las reglas cumplidas **de esa prioridad**.
- Quien no cumple ninguna no entra en `en_riesgo`. Esto incluye a quien **solo** tiene entregas vencidas (en el corte, EST-081 y EST-176). Siguen en `no_entregados` y en `estudiantes`.
- Orden: prioridad, luego promedio de menor a mayor y luego código.

## Forma de `panel-DOC-01.json`

| Campo | Forma |
| --- | --- |
| `meta` | `docente`, `materia`, `hoy`, `generado_con` |
| `kpis.estudiantes` | estudiantes del docente |
| `kpis.promedio_general` | media de los promedios Q1 (2 decimales) |
| `kpis.bajo_7` | estudiantes con promedio < 7 |
| `kpis.con_pendientes_en_plazo` | estudiantes únicos con alguna entrega en plazo |
| `kpis.vencen_hoy` | **entregas** en día 5 de 5 (0 en fin de semana) |
| `kpis.entregas_vencidas` | **entregas** vencidas sin entregar |
| `kpis.casos_listos_para_dece` | casos en nivel Padre que esperan la decisión sobre DECE |
| `grupos[]` (peor promedio primero) | `grupo`, `curso`, `paralelo`, `estudiantes`, `promedio`, `bajo_7`, `porcentaje_bajo_7` (0 a 100, 1 decimal), `evolucion: {p1,p2,p3}`, `pendientes_en_plazo` (entregas) |
| `en_riesgo[]` | `est`, `grupo`, `promedio`, `notas: {p1,p2,p3}`, `tendencia` (`baja`, `estable`, `sube`), `pendientes_en_plazo`, `entregas_vencidas`, `faltas` (número), `motivos[]`, `explicacion`, `prioridad`, `razones_prioridad[]` |
| `en_riesgo[]` (caso) | `nivel` y `nivel_nombre` (`null` sin caso abierto), `estado` (`abierto`, `vencido`, `informativo`, `sin_caso`), `dia_plazo` (0 sin caso), `siguiente_paso` |
| `no_entregados[]` | `est`, `grupo`, `tarea_id`, `fecha_limite` (de la tarea), `dia_plazo`, `dias_restantes` (0 si vence hoy o ya venció), `estado` (`en_plazo`, `vencido`), `vence_hoy`. Primero las que están en plazo, de la más urgente a la menos; luego las vencidas, de la más antigua a la más reciente |
| `flujo[]` (5 columnas, nivel 0 a 4) | `nivel`, `nombre`, `casos[]`. Solo casos `abierto` o `vencido`. La columna es el nivel registrado: nadie pasa solo a DECE |
| `flujo[].casos[]` | `est`, `grupo`, `caso_id`, `motivo`, `estado`, `dia_plazo`, `fecha_limite`, `propuesta`, `promedio`, `prioridad`, `siguiente_paso` |
| `estudiantes[est]` | `est`, `grupo`, `curso`, `paralelo`, `materia`, `promedio`, `notas`, `parciales[{parcial,fecha,nota}]`, `tendencia`, `faltas[]` (fechas), `tareas_pendientes[]` (como `no_entregados`) |
| `estudiantes[est]` (caso) | `caso` (`null`, o `caso_id`, `motivo`, `nivel`, `nivel_nombre`, `estado`, `dia_plazo`, `fecha_limite`, `propuesta`), `estado`, `explicacion`, `siguiente_paso`, `regla_principal` (o `null`) |
| `estudiantes[est].lo_que_ve_la_ia` | exactamente `est`, `materia`, `motivo` (`sin_caso` si no hay caso abierto), `notas` `[p1,p2,p3]`, `pendientes`, `dia_plazo` |

**Origen de los casos:** si la tabla `casos` tiene filas no informativas para un estudiante y materia, manda la tabla. Si no, el caso se reconstruye desde `resumen.csv`. Los reconstruidos tienen `caso_id: null`, y `fecha_limite` es `null` cuando no se puede deducir. Se muestra un solo caso principal por estudiante en `estudiantes` y `en_riesgo`; `flujo` muestra todos los abiertos.

## Forma para la UI: `lovable/students.json`

Salida de `adaptarParaUI(panel).students`. Orden: `attention`, `following`, `recovered`, `ok`; dentro de cada estado, por prioridad y luego por nota de menor a mayor.

| Llave | Forma |
| --- | --- |
| `code` | `EST-096` |
| `group` | `8.º A`, `9.º A`, `10.º A`; en bachillerato, `1.º BGU A` |
| `subject` | materia |
| `grade` | promedio Q1, número con hasta 2 decimales (JSON no guarda ceros finales: en pantalla usa `toFixed(2)`) |
| `absences` | faltas injustificadas en los datos |
| `trend` | `bajando`, `estable`, `mejorando` |
| `status` | `attention`, `following`, `recovered`, `ok` (ver abajo) |
| `reason` | frase corta de la regla principal. Sin prioridad: `Volvió a 7 o más`, `Sin alertas`, o el número de entregas vencidas |
| `day` | día 1 a 5 de la entrega en plazo o del caso abierto más urgente; 0 si no hay |
| `grades` | `[p1, p2, p3]`: **3 parciales** de una materia, no 5 materias |
| `priority` | `alta`, `media`, `baja` o `null` |
| `reasons` | reglas cumplidas (`[]` sin prioridad) |
| `explanation` | una línea en español |
| `level`, `levelName` | 0 a 4 y su nombre. **Sin caso abierto también es 0 / `Docente`**: lo aclara `nextStep` |
| `nextStep` | siguiente paso |
| `pending` | `[{id, dueDate, day, daysLeft, state: "en_plazo" o "vencido", dueToday}]`; `dueDate` es la fecha límite original de la tarea |
| `absenceDates` | fechas de las faltas |
| `aiView` | `lo_que_ve_la_ia`, o `null` en casos de nivel DECE (la IA no interviene) |

| `status` | Regla, en este orden |
| --- | --- |
| `attention` | prioridad `alta` |
| `following` | prioridad `media` o `baja` |
| `recovered` | sin prioridad, P1 o P2 < 7, P3 >= 7, promedio >= 7 y sin entregas pendientes ni vencidas |
| `ok` | el resto |

## Forma para la UI: `lovable/drafts.json`

Arreglo de `{id, code, recipient, reason, text}`. **Ninguno se envía sin la confirmación del docente.** El archivo no trae esa marca: la UI debe pedir confirmación siempre.

- Un borrador por cada entrega en plazo: `recipient` es `Estudiante EST-###`.
- Un borrador a `Familia de EST-###` por cada caso en nivel Padre que siga **abierto** (en el corte no hay ninguno).
- Si el siguiente paso es DECE no hay ningún borrador. Por eso EST-093 no tiene.

## Otros límites

- Las faltas son diarias en el dataset original y se asignan a la primera clase del día (ver `data/README.md`). Un docente solo ve las de los días en que su materia es la primera.
- No se descuentan feriados.

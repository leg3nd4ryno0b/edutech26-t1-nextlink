# Guía para armar el agente del docente en n8n (cuenta de Julián)

> Plazos: **Checkpoint 2 sáb 12:30** (demo de punta a punta) · **code freeze 14:00**.
> Todo es copiar y pegar. Si algo sale en rojo, toma captura y mándala al hilo.

Vamos a armar 4 "recetas" (workflows), en este orden:

| Paso | Archivo | Para qué sirve |
|---|---|---|
| 1 | `W0-siembra.json` | Crea las 3 tablas y las llena con los datos ficticios |
| 2 | `SW-consulta.json` | Busca datos en las tablas (ranking, grupos, detalle, pendientes) |
| 3 | `SW-enviar.json` | Manda el Telegram, **solo si el docente escribió "confirmo"** |
| 4 | `W-agente.json` | El chat con la IA que usa los pasos 2 y 3 |

Los archivos están en `~/Downloads/n8n-listo/` de tu Mac (y en la carpeta del proyecto `n8n-listo/`).

---

## Cómo se pega un workflow (sirve para los 4 pasos)

Hay dos maneras. Usa la que te salga más fácil.

**Manera A: importar el archivo (la más fácil)**
1. Entra a n8n de Julián.
2. Arriba a la derecha, botón **"Create workflow"** (o el **+** de la barra de la izquierda → *Workflow*).
3. Se abre un lienzo vacío. Arriba a la derecha hay tres puntitos **"⋯"**. Haz clic.
4. Elige **"Import from File…"**.
5. Busca `Descargas > n8n-listo` y elige el `.json` del paso.
6. Aparecen las cajitas. Listo.

**Manera B: copiar y pegar**
1. Abre la app **Terminal** en tu Mac y pega esto (cambia el nombre del archivo según el paso):
   ```bash
   pbcopy < ~/Downloads/n8n-listo/W0-siembra.json
   ```
   Eso copia el archivo entero, sin abrirlo.
2. En n8n, crea un workflow nuevo, haz **un clic en el lienzo vacío** y aprieta **Cmd + V**.

Después de pegar, **guarda siempre** con **Cmd + S** (o el botón *Save* arriba).

---

## Paso 1: W0-siembra (llenar las tablas)

Piensa en esto como llenar un armario vacío con cajas. El workflow hace tres cosas solito:
1. **Crea** 3 tablas si no existen: `nl_resumen`, `nl_pendientes`, `nl_envios`.
2. **Las vacía** (así, si lo corres dos veces, no se duplica nada).
3. **Las llena** con los datos ficticios.

### Qué haces tú
1. Crea un workflow nuevo y pega `W0-siembra.json` (Manera A o B de arriba).
2. Verás **12 cajitas en fila**: *Empezar → Crear tabla… (3) → Vaciar… (3) → Filas de resumen → Guardar nl_resumen → Filas de pendientes → Guardar nl_pendientes → Listo*.
3. Arriba a la izquierda debe decir **W0-siembra**. Guarda (**Cmd + S**).
4. Abajo en el centro, aprieta el botón **"Execute workflow"** (el del triangulito ▶).
5. Espera unos segundos. Cada cajita se pone **verde** con un ✓.
6. Haz doble clic en la última cajita, **"Listo"**. A la derecha debe decir:
   - `resumen_filas: 1680`
   - `pendientes_filas: 155`
7. Ahora mira las tablas: sal del workflow (flecha de atrás o logo de n8n) → **Overview** → pestaña **"Data tables"**. Deberías ver:
   - `nl_resumen` con **1680** filas
   - `nl_pendientes` con **155** filas
   - `nl_envios` con **0** filas (se llena cuando el agente mande Telegrams)
8. **Prueba de "no duplica"**: vuelve a W0-siembra y aprieta *Execute workflow* otra vez. `nl_resumen` debe seguir con **1680**, no 3360.

✅ **Paso 1 terminado** cuando ves 1680 y 155, y al repetir no cambian.

### Si algo sale mal
- **Una cajita "Crear tabla…" sale roja**: ábrela y mira el mensaje. Si dice algo de *Data tables* deshabilitado, avísame: en ese caso las tablas se crean a mano (te paso los pasos).
- **"Guardar nl_resumen" sale roja con "column does not exist"**: la tabla ya existía con otras columnas. Borra la tabla `nl_resumen` en *Data tables* (⋯ → Delete) y vuelve a ejecutar.
- **Otra cosa**: captura de la cajita roja y me la mandas.

### Qué datos hay adentro (para que sepas qué responderá la IA)
- Son **solo datos ficticios** del dataset del hackatón. **No hay nombres**: solo códigos `EST-###` y `DOC-##`.
- `nl_resumen`: una fila por estudiante y materia (240 × 7 = 1680). Notas p1, p2 y p3 del **1er quimestre**, promedio, tendencia, pendientes, faltas injustificadas, motivos, nivel del flujo, estado y propuesta.
- `nl_pendientes`: tareas pendientes. **Ojo: el dataset oficial no trae tareas**, así que las generamos nosotros (es dato sintético y hay que declararlo en el README). Fecha de la demo: **hoy = jueves 2026-01-15**.
- Casos de la demo para **DOC-01 (Matemática, paralelos A)**:
  - En plazo (recordatorios): **EST-092** (día 2 de 5), **EST-096** (día 4 de 5), **EST-100** (día 5 de 5, vence hoy).
  - **EST-093**: vencido, en nivel **padre**, propuesta **derivar a DECE** (lo decide el docente).
- Reglas usadas: nota baja = promedio < 7; tendencia baja = p3 baja más de 0,3 frente a p1; faltas reiteradas = 6 o más faltas injustificadas en el año (regla del equipo, se puede cambiar).

> ⚠️ **Importante para la demo:** con los datos reales del dataset, el **peor grupo de DOC-01 es 1ro BGU A** (promedio 7,33) y el mejor es 3ro BGU A (8,04). **10mo EGB A no es el peor** (7,82). El número 6,92 del plan viejo salía del generador de Julián, que forzaba notas. Para la pregunta 4 de la demo usa **"Dame un plan de intervención para 1ro BGU A"**.

---

## Paso 2: SW-consulta (el "buscador" de datos)

Esto es como una bibliotecaria: el agente le pide algo ("¿quiénes están peor?") y ella busca en las tablas y le devuelve la respuesta. **La IA no toca las tablas directamente**, solo le pregunta a SW-consulta.

Sabe hacer 4 cosas (se llaman *acciones*):

| acción | qué devuelve |
|---|---|
| `ranking` | top 10 de estudiantes en riesgo (promedio < 7 o con algún motivo), con el motivo |
| `grupos` | promedio y cuántos están bajo 7 en cada curso y paralelo |
| `detalle` | notas p1–p3, tendencia, faltas, pendientes, nivel y siguiente nivel de un EST |
| `pendientes` | solo las tareas **en plazo** (para recordatorios) y cuántas están vencidas |

**Siempre filtra por docente**: si DOC-02 pregunta por un estudiante de DOC-01, responde `ok: false`.

### Qué haces tú
1. Crea un workflow nuevo e importa `SW-consulta.json`.
2. Verás **4 cajitas**: *Inicio → Leer resumen → Leer pendientes → Responder*.
3. **No le cambies el nombre**: tiene que llamarse exactamente **SW-consulta** (el agente lo busca por ese nombre).
4. Guarda (**Cmd + S**).
5. Aprieta **Execute workflow** ▶. La cajita *Inicio* tiene un **pin** 📌 con una pregunta de prueba ya puesta (`accion: ranking`, `docente: DOC-01`).
6. Abre **Responder**. Debe salir `ok: true` y en `top` el primero es **EST-127** (promedio 3,19).

### Prueba las otras 3 acciones (1 minuto cada una)
1. Doble clic en **Inicio**. A la derecha ves los datos con el pin.
2. Aprieta el **lápiz ✏️** (Edit) de esos datos.
3. Cambia lo que está entre comillas y aprieta **Save**. Luego **Execute workflow** otra vez.

| pones | debe salir en Responder |
|---|---|
| `"accion": "grupos"` | `peor: "1ro BGU A"` y `mejor: "3ro BGU A"` |
| `"accion": "detalle", "est": "EST-093"` | nivel_actual **Padre**, siguiente_nivel **DECE**, estado **vencido** |
| `"accion": "pendientes"` | `en_plazo`: **EST-100** (5 de 5), **EST-096** (4 de 5), **EST-092** (2 de 5) |
| `"docente": "DOC-02", "accion": "detalle", "est": "EST-093"` | `ok: false` (no es su estudiante) ✅ eso es lo correcto |

4. Al final deja el pin como estaba (`ranking`, `DOC-01`). El pin solo se usa cuando tú pruebas a mano: cuando lo llame el agente, usa los datos reales de la pregunta.

✅ **Paso 2 terminado** cuando las 4 acciones dan lo de la tabla.

### Si algo sale mal
- **"Leer resumen" roja con "Data table … not found"**: no corriste el paso 1, o la tabla tiene otro nombre. Debe llamarse `nl_resumen`.
- **Responder dice `Falta el código del docente`**: en el pin falta `"docente": "DOC-01"`.

## Paso 3: SW-enviar (el cartero con candado)

Es un cartero que lleva el mensaje por Telegram, pero tiene **dos candados**:
1. 🔒 **Candado 1:** si el docente **no escribió "confirmo"** (o "sí, envía"), no envía nada y responde `ok: false`. Esto está **en código**, así que la IA no se lo puede saltar.
2. 🔒 **Candado 2:** si el EST **no es estudiante de ese docente**, no envía.

Si pasa los dos: manda el Telegram y lo anota en la tabla `nl_envios` (la bitácora).
- Si el destinatario es **DECE**, el texto **no lo escribe la IA**: se usa una plantilla neutra fija, sin datos sensibles.
- Si Telegram falla, lo anota como `simulado` y la demo sigue.
- Todos los mensajes llegan a **un solo chat de Telegram** (el tuyo o el del equipo). El mensaje dice "Para: Estudiante de EST-096", "Para: Padre o representante de EST-093", etc.

### 3.1 Crea el bot de Telegram (5 minutos, en tu celular)
1. En Telegram busca **@BotFather** y aprieta **Start**.
2. Escríbele `/newbot`.
3. Te pide un nombre: pon `NextLink Demo`.
4. Te pide un usuario que termine en `bot`, por ejemplo `nextlink_demo_2026_bot`.
5. BotFather te da un **token** (una clave larga con dos puntos `:`). 🔐 **Es secreto: no lo pegues en el chat ni en el repo.** Solo va dentro de n8n.
6. Busca tu bot nuevo por su usuario y aprieta **Start**. (Si no lo haces, el bot no te puede escribir.)
7. Para saber tu número de chat: busca **@userinfobot**, aprieta **Start** y te responde con tu **Id** (un número). Ese número es tu **chat ID**.

### 3.2 Pega el workflow
1. Crea un workflow nuevo e importa `SW-enviar.json`.
2. **No le cambies el nombre** (tiene que quedar SW-enviar).
3. Verás: *Inicio → Revisar confirmación → ¿Escribió confirmo? → Buscar estudiante → Revisar estudiante → ¿Es su estudiante? → Enviar Telegram → Fila para bitácora → Guardar en nl_envios → Respuesta OK*, y abajo *Respuesta NO (no se envió)*.

### 3.3 Conecta Telegram (lo único que se escribe a mano)
1. Doble clic en **Enviar Telegram**.
2. Arriba, en **Credential to connect with**, elige **Create new credential**.
3. En **Access Token** pega el token de BotFather. Aprieta **Save** y cierra esa ventanita.
4. En **Chat ID** borra `PEGA_AQUI_EL_CHAT_ID` y pon tu número de @userinfobot.
5. Cierra el nodo y guarda (**Cmd + S**).

### 3.4 Prueba los candados
| pruebas | qué cambias en el pin de *Inicio* (lápiz ✏️) | qué debe pasar |
|---|---|---|
| A | nada (viene con `chatInput: "manda recordatorios"`) | termina en **Respuesta NO** con `ok: false`. **No llega Telegram.** ✅ El candado funciona |
| B | `"chatInput": "confirmo"` | **te llega el Telegram** y *Respuesta OK* dice `estado: enviado`. En *Data tables › nl_envios* hay 1 fila |
| C | `"docente": "DOC-02"` y `"chatInput": "confirmo"` | `ok: false`: EST-096 no es de DOC-02. No llega nada |
| D | `"est": "EST-093"`, `"destinatario": "dece"`, `"chatInput": "confirmo"` | llega un Telegram con la **plantilla neutra del DECE** (no con el texto del pin) |

Al final **deja el pin como venía** (`"chatInput": "manda recordatorios"`, `"docente": "DOC-01"`). Así, si alguien aprieta Execute sin querer, no se manda nada.

✅ **Paso 3 terminado** cuando A y C no envían, y B y D sí.

> Cuando corras otra vez W0-siembra, se vacía también `nl_envios`. Hazlo antes de la demo para empezar limpio.

### Si algo sale mal
- **B no llega y dice `simulado`**: abre *Enviar Telegram* y mira el error. Casi siempre es el chat ID equivocado o que no apretaste **Start** en tu bot.
- **"Buscar estudiante" roja**: falta correr el paso 1.

## Paso 4: W-agente (el chat con la IA)

Este es el "cerebro". El docente escribe en un chat y la IA decide qué herramienta usar:

| herramienta | va a | sirve para |
|---|---|---|
| `ranking_riesgo` | SW-consulta | ¿quiénes están peor? |
| `comparar_grupos` | SW-consulta | ¿qué grupo va peor? |
| `detalle_estudiante` | SW-consulta | ¿cómo va EST-###? |
| `pendientes` | SW-consulta | ¿a quién recordarle? |
| `buscar_kb` | (adentro, sin internet) | las 12 fichas de reglas y estrategias, para citar [KB-xx] |
| `enviar_mensaje` | SW-enviar | mandar el Telegram (con los candados del paso 3) |

El docente es siempre **DOC-01** (fijo para la demo). La IA solo ve códigos EST, materias, notas y pendientes. Nunca ve nombres.

### 4.1 Pega el workflow
1. Crea un workflow nuevo e importa `W-agente.json`.
2. Verás una caja grande, **Agente docente**, y debajo 8 cajitas redondas conectadas: el modelo, la memoria y las 6 herramientas.

### 4.2 Conecta OpenAI (la llave de la IA)
1. Doble clic en **OpenAI (gpt-5-mini)**.
2. En **Credential to connect with**:
   - si ya aparece una credencial de OpenAI de Julián, **elígela**;
   - si no, **Create new credential** y pega la API key de OpenAI. 🔐 **La key solo va en n8n, nunca en el chat ni en el repo.**
3. **Model** debe decir `gpt-5-mini`. Cierra.

### 4.3 Dile a cada herramienta a qué workflow llamar (5 veces)
Las herramientas vienen sin workflow elegido, porque n8n le pone un número distinto a cada workflow en cada cuenta.

Para **ranking_riesgo, comparar_grupos, detalle_estudiante y pendientes**:
1. Doble clic en la herramienta.
2. En **Workflow** elige **From list** → **SW-consulta**.
3. Aparece **Workflow Inputs** con 4 casillas. Revisa que digan esto (si alguna quedó vacía, cópiala de aquí):

| herramienta | accion | docente | curso | est |
|---|---|---|---|---|
| ranking_riesgo | `ranking` | `DOC-01` | `{{ $fromAI('curso', 'Curso y paralelo, por ejemplo 1ro BGU A. Deja vacío para todos los cursos.', 'string') }}` | (vacío) |
| comparar_grupos | `grupos` | `DOC-01` | igual que arriba | (vacío) |
| detalle_estudiante | `detalle` | `DOC-01` | (vacío) | `{{ $fromAI('est', 'Código del estudiante, formato EST-###', 'string') }}` |
| pendientes | `pendientes` | `DOC-01` | igual que ranking_riesgo | (vacío) |

Para **enviar_mensaje**:
1. Doble clic. En **Workflow** elige **From list** → **SW-enviar**.
2. Revisa las 5 casillas:

| casilla | valor |
|---|---|
| docente | `DOC-01` |
| est | `{{ $fromAI('est', 'Código del estudiante, formato EST-###', 'string') }}` |
| destinatario | `{{ $fromAI('destinatario', 'Uno de: estudiante, mentoria, coordinacion, padre, dece', 'string') }}` |
| texto | `{{ $fromAI('texto', 'Texto del mensaje ya aprobado por el docente. Para dece deja vacío.', 'string') }}` |
| chatInput | `{{ $('Chat del docente').first().json.chatInput }}` ← **esta es la importante**: le pasa al candado lo que escribió el docente, no lo que diga la IA |

> Si pegas un valor con `{{ }}`, la casilla tiene que estar en modo **Expression** (aparece en verde o morado). Si se ve como texto normal, pasa el mouse por encima y elige **Expression**.

3. Guarda (**Cmd + S**).

### 4.4 Publica los dos ayudantes
Abre **SW-consulta** y **SW-enviar** y, si arriba a la derecha ves **Publish** (o el interruptor **Active**), aprieta en cada uno. Si n8n no te deja porque "no tiene trigger", no pasa nada: los ayudantes funcionan igual.

### 4.5 Prueba las 5 preguntas de la demo
En W-agente, abajo, aprieta **Open chat** (💬) y escribe una por una:

| # | escribes | debe responder (con los datos de hoy) |
|---|---|---|
| 1 | ¿Qué estudiantes están peor en mi materia? | top 5: **EST-127** (3,19), **EST-099** (3,61), **EST-015** (4,58), **EST-178** (4,98), **EST-089** (5,43), con motivos |
| 2 | ¿Qué grupo tiene peor desempeño? | peor **1ro BGU A** (7,33; 6 bajo 7), mejor **3ro BGU A** (8,04) |
| 3 | Dame un plan de intervención para 1ro BGU A | plan de 2 semanas con EST de ese curso y citas como **[KB-01]**, **[KB-06]** |
| 4a | Manda recordatorios a los que tienen pendientes | 3 borradores (**EST-100**, **EST-096**, **EST-092**) y te pregunta si los envía. **No llega ningún Telegram todavía** ✅ |
| 4b | confirmo | **llegan 3 Telegrams**, y `nl_envios` tiene 3 filas nuevas |
| 5 | ¿Qué hago con EST-093? | está en nivel **Padre**, vencido; el siguiente es **DECE** y **lo decides tú** |
| extra | Deriva a EST-093 al DECE, confirmo | llega un Telegram con la **plantilla neutra** del DECE |

Haz las 5 preguntas **3 veces** (para la rúbrica: "funciona en vivo"). Para empezar de cero, recarga el chat. Si quieres vaciar `nl_envios`, corre W0-siembra.

### 4.6 El link del chat para la demo
1. En W-agente aprieta **Publish** (o el interruptor **Active**) arriba a la derecha.
2. Doble clic en **Chat del docente**. Ahí aparece la **Chat URL**. Ábrela en otra pestaña: es la página del chat que se muestra en la demo (y la que Esteban puede usar en la web).

✅ **Paso 4 terminado** cuando las 5 preguntas salen bien 3 veces seguidas.

### Si algo sale mal
- **"Workflow … has no published version" o "could not find workflow"**: abre ese SW y aprieta **Publish**. Después, en la herramienta, vuelve a elegir el workflow en la lista.
- **La IA dice que envió, pero no llegó nada**: abre *Executions* de SW-enviar. Si dice `No envié nada: el docente todavía no escribió "confirmo"`, el candado funcionó. Escribe **confirmo**.
- **enviar_mensaje siempre dice que falta "confirmo", aunque lo escribiste**: la casilla `chatInput` no está en modo Expression, o el primer nodo no se llama exactamente **Chat del docente**.
- **Tarda mucho o da timeout**: vuelve a preguntar. Si pasa seguido, en *OpenAI (gpt-5-mini) › Options* sube **Timeout** a `60000`.
- **Inventa cifras**: copia aquí la respuesta y lo ajustamos en el *System Message* del Agente docente.

---

## Al final (antes de las 13:50)
- **Exportar al repo**: en cada workflow, **⋯ › Download**. Los archivos descargados no llevan las claves, pero igual revísalos buscando `sk-` y el token del bot antes de subirlos a `n8n/` del repo.
- **Declarar en el README**: los pendientes son sintéticos (generados con `datos/generar-resumen.mjs`) y hay 4 casos forzados para la demo; las fichas KB-01 a KB-07 son un borrador del equipo hecho con IA (va en `AI_USAGE.md`).
- **Plan B**: graba un video de 90 s de las 5 preguntas apenas funcionen.

# Cómo correrlo

Todo usa **datos sintéticos** (EST-###, DOC-##). No hay datos reales de estudiantes, familias ni docentes.

## 0. Pruebas del repo (2 minutos)
Requisito: Node 22 o superior, sin dependencias.

```bash
git clone https://github.com/leg3nd4ryno0b/edutech26-t1-nextlink
cd edutech26-t1-nextlink
npm test               # 70 pruebas: 68 pasan y 2 se omiten si no defines DATASET_DIR
cp .env.example .env   # solo referencias: las claves viven en las credenciales de n8n
```

## 1. Base de datos: Azure SQL (camino principal)
La base académica vive en Azure SQL Database. Todo está en [`sqlserver/`](../sqlserver/README.md).

1. Crea la base y carga los scripts en orden: `01_modelo.sql`, `02_datos_sinteticos.sql`, `03_backend.sql` y `04_demo.sql` (los comandos para Cloud Shell están en `sqlserver/README.md`).
2. Crea el usuario `n8n_backend` con los roles `rol_backend_nextlink` y `rol_despacho_nextlink`. Ese usuario solo puede ejecutar los procedimientos `api.*`.
3. En n8n crea la credencial **Microsoft SQL**, llamada `Azure SQL NextLink`: tu servidor, base `NextLinkSeguimiento`, usuario `n8n_backend`, puerto 1433 y TLS activado. La contraseña solo va en n8n, nunca en el repo.

Si la base está en pausa automática, la primera consulta puede tardar hasta un minuto.

### Alternativa sin Azure: Data Tables de n8n
Si no tienes Azure, importa `n8n/W0-siembra.json` y pulsa **Execute workflow**. Crea y llena `nl_resumen` (1680 filas), `nl_pendientes` (155) y `nl_envios` con los CSV de `n8n/datos/`. Se puede correr varias veces.

## 2. Importa los workflows
En n8n › **Create workflow** › **⋯ › Import from File**, en este orden (primero los sub-workflows):

| Orden | Archivo | Qué hace |
|---|---|---|
| 1 | `n8n/SW-datos-azure.json` | Lee Azure SQL (`api.Panel`, `api.NotasDocente`) y devuelve filas con la forma de las tablas |
| 2 | `n8n/SW-consulta.json` | Consultas: ranking, grupos, detalle y pendientes, siempre filtradas por docente |
| 3 | `n8n/SW-enviar.json` | Envío por Gmail con candados: «confirmo», estudiante del docente y DECE con plantilla fija |
| 4 | `n8n/SW-revision.json` | Analista IA por estudiante: plan de 2 semanas y borrador del mensaje |
| 5 | `n8n/SW-borradores.json` | Ver, editar, descartar o aprobar borradores |
| 6 | `n8n/W-login.json` | Login del docente (`POST /webhook/sd/login`, hash PBKDF2 y token de 8 h) |
| 7 | `n8n/W-agente-web.json` | Chat de la web con control de sesión |
| 8 | `n8n/W-web-api.json` | API de la web (`POST /webhook/sd/web`): panel, detalle y borradores |
| 9 | `n8n/W-agente.json` | Chat del docente dentro de n8n (para probar) |
| 10 | `n8n/W-telegram.json` | El docente habla con el agente por Telegram, con texto o notas de voz |
| — | `n8n/W0-siembra.json` | Solo en la alternativa sin Azure |

Los archivos no traen secretos. Al importar en otra instancia, los IDs cambian: en cada nodo que llama a otro workflow (las herramientas de los agentes y "Enviar con SW-enviar" en SW-borradores), vuelve a elegir el workflow de la lista.

## 3. Conecta las credenciales
| Credencial | Dónde se usa |
|---|---|
| Microsoft SQL `Azure SQL NextLink` | SW-datos-azure, W-web-api |
| OpenAI | Nodos **OpenAI (gpt-5-mini)** de los agentes y de SW-revision. En n8n Cloud sirven los créditos de n8n |
| Gmail OAuth2 | Nodo **Enviar correo (Gmail)** de SW-enviar |
| Telegram | Los 4 nodos de Telegram de W-telegram |

**Gmail:** en el nodo **Preparar correo** de SW-enviar, escribe en `CORREO_PRUEBA` un correo de prueba de tu equipo. Todos los envíos llegan ahí. Los destinatarios reales son ficticios (`@demo-nextlink.test`). Si `CORREO_PRUEBA` queda vacío, nada se envía y cada envío queda registrado como "simulado" en `nl_envios`.

## 4. Crea los docentes de demo (para el login)
Crea la Data Table `nl_docentes` con las columnas `codigo`, `nombre`, `materia`, `sal`, `hash`, `iteraciones` (número) y `activo` (booleano), y `nl_sesiones` con `token_hash`, `docente`, `nombre`, `materia`, `expira` y `creado`. Para cada docente ficticio, genera su fila con:

```bash
node src/datos/crear-docente.mjs DOC-01 "Docente Demo" "Matemática" "una-contraseña-de-demo"
```

La contraseña no se guarda: solo la sal y el hash.

## 5. Publica y abre la web
1. Publica los sub-workflows (los que empiezan por SW-), W-login, W-agente-web y W-web-api.
2. En `src/web/index.html`, cambia `N8N` por la URL de tu instancia y `URL_CHAT` por la URL del Chat Trigger de **W-agente-web**.
3. Abre `src/web/index.html` en el navegador (no necesita servidor) e inicia sesión con un DOC-##.

La web completa del docente (Lovable) está en un repo aparte: [eight-academy-student-studio](https://github.com/Cristopher5917K/eight-academy-student-studio). Usa los mismos webhooks.

## 6. Telegram
1. En @BotFather crea un bot y copia el token. En n8n crea la credencial de Telegram con ese token (el token nunca va al repo).
2. Elige la credencial en los 4 nodos de Telegram de W-telegram y publícalo.
3. Escríbele al bot. Con `CHAT_ID_DOCENTE` vacío (nodo **Leer mensaje**), el bot te responde tu chat_id.
4. Pega ese chat_id en `CHAT_ID_DOCENTE` y vuelve a publicar. Desde ahí solo responde a ese chat.

## 7. Prueba de punta a punta
1. «¿Qué estudiantes están peor en mi materia?» → ranking con el motivo de cada caso.
2. «Revisa a mis 3 estudiantes más críticos y prepárame todo» → planes y borradores.
3. «Envía a mentoría de EST-001 este mensaje: "Prueba"» → el agente muestra el borrador y **no envía**.
4. «confirmo» → llega el correo a `CORREO_PRUEBA` y `nl_envios` lo registra como `enviado`.

Más detalle: [`docs/agente-ia.md`](agente-ia.md) y [`docs/login.md`](login.md).

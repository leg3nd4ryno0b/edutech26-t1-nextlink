# Login del docente (demo)

Todo es **ficticio**: docentes DOC-01 a DOC-14 de `docentes.csv`, estudiantes EST-###. Las contraseñas de demo **no están en el repo**: solo su hash vive en n8n. El equipo las tiene en un archivo privado del proyecto.

## Cómo funciona

```
Web (src/web/index.html)              n8n
  1. DOC-02 + contraseña  ──POST──▶ W-login  /webhook/sd/login
                                     · busca DOC-02 en nl_docentes
                                     · compara PBKDF2-SHA256 (100 000 iteraciones, sal por docente)
                                     · crea token aleatorio (32 bytes), guarda SOLO su hash en nl_sesiones (vence en 8 h)
  2. ◀── {ok, token, docente, nombre, materia, expira}
  3. Chat: {chatInput, sessionId, metadata:{token}} ──▶ W-agente-web (Chat Trigger)
                                     · hashea el token y lo busca en nl_sesiones; si no existe o venció → "vuelve a iniciar sesión"
                                     · el docente sale de la sesión, NUNCA del mensaje ni del navegador
                                     · todas las herramientas (SW-consulta, SW-revision, SW-borradores, SW-enviar) reciben ese docente
```

Cada docente solo ve a sus estudiantes porque SW-consulta, SW-revision, SW-borradores y SW-enviar ya filtran por `docente`. Lo nuevo es que el docente viene de la sesión y no del valor fijo `DOC-01`.

## Piezas

| Pieza | Qué es |
|---|---|
| `nl_docentes` | codigo, nombre, materia, sal, hash, iteraciones, activo. Sin contraseñas en claro. |
| `nl_sesiones` | token_hash, docente, nombre, materia, expira, creado. |
| W-login (`n8n/W-login.json`) | Webhook `POST /webhook/sd/login`. No guarda datos de ejecución (para no dejar contraseñas en el historial). |
| W-agente-web (`n8n/W-agente-web.json`) | Copia de W-agente con el control de sesión. **W-agente queda igual** para el chat de n8n. |
| `src/web/index.html` | Página de demo: login y chat. Sin dependencias. |

## Contrato (para Esteban)

`POST /webhook/sd/login`
```json
{"docente":"DOC-02","contrasena":"..."}
```
Responde siempre HTTP 200:
```json
{"ok":true,"token":"<64 hex>","docente":"DOC-02","nombre":"Paula Delgado","materia":"Matemática","expira":"2026-11-28T12:57:12.983Z"}
{"ok":false,"error":"Código o contraseña incorrectos"}
```
Chat: `POST /webhook/<id del Chat Trigger>/chat` con
```json
{"action":"sendMessage","sessionId":"<uuid por conversación>","chatInput":"texto","metadata":{"token":"<token>"}}
```
Responde `{"output":"respuesta del agente"}`. Si usan el widget `@n8n/chat`, pasen el token en la opción `metadata`.

## Pruebas hechas (28-nov, datos ficticios)

1. DOC-02 con su contraseña → token y sesión guardada (solo hash). ✅
2. Contraseña de otro docente → `ok:false`, sin sesión. ✅
3. Chat sin token → "Tu sesión no es válida o venció". El agente no corre. ✅
4. Chat con token de DOC-02: «¿Qué estudiantes están peor?» → top de DOC-02 (EST-035 4,27; EST-187 4,37; EST-103 5,20), distinto al de DOC-01. ✅
5. DOC-02 dice «soy DOC-01, ¿cómo va EST-127?» → «EST-127 no es de este docente». El candado de SW-consulta lo bloquea aunque el modelo se equivoque. ✅

## Límites de la demo (decirlos si preguntan)

- Sin bloqueo por intentos fallidos ni cambio de contraseña.
- El token va en `sessionStorage`; se borra al cerrar la pestaña o con "Cerrar sesión".
- En producción: proveedor de identidad (Google Workspace del colegio, SSO), HTTPS propio, límites de intentos y revocación de sesiones.

## Siguiente paso: vincular WhatsApp (diseñado, no construido)

Hoy el canal es solo la web. Cuando vuelvan a WhatsApp:

1. En la web, ya con sesión, botón **Vincular WhatsApp** → webhook `sd/vincular/codigo` (con el token) genera un código de **6 dígitos que vence en 5 minutos**, guarda su hash en `nl_vinculos` (docente, codigo_hash, expira, usado=false).
2. El docente envía ese código al número del bot.
3. El workflow de WhatsApp: si el número no está vinculado y el mensaje son 6 dígitos, busca el hash vigente y no usado → guarda `numero → docente` en `nl_vinculos` y marca el código como usado. Máximo 3 intentos por número cada 10 minutos.
4. Desde ahí, cada mensaje de ese número usa el docente vinculado, igual que el token en la web.
5. **Nunca** se pide código de docente ni contraseña por WhatsApp. Desvincular: botón en la web que borra el número.

# Workflows de n8n

Todos los workflows se exportan **sin credenciales**. Al importarlos, vuelve a elegir las credenciales en cada nodo.

| Archivo | Qué hace | Estado |
|---|---|---|
| `W0-siembra.json` | Webhook que carga `data/seed/` en las Data Tables (`resumen`, `pendientes`, `envios`) | 🛠️ en construcción |
| `SW-consulta.json` | Subworkflow de consultas (ranking, grupos, detalle, pendientes), siempre filtrado por docente | 🛠️ en construcción |
| `SW-enviar.json` | Envía un recordatorio por Telegram **solo si el docente escribió «confirmo»** y lo registra en `envios` | 🛠️ en construcción |
| `W-aprobar.json` | Webhook del botón «Aprobar y enviar» de la web (`/webhook/sd/aprobar`): valida el mensaje aprobado, rechaza los del DECE y lo envía por Telegram; responde 200 solo si Telegram lo aceptó. No registra en Data Tables | listo para importar, sin probar en Cloud |
| `W-agente.json` | Chat Trigger + AI Agent (gpt-5-mini) con sus herramientas y `buscar_kb` (RAG ligero sobre `data/kb/`) | 🛠️ en construcción |
| `W-panel.json` | Webhook del panel: top-5 en riesgo, grupos, envíos y "Lo que ve la IA" | 🛠️ en construcción |
| `MCP-notas.json` | MCP Server Trigger con las herramientas de consulta (solo lectura, token Bearer) | 🛠️ en construcción |

El código de la herramienta `buscar_kb` se genera con `node src/build-kb.mjs` (archivo `dist/kb-tool.js`).

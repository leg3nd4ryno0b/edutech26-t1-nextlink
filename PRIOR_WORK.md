# Trabajo previo (PRIOR_WORK)

El reglamento pide declarar todo lo que no se escribió entre el viernes 27-nov-2026 a las 17:00 y el sábado 28-nov a las 14:00.

## 1. Prototipo de práctica previo al evento

El **viernes 27-nov-2026, antes de las 17:00**, Julián armó un prototipo de práctica para aprender n8n: un **asistente de admisiones** para un colegio **ficticio** ("U.E. Horizonte"). No tiene relación con Eight Academy ni con este problema, y **no se incluye en este repositorio**.

| Archivo del prototipo | Última modificación | SHA-256 (primeros 16 caracteres) |
|---|---|---|
| `workflow-admisiones.json` (chat + AI Agent + Code Tool + Google Calendar) | 27-nov 12:00 | `F80FF082CC4A37DE` |
| `workflow-admisiones-twilio.json` (variante WhatsApp por Twilio) | 27-nov 14:20 | `075573AD11384384` |
| `base-conocimiento.md` (información inventada de ese colegio) | 27-nov 11:31 | `42F04CA51468331F` |
| `validar.mjs` (validador de JSON de workflows) | 27-nov 14:20 | `A7725B43042C5F33` |

Todas las horas están en hora de Ecuador (UTC-5).

Antes de las 17:00 también escribimos **notas técnicas sobre n8n**: cómo se configuran los nodos, sus versiones y un plan del prototipo (`n8n-hallazgos.md`, 11:09, y `plan-arquitecto.md`, 11:17). Tampoco están en este repo.

**Qué reutilizamos del prototipo:** ideas y patrones, no archivos ni datos.
- El patrón "AI Agent de n8n + herramienta Code que busca en una base de conocimiento por palabras clave". El buscador `src/kb-buscar.mjs` se **reescribió en el evento siguiendo el mismo esquema** del prototipo: normalización de acentos, stopwords, sinónimos, peso del título y las 3 mejores fichas. Por eso algunas líneas, como la normalización de texto, son casi iguales.
- La práctica de exportar los workflows sin credenciales y validarlos con un script.
- Lo que aprendimos sobre los nodos de n8n en las notas técnicas.

**Qué es nuevo, escrito durante el evento:** todo el código de este repo. Esto incluye `src/reglas.mjs`, `src/generar-datos.mjs`, `src/kb-buscar.mjs`, `src/build-kb.mjs`, los tests, las fichas de `data/kb/`, los workflows de `n8n/` y la documentación.

## 2. Recursos de terceros

| Recurso | Uso | Licencia |
|---|---|---|
| Dataset ficticio oficial de la hackatón (`dataset-ficticio-colegio.zip`) | Datos de la demo, transformados por `src/generar-datos.mjs` | CC0 (dominio público), según su README |
| n8n Cloud y nodos oficiales (AI Agent, Chat Trigger, Data Table, MCP Server Trigger, Telegram, Code) | Plataforma de automatización | Servicio de n8n |
| OpenAI API (gpt-5-mini) | Modelo de lenguaje del agente | Servicio de OpenAI |
| Node.js (`node:test`, `node:fs`, `node:crypto`) | Scripts y pruebas; **sin dependencias npm** | MIT |

No usamos plantillas de workflows ni librerías de terceros.

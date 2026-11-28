# Seguimiento Docente: alerta temprana académica con IA

**Equipo NextLink** · Track **T1: Problemáticas de la educación** · Hackatón EduTech n8n 2026, Eight Academy (Quito)

> Detectar a tiempo y actuar con un clic: la IA prepara el seguimiento y el docente decide.

## Problema

En Eight Academy, cuando un estudiante baja sus notas, falta o no entrega una tarea, el docente tiene que hacer todo a mano:
1. Revisar las calificaciones y los pendientes en la plataforma académica.
2. Controlar el plazo de **5 días hábiles** que tiene el estudiante para entregar.
3. Decidir a quién avisar y en qué orden: mentoría, coordinación académica, padre y DECE.
4. Redactar cada mensaje.

Es trabajo repetitivo y se multiplica por cada curso a su cargo. Por eso los plazos se pasan, las alertas llegan tarde y el estudiante pierde la oportunidad de recuperarse a tiempo.

**Pregunta del track:** ¿qué impide que un estudiante aprenda, permanezca o se sienta bien en el colegio? → **Que nadie se entere a tiempo de que necesita ayuda.**

## Usuario

- **Usuario principal: el docente** de Eight Academy. Es quien detecta, aprueba y envía.
- **Beneficiario: el estudiante**, que recibe apoyo antes de reprobar.
- **Actores del flujo:** mentoría, coordinación académica, padre o representante y DECE. Reciben notificaciones y no necesitan otra plataforma.

## Evidencia

| Fuente | Hallazgo | Estado |
|---|---|---|
| **Entrevistas a 3 docentes de Eight Academy** (D1–D3, anónimos) | El seguimiento sigue este orden: **nota → docente → mentoría → coordinación académica → padre → DECE** | ✅ trabajo de campo |
| Entrevistas D1–D3 | Si el estudiante **falta o no entrega**, tiene **5 días hábiles** para entregar | ✅ trabajo de campo |
| Entrevistas D1–D3 | Si entrega **atrasado por olvido**, se califica **sobre 7** | ✅ trabajo de campo |
| Entrevistas D1–D3 | Ese control (plazos, nota máxima, a quién avisar) lo hace el docente a mano | ✅ trabajo de campo |
| Sitio oficial de Eight Academy | Tareas, recursos y comunicados a familias se manejan en **Runachay** | ✅ público |
| [Banco Mundial: ensayo aleatorizado en 4.000 escuelas de Guatemala](https://www.worldbank.org/en/brief/2025/10/30/guatemala-scalable-early-warning-systems-for-school-dropout-prevention) | Un sistema de alerta temprana redujo el abandono en la transición primaria-secundaria (≈4 % en las escuelas asignadas), con un costo menor a USD 3 por estudiante | ✅ fuente oficial |

Resumen de las entrevistas: [`docs/entrevistas/resumen.md`](docs/entrevistas/resumen.md).

## Solución

Una **web para el docente** con un agente de IA en **n8n**, que sigue el flujo real del colegio:

1. **Detecta** con **reglas fijas y transparentes**, sin puntajes predictivos de deserción:
   - nota baja;
   - tarea no entregada o falta, con un contador de **5 días hábiles**;
   - entrega atrasada por olvido, que se marca como **nota máxima 7**.
2. **Prepara** recordatorios, mensajes y el plan de refuerzo. El docente **aprueba, edita o descarta** cada uno: la IA nunca envía sola.
3. **Escala** el caso siguiendo el orden que nos dieron los docentes. El docente confirma cada paso:

   **Nota → Docente → Mentoría → Coordinación académica → Padre → DECE**

   El DECE se activa solo por decisión humana, con una plantilla neutra y sin contenido sensible generado por la IA.
4. **Detiene el flujo** cuando el estudiante se recupera (entrega dentro del plazo o sube la nota) y propone un mensaje de reconocimiento.
5. **Muestra en qué paso está cada caso** y cuántos días hábiles le quedan.

Las interfaces de estudiante y de padre se reemplazan por **notificaciones** (correo o Telegram).

## Arquitectura

```mermaid
flowchart LR
    A[(Notas y pendientes<br/>dataset ficticio)] --> M[MCP de notas<br/>conector]
    M --> C[n8n · W1 Detección<br/>reglas + 5 días hábiles]
    B[Web del docente] -->|webhook| C
    C --> D[AI Agent<br/>OpenAI · redacta]
    D --> E[(Google Sheets<br/>casos + bitácora)]
    E --> B
    B -->|docente aprueba| F[n8n · W2 Envío]
    F --> G[Correo / Telegram<br/>estudiante · mentoría · coordinación · padre]
    B -->|nueva entrega o nota| H[n8n · W3 Re-evaluación]
    H -->|recuperado| I[Cierre + reconocimiento]
    H -->|plazo vencido / sin mejora| J[Propone siguiente nivel<br/>docente confirma]
    J --> K[DECE<br/>solo decisión humana]
```

| Pieza | Tecnología |
|---|---|
| Interfaz del docente | Web (HTML/JS) |
| Acceso a notas | **Servidor MCP propio**: en la demo lee el dataset ficticio; en producción se conectaría a la API oficial de la plataforma mediante un convenio |
| Automatización | n8n Cloud (workflows en `n8n/`) |
| IA | AI Agent de n8n + OpenAI |
| Registro de casos | Google Sheets |
| Notificaciones | Gmail / Telegram |

## Datos y privacidad

- **Solo datos sintéticos:** usamos el dataset ficticio oficial (estudiantes EST-###). Nada de datos reales de estudiantes, familias ni docentes.
- **El MCP no entra a Runachay con credenciales de nadie.** Sin un convenio no se puede (LOPDP y COIP art. 234). En la demo apunta al dataset ficticio. En un uso real, el colegio, que es el responsable de los datos, autorizaría la conexión a una API oficial o la carga de un CSV exportado.
- **Minimización:** la IA recibe solo el código del estudiante, la materia, las notas y los pendientes. Sin nombres.
- **Aprobación humana** en cada paso: la detección es por reglas y la IA solo redacta. No hay decisiones automatizadas sobre menores.
- **Sin datos sensibles del DECE** en la IA.

## Cómo correrlo

_En construcción: se completará en el checkpoint 2._

## Equipo

| Integrante | Rol |
|---|---|
| Julián | n8n, agente de IA, MCP e integración |
| Cristopher | Problema, usuario, entrevistas y pitch |
| Isaac | Datos: dataset, reglas de detección y casos de demo |
| Esteban | Interfaz web del docente: diseño y desarrollo |

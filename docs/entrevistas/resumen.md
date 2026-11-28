# Entrevistas a docentes: resumen

> Lo registramos de forma **anónima**, con códigos D1–D4: sin nombres ni datos personales.
> ⚠️ Equipo: confirmen aquí si se pidió consentimiento verbal para usar las respuestas: **sí / no**.

## Sesión 1: docentes D1, D2 y D3
- **Cuándo y dónde:** viernes 27-nov-2026, Eight Academy, sede La Prensa.
- **Hallazgos** (notas grupales):
  1. **Flujo de seguimiento que usa hoy el colegio:** nota → docente → mentoría → coordinación académica → padre → DECE.
  2. **Faltas o tareas no entregadas:** el estudiante tiene **5 días hábiles** para entregar.
  3. **Entrega atrasada por olvido:** la tarea se califica **sobre 7**.
  4. **Plataformas:** los docentes nos contaron qué plataformas usan para notas y comunicación. El acceso a las notas es el punto crítico, y de ahí salió la idea de un conector (MCP).
  5. El docente controla a mano los plazos, la nota máxima y a quién avisar en cada paso.

## Sesión 2: D4
- **Cuándo:** viernes 27-nov-2026, alrededor de las 19:30.
- **Hallazgos** (notas grupales):
  1. **Objetivo:** **nivelar a los estudiantes que se quedan atrás** ("la última rueda del tren") y **automatizar** procesos del docente.
  2. **Actores:** padres, estudiantes, colegio y administración. El **actor principal es el docente**.
  3. **Beneficio esperado:** mejores notas, lo que, según la conversación, podría mejorar el prestigio del colegio y atraer más estudiantes. Es una expectativa, no un dato.
  4. **Qué quieren:** un agente al que el docente pueda preguntar qué estudiantes o grupos van peor, que le proponga planes de intervención y que mande recordatorios.

## Cómo se usó en el diseño

| Hallazgo | Decisión en el producto |
|---|---|
| Flujo institucional | El agente conoce los niveles en ese orden y nunca escala sin el docente |
| 5 días hábiles | Contador por tarea pendiente y recordatorios que el docente confirma |
| Atraso por olvido → sobre 7 | La nota máxima de 7 queda marcada en la entrega tardía |
| Acceso a notas | MCP de notas: dataset ficticio en la demo, API oficial con convenio en producción |
| Nivelar y automatizar (D4) | Agente conversacional con ranking de riesgo, comparación de grupos, planes basados en la base de conocimiento y recordatorios |

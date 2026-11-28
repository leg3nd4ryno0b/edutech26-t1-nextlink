#!/usr/bin/env node
// Genera data/seed/ a partir del dataset sintético oficial (CC0).
// Uso: node src/generar-datos.mjs --dataset <ruta> [--out <carpeta>] [--seed-url <url>] [--reset]
// Node puro, sin dependencias. Salida determinista (PRNG con semilla).
// Privacidad: nunca se leen ni se escriben nombres, necesidad educativa,
// representante, beca ni pensiones (de docentes.csv solo codigo y materia_principal).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { detectar, diaPlazo as diaPlazoR, siguienteNivel } from './reglas.mjs';

// ---------- argumentos ----------
const args = process.argv.slice(2);
const opt = (n) => {
  const i = args.indexOf(n);
  return i >= 0 ? args[i + 1] : undefined;
};
const datasetDir = opt('--dataset');
const seedUrl = opt('--seed-url');
const reset = args.includes('--reset');
const outOpt = opt('--out');
if (!datasetDir) {
  console.error('Uso: node src/generar-datos.mjs --dataset <ruta> [--out <carpeta>] [--seed-url <url>] [--reset]');
  process.exit(1);
}
const OUT = outOpt ? join(outOpt, '/') : fileURLToPath(new URL('../data/seed/', import.meta.url));

// ---------- constantes ----------
const HOY = '2026-01-15';
const INICIO = '2025-09-01';
const FIN = '2026-01-16';
const PLAZO = 5; // días hábiles
const VENTANA = 10; // días hábiles hacia atrás en que un evento abre caso
const SEMILLA = 'seguimiento-docente-t1-v1';

// ---------- fechas (todo como texto AAAA-MM-DD, calendario UTC) ----------
const toD = (s) => new Date(s + 'T00:00:00Z');
const fmt = (d) => d.toISOString().slice(0, 10);
const dow = (s) => toD(s).getUTCDay(); // 0 dom .. 6 sab
const esHabil = (s) => dow(s) >= 1 && dow(s) <= 5;
const addDias = (s, n) => fmt(new Date(toD(s).getTime() + n * 86400000));
function addHabiles(s, n) {
  let d = s;
  let k = 0;
  const paso = n >= 0 ? 1 : -1;
  while (k < Math.abs(n)) {
    d = addDias(d, paso);
    if (esHabil(d)) k++;
  }
  return d;
}
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const fechaLarga = (s) => `${DIAS[dow(s)]} ${Number(s.slice(8))} de ${MESES[Number(s.slice(5, 7)) - 1]}`;

// ---------- hash y PRNG con semilla ----------
function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}
function mulberry32(a) {
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(fnv1a(SEMILLA));

// ---------- CSV ----------
function parseCsv(texto) {
  const filas = [];
  let fila = [];
  let campo = '';
  let q = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (q) {
      if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') q = false;
      else campo += c;
    } else if (c === '"') q = true;
    else if (c === ',') { fila.push(campo); campo = ''; }
    else if (c === '\n') { fila.push(campo); filas.push(fila); fila = []; campo = ''; }
    else if (c !== '\r') campo += c;
  }
  if (campo !== '' || fila.length) { fila.push(campo); filas.push(fila); }
  const [cab, ...resto] = filas;
  return resto.filter((f) => f.length === cab.length).map((f) => Object.fromEntries(cab.map((h, i) => [h, f[i]])));
}
const leer = (nombre) => parseCsv(readFileSync(join(datasetDir, nombre), 'utf8'));
const esc = (v) => {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
const aCsv = (cols, filas) => cols.join(',') + '\n' + filas.map((f) => cols.map((c) => esc(f[c])).join(',')).join('\n') + '\n';

// ---------- carga (solo campos permitidos) ----------
const estudiantes = leer('estudiantes.csv').map((e) => ({ codigo: e.codigo, curso: e.curso, paralelo: e.paralelo }));
const porCodigo = new Map(estudiantes.map((e) => [e.codigo, e]));

// Docente de cada curso+paralelo+materia, según horarios.csv.
const horarios = leer('horarios.csv');
const docenteMap = new Map();
for (const h of horarios) {
  const k = [h.curso, h.paralelo, h.materia].join('|');
  if (docenteMap.has(k) && docenteMap.get(k) !== h.docente_codigo) throw new Error('Más de un docente para ' + k);
  docenteMap.set(k, h.docente_codigo);
}
const docenteDe = (curso, paralelo, materia) => docenteMap.get([curso, paralelo, materia].join('|')) ?? '';
// DOC-01 enseña Matemática solo en los paralelos A (se verifica contra horarios y docentes.csv).
const DOCENTE_DEMO = 'DOC-01';
const MATERIA_DEMO = 'Matemática';
const gruposDocente = [...docenteMap].filter(([, d]) => d === DOCENTE_DEMO).map(([k]) => k.split('|'));
if (!gruposDocente.length || gruposDocente.some(([, p, m]) => p !== 'A' || m !== MATERIA_DEMO)) {
  throw new Error(`${DOCENTE_DEMO} no enseña solo ${MATERIA_DEMO} en paralelos A`);
}
const principal = leer('docentes.csv').find((d) => d.codigo === DOCENTE_DEMO);
if (!principal || principal.materia_principal !== MATERIA_DEMO) throw new Error(`docentes.csv: ${DOCENTE_DEMO} no es de ${MATERIA_DEMO}`);

// Fecha de cada parcial del quimestre 1 (mapeo fijo, declarado en data/README.md).
const FECHA_PARCIAL = { 1: '2025-10-10', 2: '2025-11-21', 3: '2026-01-09' };
const notasQ1 = leer('notas.csv')
  .filter((n) => n.quimestre === '1')
  .map((n) => {
    const e = porCodigo.get(n.codigo_estudiante);
    return {
      docente: docenteDe(e.curso, e.paralelo, n.materia),
      est: n.codigo_estudiante,
      curso: e.curso,
      paralelo: e.paralelo,
      materia: n.materia,
      parcial: Number(n.parcial),
      fecha: FECHA_PARCIAL[n.parcial],
      nota: Number(n.nota),
    };
  });

// ---------- escenario de demo: 10mo EGB A es el peor grupo de DOC-01 ----------
// Promedio de un grupo = media de todas sus notas Q1 (3 parciales por estudiante).
const GRUPO_PEOR = { curso: '10mo EGB', paralelo: 'A', materia: MATERIA_DEMO };
const MARGEN_PEOR = 0.4; // 10mo A queda al menos 0,4 por debajo del siguiente peor grupo
const promGrupo = (curso, paralelo, materia) => {
  const ns = notasQ1.filter((n) => n.curso === curso && n.paralelo === paralelo && n.materia === materia);
  return ns.reduce((s, n) => s + n.nota, 0) / ns.length;
};
const gruposDemo = gruposDocente.map(([curso, paralelo, materia]) => ({ curso, paralelo, materia }));
const esPeor = (g) => g.curso === GRUPO_PEOR.curso && g.paralelo === GRUPO_PEOR.paralelo;
if (!gruposDemo.some(esPeor)) throw new Error('10mo EGB A no es un grupo de ' + DOCENTE_DEMO);
const menorOtros = Math.min(...gruposDemo.filter((g) => !esPeor(g)).map((g) => promGrupo(g.curso, g.paralelo, g.materia)));
const promOriginal10A = promGrupo(GRUPO_PEOR.curso, GRUPO_PEOR.paralelo, GRUPO_PEOR.materia);
for (let vuelta = 0; vuelta < 20; vuelta++) {
  const exceso = promGrupo(GRUPO_PEOR.curso, GRUPO_PEOR.paralelo, GRUPO_PEOR.materia) - (menorOtros - MARGEN_PEOR);
  if (exceso <= 0) break;
  for (const n of notasQ1) {
    if (n.curso === GRUPO_PEOR.curso && n.paralelo === GRUPO_PEOR.paralelo && n.materia === GRUPO_PEOR.materia) {
      n.nota = Math.max(0, Math.round((n.nota - exceso - 0.01) * 100) / 100);
    }
  }
}

// La asistencia es diaria, no por materia: asignamos la primera clase del día según el horario.
const DIAS_H = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
const primeraClase = new Map();
for (const h of [...horarios].sort((a, b) => a.hora_inicio.localeCompare(b.hora_inicio))) {
  const k = [h.curso, h.paralelo, h.dia].join('|');
  if (!primeraClase.has(k)) primeraClase.set(k, h.materia);
}
const faltas = leer('asistencia.csv')
  .filter((a) => a.estado === 'falta_injustificada')
  .map((a) => {
    const e = porCodigo.get(a.codigo_estudiante);
    const materia = primeraClase.get([e.curso, e.paralelo, DIAS_H[dow(a.fecha)]].join('|'));
    return { docente: docenteDe(e.curso, e.paralelo, materia), est: e.codigo, curso: e.curso, paralelo: e.paralelo, materia, fecha: a.fecha };
  });

// promedio Q1 por estudiante y materia
const acum = new Map();
for (const n of notasQ1) {
  const k = n.est + '|' + n.materia;
  const a = acum.get(k) ?? { s: 0, c: 0 };
  a.s += n.nota; a.c++;
  acum.set(k, a);
}
const promedio = (est, materia) => {
  const a = acum.get(est + '|' + materia);
  return a ? a.s / a.c : 7;
};
const materias = [...new Set(notasQ1.map((n) => n.materia))].sort((a, b) => a.localeCompare(b, 'es'));

// ---------- tareas sintéticas ----------
// Una tarea por semana y materia para cada estudiante. El día de la semana en
// que se asigna depende (por hash) del par estudiante-materia; el límite es
// 5 días hábiles después (mismo día de la semana siguiente).
const lunes0 = INICIO; // 2025-09-01 es lunes
const tareas = [];
let seq = 0;
for (const e of estudiantes) {
  for (const materia of materias) {
    const wd = fnv1a(e.codigo + '|' + materia + '|wd') % 5;
    const prom = promedio(e.codigo, materia);
    const pNo = Math.min(0.45, Math.max(0.01, 0.01 + Math.max(0, 7.5 - prom) * 0.05));
    const pTard = 0.03;
    for (let sem = 0; ; sem++) {
      const asignada = addDias(lunes0, sem * 7 + wd);
      if (asignada > FIN) break;
      const limite = addHabiles(asignada, PLAZO);
      const r1 = rnd();
      const r2 = rnd();
      let estado;
      let entrega = '';
      if (limite >= HOY) {
        estado = 'pendiente';
      } else if (r1 < pNo) {
        estado = 'no_entregada';
      } else if (r1 < pNo + pTard) {
        entrega = addHabiles(limite, 1 + Math.floor(r2 * 4));
        estado = entrega > HOY ? 'no_entregada' : 'tardia_olvido';
        if (estado === 'no_entregada') entrega = '';
      } else {
        estado = 'entregada';
        entrega = addHabiles(asignada, 1 + Math.floor(r2 * 5));
      }
      seq++;
      tareas.push({
        tarea_id: 'T-' + String(seq).padStart(6, '0'),
        curso: e.curso, paralelo: e.paralelo, materia, est: e.codigo,
        fecha_asignada: asignada, fecha_limite: limite, fecha_entrega: entrega, estado,
        _wd: wd,
      });
    }
  }
}

// ---------- reglas de detección (las reales, de reglas.mjs) ----------
const desdeVentana = addHabiles(HOY, -VENTANA); // primer límite que todavía abre caso
const notaP3 = (est, mat) => notasQ1.find((n) => n.est === est && n.materia === mat && n.parcial === 3).nota;
function casosReglas(curso, paralelo, materia, tareasSrc, existentes = []) {
  const g = (x) => x.curso === curso && x.paralelo === paralelo && x.materia === materia;
  return detectar({
    hoy: HOY,
    notas: notasQ1.filter(g),
    faltas: faltas.filter(g),
    tareas: tareasSrc.filter(g).map((t) => ({ tarea_id: t.tarea_id, est: t.est, curso: t.curso, paralelo: t.paralelo, materia: t.materia, fecha_limite: t.fecha_limite, estado: t.estado })),
    casosExistentes: existentes,
  });
}

// ---------- elección de los estudiantes demo (10mo EGB A, Matemática, DOC-01) ----------
const { curso, paralelo, materia } = GRUPO_PEOR;
const elegibles = estudiantes
  .filter((e) => e.curso === curso && e.paralelo === paralelo)
  .map((e) => e.codigo)
  .filter((e) => notaP3(e, materia) >= 7) // sin nota_baja: el único motivo es la tarea
  .sort((a, b) => promedio(a, materia) - promedio(b, materia) || a.localeCompare(b));
// El día de la semana de cada estudiante fija cuál de sus tareas vence dentro de la ventana:
// jueves -> límite 2026-01-08 (día 5), viernes -> 2026-01-09 (día 4), martes -> 2026-01-13 (día 2).
const wdDe = (est) => fnv1a(est + '|' + materia + '|wd') % 5;
const B = elegibles.find((e) => wdDe(e) === 3);
const A = elegibles.find((e) => e !== B && wdDe(e) === 4);
const D = elegibles.find((e) => ![A, B].includes(e) && wdDe(e) === 1);
const C = elegibles.find((e) => ![A, B, D].includes(e));
if (!A || !B || !C || !D) throw new Error('No hay estudiantes elegibles para el escenario demo');

// ---------- forzar el escenario ----------
const tareasDe = (est) => tareas.filter((t) => t.est === est && t.materia === materia);
function limpiar(est, desde, hasta) {
  for (const t of tareasDe(est)) {
    if (t.fecha_limite >= desde && t.fecha_limite <= hasta && t.fecha_limite < HOY && t.estado !== 'entregada') {
      t.estado = 'entregada';
      t.fecha_entrega = addHabiles(t.fecha_asignada, 2);
    }
  }
}
// Todo DOC-01 Matemática: nadie más tiene tareas no entregadas dentro de la ventana ni
// entregas tardías ya vencidas, así los únicos pendientes "en plazo" y el único vencido
// del docente son los del escenario.
const demoSet = new Set([A, B, C, D]);
for (const t of tareas) {
  if (t.materia === materia && docenteDe(t.curso, t.paralelo, t.materia) === DOCENTE_DEMO && !demoSet.has(t.est) &&
      t.fecha_limite >= desdeVentana && t.fecha_limite < HOY &&
      (t.estado === 'no_entregada' || (t.estado === 'tardia_olvido' && diaPlazoR(t.fecha_limite, HOY).vencido))) {
    t.estado = 'entregada';
    t.fecha_entrega = addHabiles(t.fecha_asignada, 2);
  }
}
function forzar(t) {
  if (!t) throw new Error('No hay tarea con la fecha límite esperada');
  t.estado = 'no_entregada';
  t.fecha_entrega = '';
  return t;
}
const tareaCon = (est, limite) => tareasDe(est).find((x) => x.fecha_limite === limite);
const tareaC = tareasDe(C).find((t) => t.fecha_limite >= '2025-12-08' && t.fecha_limite <= '2025-12-12');
limpiar(A, desdeVentana, HOY); limpiar(B, desdeVentana, HOY); limpiar(D, desdeVentana, HOY);
limpiar(C, addDias(tareaC.fecha_limite, 1), HOY);
const tA = forzar(tareaCon(A, '2026-01-09')); // día 4 de 5
const tB = forzar(tareaCon(B, '2026-01-08')); // día 5 de 5
const tD = forzar(tareaCon(D, '2026-01-13')); // día 2 de 5
const tC = forzar(tareaC); // vencida hace semanas; ya pasó por docente, mentoría, coordinación y familia

// ---------- recorte del seed ----------
// Todos los estudiantes; de las tareas solo las últimas 6 semanas (cabe en un POST a n8n).
const tareasOut = tareas.filter((t) => t.fecha_asignada >= '2025-12-01').map(({ _wd, ...t }) => t);
const notasOut = notasQ1;
const faltasOut = faltas;

// verificación con las reglas reales sobre el seed ya recortado
const detectados = casosReglas(curso, paralelo, materia, tareasOut);
const dDe = (est) => detectados.find((d) => d.est === est && d.motivo === 'tarea_no_entregada');
const dA = dDe(A), dB = dDe(B), dD = dDe(D);
if (!dA || dA.dia_plazo !== 4) throw new Error('A no esta en dia 4');
if (!dB || dB.dia_plazo !== 5) throw new Error('B no esta en dia 5');
if (!dD || dD.dia_plazo !== 2) throw new Error('D no esta en dia 2');
if (detectados.some((d) => [A, B, C, D].includes(d.est) && ![dA, dB, dD].includes(d))) throw new Error('A, B, C o D producen casos no deseados');

// ---------- casos demo ----------
const hoyIso = HOY + 'T08:00:00-05:00';

function borradores(est, limiteTarea, finVentana, npend) {
  const lim = fechaLarga(limiteTarea);
  return {
    nivel0_estudiante: {
      para: 'estudiante',
      texto: `Hola, ${est}. Soy tu docente de ${materia}. Vimos que la tarea con fecha límite del ${lim} aún no está entregada, y todavía estás a tiempo: puedes entregarla hasta el ${fechaLarga(finVentana)}. Si la entregas en ese plazo, te pones al día sin que el caso avance. Si algo te está dificultando hacerla, cuéntamelo y buscamos juntos cómo apoyarte. Gracias.`,
    },
    nivel1_mentoria: {
      para: 'mentoria',
      texto: `Hola, equipo de mentoría. Les escribo para pedir su acompañamiento con ${est} en ${materia}: la tarea con fecha límite del ${lim} sigue sin entregarse y terminó el plazo de 5 días hábiles. Agradecería que conversen con el estudiante para conocer cómo se siente y qué apoyo necesita. Quedo a disposición para coordinar.`,
    },
    nivel2_coordinacion: {
      para: 'coordinacion',
      texto: `Hola, coordinación académica. Compartimos el seguimiento de ${est} en ${materia}: tras el aviso al estudiante y el acompañamiento de mentoría, la tarea con fecha límite del ${lim} continúa pendiente. Pedimos su orientación para definir una ruta de recuperación y los apoyos disponibles. Gracias por su ayuda.`,
    },
    nivel3_padre: {
      para: 'padre',
      texto: `Estimada familia de ${est}: les escribimos con respeto y con ánimo de colaborar. En ${materia}, una tarea con fecha límite del ${lim} sigue pendiente, a pesar del acompañamiento del colegio. Queremos conocer su mirada y acordar juntos cómo apoyar al estudiante. Pueden responder este mensaje o proponernos un horario para conversar. Gracias por su confianza.`,
    },
    nivel4_dece: {
      para: 'dece',
      // Plantilla neutra de KB-R4, tal cual (solo código EST, materia, conteo y fecha).
      texto: `Se solicita su acompañamiento para el seguimiento académico del estudiante ${est} en ${materia}. Detalle: ${npend} entregas pendientes. Fecha: ${fechaLarga(HOY)}.`,
    },
  };
}

const nNoEnt = (est) => tareasOut.filter((t) => t.est === est && t.materia === materia && t.estado === 'no_entregada').length;
const bA = borradores(A, tA.fecha_limite, addHabiles(tA.fecha_limite, PLAZO), nNoEnt(A));
const bB = borradores(B, tB.fecha_limite, addHabiles(tB.fecha_limite, PLAZO), nNoEnt(B));
const bD = borradores(D, tD.fecha_limite, addHabiles(tD.fecha_limite, PLAZO), nNoEnt(D));
const bC = borradores(C, tC.fecha_limite, addHabiles(tC.fecha_limite, PLAZO), nNoEnt(C));

const sinIA = ({ lo_que_ve_la_ia, ...c }) => c; // la IA ve solo payload_ia; no es columna de la tabla
const abierto = (d, id, b) => ({
  docente: DOCENTE_DEMO, ...sinIA(d), caso_id: id, actualizado: hoyIso,
  borrador_texto: b.nivel0_estudiante.texto, borrador_para: 'estudiante', borrador_origen: 'precalculado', borrador_estado: 'pendiente',
});
const pendC = tareasOut.filter((t) => t.est === C && t.materia === materia && (t.estado === 'no_entregada' || t.estado === 'pendiente')).length;
const notaC = notaP3(C, materia).toFixed(2).replace('.', ',');
const ESCALADA_C = '2026-01-07'; // C pasó a nivel padre ese día
const plazoC = diaPlazoR(ESCALADA_C, HOY); // {dia, vencido, fecha_limite}
const sigC = siguienteNivel(3); // desde padre solo hay propuesta dece, con confirmación humana
if (!plazoC.vencido || sigC.propuesta !== 'dece' || !sigC.requiere_confirmacion) throw new Error('C no queda vencido con propuesta dece');
const casos = [
  abierto(dA, 'C-001', bA),
  abierto(dB, 'C-002', bB),
  {
    docente: DOCENTE_DEMO, caso_id: 'C-003', est: C, curso, paralelo, materia, motivo: 'tarea_no_entregada',
    evidencia: JSON.stringify({ evento: tC.fecha_limite, tarea_id: tC.tarea_id }),
    explicacion: `Tarea no entregada en ${materia} (ultima nota ${notaC}), ${pendC} ${pendC === 1 ? 'pendiente' : 'pendientes'}, día ${plazoC.dia} de 5`,
    fecha_inicio: '2026-01-08', fecha_limite: plazoC.fecha_limite, dia_plazo: plazoC.dia, nota_maxima: 10,
    nivel: 3, estado: 'vencido', propuesta: sigC.propuesta,
    borrador_texto: bC.nivel4_dece.texto, borrador_para: 'dece', borrador_origen: 'precalculado', borrador_estado: 'pendiente',
    payload_ia: '', actualizado: hoyIso,
  },
  abierto(dD, 'C-004', bD),
];
// Idempotencia: con los casos ya cargados, las reglas no repiten A, B, C ni D.
const repetidos = casosReglas(curso, paralelo, materia, tareasOut, casos).filter((d) => demoSet.has(d.est));
if (repetidos.length) throw new Error('detectar repite casos ya existentes');
const evt = (ts, caso_id, actor, accion, detalle) => ({ ts: ts + 'T08:00:00-05:00', caso_id, actor, accion, detalle });
const bitacora = [
  evt(HOY, 'C-001', 'sistema', 'detectar', `Caso abierto: tarea no entregada con límite ${tA.fecha_limite}`),
  evt(HOY, 'C-002', 'sistema', 'detectar', `Caso abierto: tarea no entregada con límite ${tB.fecha_limite}`),
  evt(HOY, 'C-004', 'sistema', 'detectar', `Caso abierto: tarea no entregada con límite ${tD.fecha_limite}`),
  evt('2025-12-15', 'C-003', 'sistema', 'detectar', `Caso abierto: tarea no entregada con límite ${tC.fecha_limite}`),
  evt('2025-12-15', 'C-003', 'docente', 'aprobar', 'Mensaje al estudiante aprobado y enviado (nivel 0 docente)'),
  evt('2025-12-22', 'C-003', 'docente', 'confirmar_escalar', 'Plazo vencido; escala a mentoría (nivel 1)'),
  evt('2025-12-22', 'C-003', 'docente', 'aprobar', 'Mensaje a mentoría aprobado y enviado'),
  evt('2025-12-30', 'C-003', 'docente', 'confirmar_escalar', 'Plazo vencido; escala a coordinación (nivel 2)'),
  evt('2025-12-30', 'C-003', 'docente', 'aprobar', 'Mensaje a coordinación aprobado y enviado'),
  evt(ESCALADA_C, 'C-003', 'docente', 'confirmar_escalar', 'Plazo vencido; escala a padre (nivel 3)'),
  evt(ESCALADA_C, 'C-003', 'docente', 'aprobar', 'Mensaje a la familia aprobado y enviado'),
  evt(HOY, 'C-003', 'sistema', 'vencido', 'Plazo vencido en nivel padre; se propone derivar a DECE (requiere confirmar)'),
];

// ---------- resumen.csv y pendientes.csv ----------
// Todos los grupos (curso+paralelo+materia): las reglas reales sobre el seed, sin repetir los casos demo.
const casosTodos = [...casos];
const grupos = [...new Set(estudiantes.map((e) => e.curso + '|' + e.paralelo))].flatMap((cp) => materias.map((m) => [...cp.split('|'), m]));
for (const [c, p, m] of grupos) casosTodos.push(...casosReglas(c, p, m, tareasOut, casos));
const casosPor = new Map();
for (const c of casosTodos) {
  const k = c.est + '|' + c.materia;
  if (!casosPor.has(k)) casosPor.set(k, []);
  casosPor.get(k).push(c);
}
const notaDe = new Map(notasQ1.map((n) => [n.est + '|' + n.materia + '|' + n.parcial, n.nota]));
const faltasPor = new Map();
for (const f of faltasOut) faltasPor.set(f.est + '|' + f.materia, (faltasPor.get(f.est + '|' + f.materia) ?? 0) + 1);
const pendPor = new Map();
for (const t of tareasOut) {
  if (t.estado !== 'no_entregada') continue; // pendiente de verdad: vencida y sin entregar
  const k = t.est + '|' + t.materia;
  if (!pendPor.has(k)) pendPor.set(k, []);
  pendPor.get(k).push(t);
}
const NOTA_MINIMA = 7; // mismo umbral que detectar() (nota_baja)
const UMBRAL_TENDENCIA = 0.5; // diferencia P3 - P1
const FALTAS_REITERADAS = 3;
const f2 = (x) => x.toFixed(2);
const resumen = [];
for (const e of estudiantes) {
  for (const m of materias) {
    const k = e.codigo + '|' + m;
    const ps = [1, 2, 3].map((i) => notaDe.get(k + '|' + i));
    if (ps.some((x) => x === undefined)) continue;
    const prom = ps.reduce((s, x) => s + x, 0) / 3;
    const dif = ps[2] - ps[0];
    const tendencia = dif <= -UMBRAL_TENDENCIA ? 'baja' : dif >= UMBRAL_TENDENCIA ? 'sube' : 'estable';
    const pend = (pendPor.get(k) ?? []).length;
    const nFaltas = faltasPor.get(k) ?? 0;
    const cs = casosPor.get(k) ?? [];
    const motivos = [...new Set(cs.map((c) => c.motivo))];
    if (prom < NOTA_MINIMA) motivos.push('promedio_bajo');
    if (tendencia === 'baja') motivos.push('tendencia_baja');
    if (pend > 0 && !motivos.includes('tarea_no_entregada')) motivos.push('pendientes');
    if (nFaltas >= FALTAS_REITERADAS && !motivos.includes('falta_injustificada')) motivos.push('faltas_reiteradas');
    // Caso principal: el más urgente (vencido primero, luego mayor día de plazo).
    // Los casos informativos (entrega tardía por olvido) no definen plazo, nivel ni propuesta.
    const principalCaso = [...cs].filter((c) => c.estado !== 'informativo').sort((a, b) => (b.estado === 'vencido') - (a.estado === 'vencido') || b.dia_plazo - a.dia_plazo)[0];
    resumen.push({
      docente: docenteDe(e.curso, e.paralelo, m), est: e.codigo, curso: e.curso, paralelo: e.paralelo, materia: m,
      p1: f2(ps[0]), p2: f2(ps[1]), p3: f2(ps[2]), promedio: f2(prom), tendencia,
      pendientes: pend, faltas: nFaltas, motivos: motivos.join('|'),
      dia_plazo: principalCaso ? principalCaso.dia_plazo : 0,
      nivel: principalCaso ? principalCaso.nivel : 0,
      estado: principalCaso ? principalCaso.estado : (cs.length ? 'informativo' : 'sin_caso'),
      propuesta: principalCaso ? principalCaso.propuesta : 'ninguna',
    });
  }
}
const pendientesOut = [];
for (const e of estudiantes) {
  for (const m of materias) {
    for (const t of (pendPor.get(e.codigo + '|' + m) ?? []).sort((a, b) => a.fecha_limite.localeCompare(b.fecha_limite))) {
      const pl = diaPlazoR(t.fecha_limite, HOY);
      pendientesOut.push({
        docente: docenteDe(t.curso, t.paralelo, t.materia), est: t.est, curso: t.curso, paralelo: t.paralelo, materia: t.materia,
        tarea_id: t.tarea_id, fecha_limite: t.fecha_limite, dia_plazo: pl.dia, estado: pl.vencido ? 'vencido' : 'en_plazo',
      });
    }
  }
}

// ---------- promedios por grupo de DOC-01 y verificaciones del escenario ----------
const promediosGrupos = gruposDemo
  .map((g) => ({ ...g, promedio: Number(promGrupo(g.curso, g.paralelo, g.materia).toFixed(3)) }))
  .sort((x, y) => x.promedio - y.promedio || x.curso.localeCompare(y.curso));
const peorGrupo = promediosGrupos[0];
const mejorGrupo = promediosGrupos[promediosGrupos.length - 1];
if (!esPeor(peorGrupo) || promediosGrupos[1].promedio - peorGrupo.promedio < MARGEN_PEOR - 0.01) throw new Error('10mo A no es claramente el peor grupo');
const doc1 = (r) => r.docente === DOCENTE_DEMO && r.materia === MATERIA_DEMO;
const enPlazoDoc1 = pendientesOut.filter((r) => doc1(r) && r.estado === 'en_plazo');
const estEnPlazo = [...new Set(enPlazoDoc1.map((r) => r.est))].sort();
if (estEnPlazo.join() !== [A, B, D].sort().join()) throw new Error('Pendientes en plazo de DOC-01 distintos de A, B, D: ' + estEnPlazo.join());
const vencidosPadre = resumen.filter((r) => doc1(r) && r.nivel === 3 && r.estado === 'vencido' && r.propuesta === 'dece');
const vencidosDoc1 = resumen.filter((r) => doc1(r) && r.estado === 'vencido');
if (vencidosDoc1.length !== 1 || vencidosDoc1[0].est !== C) throw new Error('DOC-01 Matemática debe tener un solo caso vencido (C)');
if (vencidosPadre.length !== 1 || vencidosPadre[0].est !== C) throw new Error('Debe haber un solo EST en nivel padre vencido (C)');
const rA = resumen.find((r) => r.est === A && r.materia === materia);
const rB = resumen.find((r) => r.est === B && r.materia === materia);
const rD = resumen.find((r) => r.est === D && r.materia === materia);
if (rA.dia_plazo !== 4 || rB.dia_plazo !== 5 || rD.dia_plazo !== 2) throw new Error('Dias de plazo del resumen incorrectos');

const casosDemo = {
  hoy: HOY,
  docente: DOCENTE_DEMO,
  curso, paralelo, materia,
  est: { A, B, C, D },
  nota: 'Datos sintéticos. Escenario de DOC-01 Matemática en 10mo EGB A, el peor grupo del docente. A, B y D tienen una tarea pendiente dentro del plazo de 5 días hábiles (A día 4, B día 5, D día 2); su caso está abierto y el borrador al estudiante queda pendiente de aprobación. C está en nivel padre y vencido: propone DECE (plantilla neutra, sin IA, requiere confirmar:true). Los borradores usan solo códigos EST, sin nombres.',
  promedios_grupos_matematica_doc01: promediosGrupos,
  peor_grupo: { curso: peorGrupo.curso, paralelo: peorGrupo.paralelo, promedio: peorGrupo.promedio },
  mejor_grupo: { curso: mejorGrupo.curso, paralelo: mejorGrupo.paralelo, promedio: mejorGrupo.promedio },
  casos,
  bitacora,
  borradores_por_nivel: { 'C-001': bA, 'C-002': bB, 'C-003': bC, 'C-004': bD },
  casos_detectados_por_reglas: detectados.map((d) => ({ est: d.est, motivo: d.motivo, fecha_evento: JSON.parse(d.evidencia).evento, dia_plazo: d.dia_plazo })).sort((x, y) => x.est.localeCompare(y.est) || x.motivo.localeCompare(y.motivo)),
};

// ---------- escritura ----------
// fecha_asignada no se escribe: es fecha_limite menos 5 días hábiles (ahorra ~130 KB del seed).
const colsT = ['tarea_id', 'curso', 'paralelo', 'materia', 'est', 'fecha_limite', 'fecha_entrega', 'estado'];
const colsR = ['docente', 'est', 'curso', 'paralelo', 'materia', 'p1', 'p2', 'p3', 'promedio', 'tendencia', 'pendientes', 'faltas', 'motivos', 'dia_plazo', 'nivel', 'estado', 'propuesta'];
const colsP = ['docente', 'est', 'curso', 'paralelo', 'materia', 'tarea_id', 'fecha_limite', 'dia_plazo', 'estado'];
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'estudiantes_min.csv'), aCsv(['codigo', 'curso', 'paralelo'], estudiantes));
writeFileSync(join(OUT, 'notas_q1.csv'), aCsv(['docente', 'est', 'curso', 'paralelo', 'materia', 'parcial', 'fecha', 'nota'], notasOut));
writeFileSync(join(OUT, 'faltas.csv'), aCsv(['docente', 'est', 'curso', 'paralelo', 'materia', 'fecha'], faltasOut));
writeFileSync(join(OUT, 'tareas.csv'), aCsv(colsT, tareasOut));
writeFileSync(join(OUT, 'resumen.csv'), aCsv(colsR, resumen));
writeFileSync(join(OUT, 'pendientes.csv'), aCsv(colsP, pendientesOut));
writeFileSync(join(OUT, 'casos_demo.json'), JSON.stringify(casosDemo, null, 2) + '\n');

console.log(`Docente ${DOCENTE_DEMO} (${MATERIA_DEMO}, paralelos A), promedio Q1 por grupo (peor a mejor):`);
for (const g of promediosGrupos) console.log(`  ${g.curso} ${g.paralelo}: ${g.promedio.toFixed(3)}`);
console.log(`PEOR grupo: ${peorGrupo.curso} ${peorGrupo.paralelo} = ${peorGrupo.promedio.toFixed(3)} (antes del ajuste ${promOriginal10A.toFixed(3)}); MEJOR grupo: ${mejorGrupo.curso} ${mejorGrupo.paralelo} = ${mejorGrupo.promedio.toFixed(3)}`);
console.log(`Escenario demo en ${curso} ${paralelo} / ${materia} / ${DOCENTE_DEMO} (hoy=${HOY}):`);
console.log(`  A (pendiente, día ${rA.dia_plazo} de 5): ${A}`);
console.log(`  B (pendiente, día ${rB.dia_plazo} de 5): ${B}`);
console.log(`  D (pendiente, día ${rD.dia_plazo} de 5): ${D}`);
console.log(`  C (nivel padre, vencido, propuesta dece): ${C}`);
console.log(`Escrito en ${OUT} (estudiantes=${estudiantes.length}, notas_q1=${notasOut.length}, faltas=${faltasOut.length}, tareas=${tareasOut.length}, resumen=${resumen.length}, pendientes=${pendientesOut.length})`);

// ---------- siembra opcional ----------
if (seedUrl) {
  const body = {
    tablas: { estudiantes_min: estudiantes, notas_q1: notasOut, faltas: faltasOut, tareas: tareasOut, resumen, pendientes: pendientesOut, casos, bitacora },
  };
  if (reset) body.reset = true;
  try {
    const res = await fetch(seedUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const txt = await res.text();
    console.log(`POST ${seedUrl} -> HTTP ${res.status} ${txt.slice(0, 300)}`);
    if (!res.ok) process.exitCode = 1;
  } catch (err) {
    console.error('Fallo el POST de siembra: ' + err.message);
    process.exitCode = 1;
  }
}

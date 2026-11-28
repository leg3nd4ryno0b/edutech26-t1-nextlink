#!/usr/bin/env node
// Genera 02_datos_base.sql, 05_datos_contactos.sql y csv/{notas,tareas,faltas}.csv.
// Uso (desde repo-t1): node supabase/generar.mjs --dataset <ruta> [--seed <carpeta>] [--out <carpeta>]
// Node puro, sin dependencias. Salida determinista: sin azar y sin fecha actual.
// Privacidad: del dataset solo se toman códigos, curso, paralelo y materia. Nunca nombres,
// necesidad educativa, beca ni pensiones. De representantes solo el código REP-###.
// Correos y teléfonos son SINTÉTICOS y se fabrican aquí a partir de los códigos.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const datasetDir = opt('--dataset');
if (!datasetDir) {
  console.error('Uso: node supabase/generar.mjs --dataset <ruta> [--seed <carpeta>] [--out <carpeta>]');
  process.exit(1);
}
const here = fileURLToPath(new URL('./', import.meta.url));
const SEED = resolve(opt('--seed') ?? join(here, '../data/seed'));
const OUT = resolve(opt('--out') ?? here);

// ---------- utilidades ----------
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const src = text.replace(/^﻿/, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (c !== '\r') field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  const [header, ...rest] = rows;
  return rest
    .filter((r) => !(r.length === 1 && r[0] === ''))
    .map((r, n) => {
      if (r.length !== header.length) throw new Error(`CSV: fila ${n + 2} con ${r.length} campos y se esperaban ${header.length}`);
      return Object.fromEntries(header.map((h, i) => [h, r[i]]));
    });
}

// Lee un CSV y se queda solo con las columnas pedidas.
function read(dir, file, columns) {
  return parseCsv(readFileSync(join(dir, file), 'utf8')).map((row) =>
    Object.fromEntries(columns.map((c) => {
      if (!(c in row)) throw new Error(`${file}: falta la columna ${c}`);
      return [c, row[c]];
    })),
  );
}

function check(ok, message) {
  if (!ok) throw new Error(message);
}
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const sortBy = (list, key) => [...list].sort((a, b) => byText(key(a), key(b)));
function unique(list, key, what) {
  const seen = new Set();
  for (const item of list) {
    const k = key(item);
    check(!seen.has(k), `${what}: clave repetida ${k}`);
    seen.add(k);
  }
}
const sql = (v) => (v === null ? 'null' : typeof v === 'boolean' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const insert = (table, columns, rows) =>
  `insert into public.${table} (${columns.join(', ')}) values\n` +
  rows.map((r) => `  (${r.map(sql).join(', ')})`).join(',\n') +
  '\non conflict do nothing;\n';
const csvCell = (v) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const toCsv = (columns, rows) => [columns.join(','), ...rows.map((r) => columns.map((c) => csvCell(r[c])).join(','))].join('\n') + '\n';

// ---------- dataset (solo columnas permitidas) ----------
const horarios = read(datasetDir, 'horarios.csv', ['curso', 'paralelo', 'materia', 'docente_codigo']);
const docentes = read(datasetDir, 'docentes.csv', ['codigo']).map((d) => d.codigo).sort(byText);
const estudiantes = sortBy(read(datasetDir, 'estudiantes.csv', ['codigo', 'curso', 'paralelo', 'representante_codigo']), (e) => e.codigo);

unique(docentes, (d) => d, 'docentes.csv');
unique(estudiantes, (e) => e.codigo, 'estudiantes.csv');
check(docentes.every((d) => /^DOC-\d{2}$/.test(d)), 'docentes.csv: código con formato inesperado');
check(estudiantes.every((e) => /^EST-\d{3}$/.test(e.codigo) && /^REP-\d{3}$/.test(e.representante_codigo)), 'estudiantes.csv: código con formato inesperado');
check(estudiantes.every((e) => /^(8vo EGB|9no EGB|10mo EGB|[123](ro|do) BGU)$/.test(e.curso) && /^[A-Z]$/.test(e.paralelo)), 'estudiantes.csv: curso o paralelo inesperado');

const assignmentKey = (materia, curso, paralelo) => [materia, curso, paralelo].join('|');
const assignments = new Map();
for (const h of horarios) {
  check(docentes.includes(h.docente_codigo), `horarios.csv: docente desconocido ${h.docente_codigo}`);
  const k = assignmentKey(h.materia, h.curso, h.paralelo);
  check(!assignments.has(k) || assignments.get(k).docente === h.docente_codigo, `horarios.csv: más de un docente para ${k}`);
  assignments.set(k, { docente: h.docente_codigo, materia: h.materia, curso: h.curso, paralelo: h.paralelo });
}
const asignaciones = sortBy([...assignments.values()], (a) => [a.docente, a.curso, a.paralelo, a.materia].join('|'));
const materias = [...new Set(asignaciones.map((a) => a.materia))].sort(byText);
const studentByCode = new Map(estudiantes.map((e) => [e.codigo, e]));

// ---------- seed académico ----------
const minimal = read(SEED, 'estudiantes_min.csv', ['codigo', 'curso', 'paralelo']);
check(minimal.length === estudiantes.length, 'El seed y el dataset no tienen los mismos estudiantes');
for (const m of minimal) {
  const e = studentByCode.get(m.codigo);
  check(e && e.curso === m.curso && e.paralelo === m.paralelo, `El seed no coincide con el dataset en ${m.codigo}`);
}

const NOTA_COLS = ['est', 'materia', 'parcial', 'fecha', 'nota'];
const TAREA_COLS = ['tarea_id', 'est', 'materia', 'fecha_limite', 'fecha_entrega', 'estado'];
const FALTA_COLS = ['est', 'materia', 'fecha'];
const notas = read(SEED, 'notas_q1.csv', [...NOTA_COLS, 'docente']);
const tareas = read(SEED, 'tareas.csv', TAREA_COLS);
const faltas = read(SEED, 'faltas.csv', [...FALTA_COLS, 'docente']);

const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z'));
function checkRow(row, file) {
  const e = studentByCode.get(row.est);
  check(e, `${file}: estudiante desconocido ${row.est}`);
  const a = assignments.get(assignmentKey(row.materia, e.curso, e.paralelo));
  check(a, `${file}: no hay docente para ${row.materia} de ${row.est}`);
  if (row.docente !== undefined) check(row.docente === a.docente, `${file}: el docente del seed no coincide con horarios.csv (${row.est})`);
}
for (const n of notas) {
  checkRow(n, 'notas_q1.csv');
  check(/^[123]$/.test(n.parcial) && isDate(n.fecha) && /^\d{1,2}(\.\d{1,2})?$/.test(n.nota) && Number(n.nota) <= 10, `notas_q1.csv: valor inválido (${n.est})`);
}
for (const t of tareas) {
  checkRow(t, 'tareas.csv');
  check(/^T-\d{6}$/.test(t.tarea_id) && isDate(t.fecha_limite) && (t.fecha_entrega === '' || isDate(t.fecha_entrega)), `tareas.csv: valor inválido (${t.tarea_id})`);
  check(['entregada', 'no_entregada', 'pendiente', 'tardia_olvido'].includes(t.estado), `tareas.csv: estado desconocido ${t.estado}`);
}
for (const f of faltas) {
  checkRow(f, 'faltas.csv');
  check(isDate(f.fecha), `faltas.csv: fecha inválida (${f.est})`);
}
unique(notas, (n) => [n.est, n.materia, n.parcial].join('|'), 'notas');
unique(tareas, (t) => t.tarea_id, 'tareas');
unique(faltas, (f) => [f.est, f.materia, f.fecha].join('|'), 'faltas');

// ---------- contactos sintéticos ----------
const pad = (n, size) => String(n).padStart(size, '0');
const numberOf = (code) => Number(code.slice(code.indexOf('-') + 1));
const tag = (code) => code.toLowerCase().replace('-', '');
const email = (local) => `${local}@example.com`; // dominio reservado: no entrega correo
// +593000...: ningún número de Ecuador empieza con 0 después del código de país.
const phone = (block, n) => `+593000${block}${pad(n, 5)}`;

// Los representantes de los estudiantes del escenario de demo siempre aceptan avisos.
const demo = JSON.parse(readFileSync(join(SEED, 'casos_demo.json'), 'utf8'));
const demoReps = new Set(Object.values(demo.est).map((code) => {
  const e = studentByCode.get(code);
  check(e, `casos_demo.json: estudiante desconocido ${code}`);
  return e.representante_codigo;
}));
// El resto acepta, salvo uno de cada diez, para poder probar el caso "no acepta".
const representantes = [...new Set(estudiantes.map((e) => e.representante_codigo))].sort(byText).map((code) => ({
  codigo: code,
  correo: email(tag(code)),
  telefono: phone(1, numberOf(code)),
  canal_preferido: 'correo',
  acepta_avisos: demoReps.has(code) || numberOf(code) % 10 !== 0,
}));

const COURSE_ORDER = ['8vo EGB', '9no EGB', '10mo EGB', '1ro BGU', '2do BGU', '3ro BGU'];
const courseTag = (curso) => curso.match(/^\d+/)[0] + (curso.endsWith('BGU') ? 'bgu' : '');
const courses = COURSE_ORDER.filter((c) => estudiantes.some((e) => e.curso === c));
check(courses.length === new Set(estudiantes.map((e) => e.curso)).size, 'Hay cursos que el generador no conoce');
const personalApoyo = [
  ...courses.map((curso) => ({ rol: 'mentoria', curso, correo: email(`mentoria.${courseTag(curso)}`) })),
  { rol: 'coordinacion', curso: null, correo: email('coordinacion') },
  { rol: 'dece', curso: null, correo: email('dece') },
].map((p, i) => ({ ...p, telefono: phone(2, i + 1) }));

// ---------- 02_datos_base.sql ----------
const header = (title) =>
  `-- ${title}\n-- GENERADO por supabase/generar.mjs. No lo edites a mano.\n-- Datos sintéticos: solo códigos. Se puede ejecutar más de una vez: no pisa filas que ya existan.\n`;

const datosBase = `${header('02_datos_base.sql · Materias, docentes, estudiantes y asignaciones. Ejecutar después de 01.')}
begin;

${insert('materias', ['nombre'], materias.map((m) => [m]))}
-- Correos PROVISIONALES. example.com no recibe correo.
${insert('docentes', ['codigo', 'email'], docentes.map((d) => [d, email(tag(d))]))}
${insert('estudiantes', ['codigo', 'curso', 'paralelo'], estudiantes.map((e) => [e.codigo, e.curso, e.paralelo]))}
${insert('asignaciones', ['docente_codigo', 'materia', 'curso', 'paralelo'], asignaciones.map((a) => [a.docente, a.materia, a.curso, a.paralelo]))}
commit;

-- ------------------------------------------------------------------
-- CAMBIAR EL CORREO DE DOC-01 (solo la administración, en el SQL Editor)
-- Para la demo no hace falta: basta con crear el usuario doc01@example.com con Auto Confirm.
-- Si usas otro correo, debe ser el buzón de un INTEGRANTE DEL EQUIPO, nunca el de un docente real.
-- Copia estas líneas a una consulta nueva, quita los "--" y escribe el correo allí.
-- NUNCA escribas un correo real en este archivo ni en el repositorio.
-- "user_id = null" desvincula la cuenta anterior, si la había. Hazlo ANTES de crear la cuenta.
--
-- update public.docentes
--    set email = lower('CORREO_DE_UN_INTEGRANTE_DEL_EQUIPO'), user_id = null
--  where codigo = 'DOC-01';
-- ------------------------------------------------------------------
`;

// ---------- 05_datos_contactos.sql ----------
const datosContactos = `${header('05_datos_contactos.sql · Contactos SINTÉTICOS. Ejecutar después de 04.')}
begin;

${insert('docente_perfil', ['docente_codigo', 'telefono', 'activo'], docentes.map((d) => [d, phone(0, numberOf(d)), true]))}
${insert('representantes', ['codigo', 'correo', 'telefono', 'canal_preferido', 'acepta_avisos'], representantes.map((r) => [r.codigo, r.correo, r.telefono, r.canal_preferido, r.acepta_avisos]))}
${insert('estudiante_representante', ['est', 'rep'], estudiantes.map((e) => [e.codigo, e.representante_codigo]))}
${insert('estudiante_contacto', ['est', 'correo'], estudiantes.map((e) => [e.codigo, email(tag(e.codigo))]))}
${insert('personal_apoyo', ['rol', 'curso', 'correo', 'telefono'], personalApoyo.map((p) => [p.rol, p.curso, p.correo, p.telefono]))}
commit;

-- ------------------------------------------------------------------
-- DEMO CON GMAIL: todos los correos de contacto van a UN SOLO buzón del equipo.
-- Así ningún mensaje puede llegar a un tercero: todo lo que va a "buzón+etiqueta" llega a ese buzón.
-- Copia estas líneas a una consulta nueva del SQL Editor, quita los "--" y reemplaza
-- CUENTA_DEL_EQUIPO (las 3 veces) por la parte anterior a @gmail.com de un buzón DEL EQUIPO.
-- NUNCA guardes la dirección real en este archivo ni en el repositorio.
-- Se puede repetir. No toca docentes.email, que es el correo de inicio de sesión.
--
-- begin;
-- update public.representantes
--    set correo = 'CUENTA_DEL_EQUIPO+' || regexp_replace(split_part(correo, '@', 1), '^.*[+]', '') || '@gmail.com';
-- update public.estudiante_contacto
--    set correo = 'CUENTA_DEL_EQUIPO+' || regexp_replace(split_part(correo, '@', 1), '^.*[+]', '') || '@gmail.com';
-- update public.personal_apoyo
--    set correo = 'CUENTA_DEL_EQUIPO+' || regexp_replace(split_part(correo, '@', 1), '^.*[+]', '') || '@gmail.com';
-- commit;
-- ------------------------------------------------------------------
`;

// ---------- escritura ----------
mkdirSync(join(OUT, 'csv'), { recursive: true });
writeFileSync(join(OUT, '02_datos_base.sql'), datosBase);
writeFileSync(join(OUT, '05_datos_contactos.sql'), datosContactos);
writeFileSync(join(OUT, 'csv', 'notas.csv'), toCsv(NOTA_COLS, notas));
writeFileSync(join(OUT, 'csv', 'tareas.csv'), toCsv(TAREA_COLS, tareas));
writeFileSync(join(OUT, 'csv', 'faltas.csv'), toCsv(FALTA_COLS, faltas));

const doc01 = asignaciones.filter((a) => a.docente === 'DOC-01');
const doc01Students = estudiantes.filter((e) => doc01.some((a) => a.curso === e.curso && a.paralelo === e.paralelo));
const vacias = tareas.filter((t) => t.fecha_entrega === '').length;
console.log(`materias=${materias.length} docentes=${docentes.length} estudiantes=${estudiantes.length} asignaciones=${asignaciones.length}`);
console.log(`notas=${notas.length} tareas=${tareas.length} (sin fecha_entrega=${vacias}) faltas=${faltas.length}`);
console.log(`DOC-01: estudiantes=${doc01Students.length} materias=${[...new Set(doc01.map((a) => a.materia))].join(', ')}`);
console.log(`representantes=${representantes.length} (aceptan avisos=${representantes.filter((r) => r.acepta_avisos).length}) estudiante_representante=${estudiantes.length} estudiante_contacto=${estudiantes.length} docente_perfil=${docentes.length} personal_apoyo=${personalApoyo.length}`);
console.log(`Escrito en ${OUT}`);

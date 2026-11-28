#!/usr/bin/env node
// Genera el JSON estatico del panel a partir de data/seed/.
// Uso: node src/build-panel.mjs [--docente DOC-01] [--hoy 2026-01-15] [--out <carpeta>]
// Escribe <out>/panel-<docente>.json, <out>/lovable/students.json y <out>/lovable/drafts.json.
// Salida determinista: sin reloj ni azar.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { construirPanel, adaptarParaUI } from './panel.mjs';

const args = process.argv.slice(2);
function opcion(nombre, defecto) {
  const i = args.indexOf(nombre);
  if (i < 0) return defecto;
  const v = args[i + 1];
  if (v === undefined || v.startsWith('--')) fallar(`Falta el valor de ${nombre}`);
  return v;
}
function fallar(mensaje) {
  console.error(mensaje);
  process.exit(1);
}

const docente = opcion('--docente', 'DOC-01');
const hoy = opcion('--hoy', '2026-01-15');
const out = opcion('--out', fileURLToPath(new URL('../data/panel/', import.meta.url)));
if (!/^DOC-\d+$/.test(docente)) fallar('--docente debe tener la forma DOC-01');
if (!/^\d{4}-\d{2}-\d{2}$/.test(hoy)) fallar('--hoy debe tener la forma AAAA-MM-DD');

const seed = fileURLToPath(new URL('../data/seed/', import.meta.url));

function leerCsv(nombre) {
  const texto = readFileSync(join(seed, nombre), 'utf8');
  const filas = [];
  let fila = [];
  let campo = '';
  let comillas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (comillas) {
      if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') comillas = false;
      else campo += c;
    } else if (c === '"') comillas = true;
    else if (c === ',') { fila.push(campo); campo = ''; }
    else if (c === '\n') { fila.push(campo); filas.push(fila); fila = []; campo = ''; }
    else if (c !== '\r') campo += c;
  }
  if (campo !== '' || fila.length) { fila.push(campo); filas.push(fila); }
  const [cabecera, ...resto] = filas;
  return resto.filter((f) => !(f.length === 1 && f[0] === '')).map((f, n) => {
    if (f.length !== cabecera.length) fallar(`${nombre}: la fila ${n + 2} no tiene ${cabecera.length} columnas`);
    return Object.fromEntries(cabecera.map((h, i) => [h, f[i]]));
  });
}

const demo = JSON.parse(readFileSync(join(seed, 'casos_demo.json'), 'utf8'));
const panel = construirPanel({
  resumen: leerCsv('resumen.csv'),
  pendientes: leerCsv('pendientes.csv'),
  notas: leerCsv('notas_q1.csv'),
  faltas: leerCsv('faltas.csv'),
  casos: demo.casos,
}, { docente, hoy });

if (!panel.kpis.estudiantes) fallar(`No hay filas de ${docente} en resumen.csv`);
if (hoy !== demo.hoy) {
  console.warn(`AVISO: el seed tiene corte ${demo.hoy}. Con --hoy ${hoy} solo se recalculan los plazos de las tareas de pendientes.csv; ` +
    'el estado de los casos sigue siendo el del corte y no aparecen tareas que vencieran después.');
}

const ui = adaptarParaUI(panel);
mkdirSync(join(out, 'lovable'), { recursive: true });
for (const [ruta, datos] of [
  [join(out, `panel-${docente}.json`), panel],
  [join(out, 'lovable', 'students.json'), ui.students],
  [join(out, 'lovable', 'drafts.json'), ui.drafts],
]) {
  const texto = JSON.stringify(datos, null, 2) + '\n';
  writeFileSync(ruta, texto);
  console.log(`Escrito ${ruta} (${Buffer.byteLength(texto)} bytes)`);
}

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SEED = fileURLToPath(new URL('../data/seed/', import.meta.url));
const GENERADOR = fileURLToPath(new URL('./generar-datos.mjs', import.meta.url));
const DATASET = process.env.DATASET_DIR ?? fileURLToPath(new URL('../../dataset/x/dataset-ficticio-colegio/', import.meta.url));
const hayDataset = existsSync(join(DATASET, 'estudiantes.csv'));

// CSV simple del seed: sin comas ni comillas dentro de los campos.
function leerCsv(dir, nombre) {
  const [cab, ...filas] = readFileSync(join(dir, nombre), 'utf8').trim().split('\n');
  const cols = cab.split(',');
  return filas.map((f) => Object.fromEntries(f.split(',').map((v, i) => [cols[i], v])));
}
const resumen = leerCsv(SEED, 'resumen.csv');
const pendientes = leerCsv(SEED, 'pendientes.csv');
const doc1Mat = (r) => r.docente === 'DOC-01' && r.materia === 'Matemática';

test('resumen.csv: columnas y una fila por estudiante y materia', () => {
  const cab = readFileSync(join(SEED, 'resumen.csv'), 'utf8').split('\n')[0];
  assert.equal(cab, 'docente,est,curso,paralelo,materia,p1,p2,p3,promedio,tendencia,pendientes,faltas,motivos,dia_plazo,nivel,estado,propuesta');
  assert.equal(resumen.length, 240 * 7);
  assert.equal(new Set(resumen.map((r) => r.est + '|' + r.materia)).size, resumen.length);
  assert.ok(resumen.every((r) => ['baja', 'estable', 'sube'].includes(r.tendencia)));
  assert.ok(resumen.every((r) => /^DOC-\d\d$/.test(r.docente)));
});

test('DOC-01 enseña solo Matemática en los paralelos A', () => {
  const filas = resumen.filter((r) => r.docente === 'DOC-01');
  assert.ok(filas.length > 0);
  assert.ok(filas.every((r) => r.materia === 'Matemática' && r.paralelo === 'A'));
  assert.equal(new Set(filas.map((r) => r.curso)).size, 6);
});

test('10mo EGB A es el peor grupo de DOC-01 en Matemática por promedio, con margen claro', () => {
  const por = new Map();
  for (const r of resumen.filter(doc1Mat)) {
    const k = r.curso + ' ' + r.paralelo;
    const a = por.get(k) ?? { s: 0, c: 0 };
    a.s += Number(r.promedio); a.c++;
    por.set(k, a);
  }
  const orden = [...por].map(([k, a]) => [k, a.s / a.c]).sort((x, y) => x[1] - y[1]);
  assert.equal(orden.length, 6);
  assert.equal(orden[0][0], '10mo EGB A');
  assert.ok(orden[1][1] - orden[0][1] >= 0.3, `margen insuficiente: ${orden[1][1] - orden[0][1]}`);
});

test('DOC-01: 3 EST con pendientes en plazo (uno en día 5 de 5) y 1 en nivel padre vencido con propuesta dece', () => {
  const enPlazo = pendientes.filter((r) => doc1Mat(r) && r.estado === 'en_plazo');
  assert.equal(new Set(enPlazo.map((r) => r.est)).size, 3);
  assert.equal(enPlazo.length, 3);
  assert.ok(enPlazo.every((r) => Number(r.dia_plazo) >= 1 && Number(r.dia_plazo) <= 5));
  assert.ok(enPlazo.some((r) => Number(r.dia_plazo) === 5));
  const padre = resumen.filter((r) => doc1Mat(r) && r.nivel === '3' && r.estado === 'vencido');
  assert.equal(padre.length, 1);
  assert.equal(padre[0].propuesta, 'dece');
  assert.equal(resumen.filter((r) => doc1Mat(r) && r.estado === 'vencido').length, 1);
});

test('casos_demo.json coincide con el resumen y no tiene datos personales', () => {
  const texto = readFileSync(join(SEED, 'casos_demo.json'), 'utf8');
  const demo = JSON.parse(texto);
  assert.equal(demo.docente, 'DOC-01');
  assert.equal(`${demo.curso} ${demo.paralelo}`, '10mo EGB A');
  assert.deepEqual(Object.keys(demo.est).sort(), ['A', 'B', 'C', 'D']);
  const fila = (est) => resumen.find((r) => r.est === est && r.materia === 'Matemática');
  assert.equal(fila(demo.est.B).dia_plazo, '5');
  assert.equal(fila(demo.est.C).propuesta, 'dece');
  assert.equal(demo.casos.length, 4);
  for (const c of demo.casos) assert.match(c.est, /^EST-\d{3}$/);
  assert.doesNotMatch(texto, /REP-|TDAH|dislexia|discalculia|discapacidad|necesidad/i);
  assert.equal(demo.peor_grupo.curso + ' ' + demo.peor_grupo.paralelo, '10mo EGB A');
});

test('seed: menos de 1,5 MB en total', () => {
  const total = readdirSync(SEED).reduce((s, f) => s + readFileSync(join(SEED, f)).length, 0);
  assert.ok(total < 1_500_000, `seed pesa ${total} bytes`);
});

test('generador: determinista, igual al seed versionado y sin nombres ni NEE', { skip: !hayDataset && 'dataset no encontrado (usa DATASET_DIR)' }, () => {
  const dirs = [mkdtempSync(join(tmpdir(), 'seed-a-')), mkdtempSync(join(tmpdir(), 'seed-b-'))];
  try {
    for (const d of dirs) execFileSync(process.execPath, [GENERADOR, '--dataset', DATASET, '--out', d], { stdio: 'pipe' });
    const hash = (dir) => Object.fromEntries(readdirSync(dir).sort().map((f) => [f, createHash('sha256').update(readFileSync(join(dir, f))).digest('hex')]));
    const [h1, h2] = dirs.map(hash);
    assert.deepEqual(h1, h2);
    assert.deepEqual(h1, hash(SEED));
    const nombres = readFileSync(join(DATASET, 'estudiantes.csv'), 'utf8').trim().split('\n').slice(1).map((l) => l.split(',')[1]);
    assert.equal(nombres.length, 240);
    for (const f of readdirSync(SEED)) {
      const t = readFileSync(join(SEED, f), 'utf8');
      for (const n of nombres) assert.ok(!t.includes(n), `${f} contiene un nombre`);
      assert.doesNotMatch(t, /REP-|TDAH|dislexia|discalculia|\bTEA\b|discapacidad|necesidad/i, f);
    }
  } finally {
    for (const d of dirs) rmSync(d, { recursive: true, force: true });
  }
});

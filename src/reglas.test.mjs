import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  sumarDiasHabiles, diasHabilesEntre, esHabil, diaPlazo,
  detectar, siguienteNivel, reevaluar, notaConTope
} from './reglas.mjs';

const base = { curso: '9no EGB', paralelo: 'A', materia: 'Matemática' };

test('viernes + 1 dia habil = lunes', () => {
  assert.equal(sumarDiasHabiles('2026-01-09', 1), '2026-01-12');
  assert.equal(sumarDiasHabiles('2026-01-09', 5), '2026-01-16');
  assert.equal(sumarDiasHabiles('2026-01-12', -1), '2026-01-09');
});

test('fines de semana no cuentan', () => {
  assert.equal(esHabil('2026-01-10'), false); // sabado
  assert.equal(esHabil('2026-01-11'), false); // domingo
  assert.equal(esHabil('2026-01-12'), true);
  assert.equal(diasHabilesEntre('2026-01-09', '2026-01-12'), 1);
  assert.equal(diasHabilesEntre('2026-01-09', '2026-01-11'), 0);
  assert.equal(diasHabilesEntre('2026-01-02', '2026-01-16'), 10);
});

test('evento 2026-01-09 -> dia 4 el 15', () => {
  const p = diaPlazo('2026-01-09', '2026-01-15');
  assert.equal(p.dia, 4);
  assert.equal(p.vencido, false);
  assert.equal(p.fecha_limite, '2026-01-16');
});

test('evento 2026-01-08 -> dia 5 el 15 y vencido el 16', () => {
  const a = diaPlazo('2026-01-08', '2026-01-15');
  assert.equal(a.dia, 5);
  assert.equal(a.vencido, false);
  assert.equal(a.fecha_limite, '2026-01-15');
  const b = diaPlazo('2026-01-08', '2026-01-16');
  assert.equal(b.dia, 6);
  assert.equal(b.vencido, true);
});

test('tope 7', () => {
  assert.equal(notaConTope(9.5, true), 7);
  assert.equal(notaConTope(6, true), 6);
  assert.equal(notaConTope(9.5, false), 9.5);
});

const datos = () => ({
  hoy: '2026-01-15',
  notas: [
    { est: 'E1', ...base, fecha: '2026-01-05', nota: 8, tipo: 'parcial' },
    { est: 'E1', ...base, fecha: '2026-01-12', nota: 6.2, tipo: 'parcial' },
    { est: 'E2', ...base, fecha: '2025-12-01', nota: 4, tipo: 'parcial' } // fuera de ventana
  ],
  faltas: [],
  tareas: [
    { tarea_id: 'T1', est: 'E1', ...base, fecha_asignada: '2026-01-02', fecha_limite: '2026-01-09', fecha_entrega: '', estado: 'no_entregada' },
    { tarea_id: 'T2', est: 'E3', ...base, fecha_asignada: '2026-01-02', fecha_limite: '2026-01-08', fecha_entrega: '2026-01-14', estado: 'tardia_olvido' }
  ],
  casosExistentes: []
});

test('detectar: motivos, ventana, explicacion con coma, nota_maxima', () => {
  const casos = detectar(datos());
  const motivos = casos.map(c => `${c.est}:${c.motivo}`).sort();
  assert.deepEqual(motivos, ['E1:nota_baja', 'E1:tarea_no_entregada', 'E3:entrega_tardia_olvido']);
  const nb = casos.find(c => c.motivo === 'nota_baja');
  assert.equal(nb.explicacion, '6,20 en Matemática, 1 pendiente, día 3 de 5');
  assert.equal(nb.nivel, 0);
  const tarde = casos.find(c => c.motivo === 'entrega_tardia_olvido');
  assert.equal(tarde.nota_maxima, 7);
  assert.equal(tarde.dia_plazo, 5);
  // ya entregada: informativo, sin propuesta ni plazo que venza
  assert.equal(tarde.estado, 'informativo');
  assert.equal(tarde.propuesta, 'ninguna');
  assert.equal(tarde.fecha_limite, '');
  assert.equal(casos.find(c => c.motivo === 'tarea_no_entregada').dia_plazo, 4);
});

test('detectar: no duplica casos existentes ni al repetir', () => {
  const d = datos();
  const primera = detectar(d);
  assert.equal(primera.length, 3);
  d.casosExistentes = primera;
  assert.equal(detectar(d).length, 0);
  // existente guardado como lo guarda la Data Table (evidencia en string)
  d.casosExistentes = primera.map(({ lo_que_ve_la_ia, ...c }) => c);
  assert.equal(detectar(d).length, 0);
  // un caso nuevo posterior recibe id siguiente
  d.faltas = [{ est: 'E9', ...base, fecha: '2026-01-14' }];
  const nuevo = detectar(d);
  assert.equal(nuevo.length, 1);
  assert.equal(nuevo[0].caso_id, 'C-004');
});

test('lo_que_ve_la_ia solo tiene la lista blanca', () => {
  const casos = detectar(datos());
  for (const c of casos) {
    assert.deepEqual(Object.keys(c.lo_que_ve_la_ia).sort(),
      ['dia_plazo', 'est', 'materia', 'motivo', 'notas', 'pendientes']);
    assert.deepEqual(JSON.parse(c.payload_ia), c.lo_que_ve_la_ia);
  }
});

test('siguienteNivel: padre -> propuesta dece con confirmacion humana', () => {
  assert.equal(siguienteNivel(0).nivel, 1);
  assert.equal(siguienteNivel(1).nombre, 'coordinacion');
  assert.equal(siguienteNivel(2).nombre, 'padre');
  const s = siguienteNivel(3);
  assert.equal(s.propuesta, 'dece');
  assert.equal(s.automatico, false);
  assert.equal(s.requiere_confirmacion, true);
});

const caso = (extra = {}) => ({
  caso_id: 'C-001', est: 'E1', ...base, motivo: 'tarea_no_entregada',
  evidencia: '{"evento":"2026-01-08"}', fecha_limite: '2026-01-15', nivel: 0,
  estado: 'en_plazo', propuesta: 'ninguna', nota_maxima: 10, ...extra
});

test('reevaluar: entrega en ventana -> recuperar', () => {
  const r = reevaluar(caso(), { hoy: '2026-01-14', entrega: '2026-01-14' });
  assert.equal(r.propuesta, 'recuperar');
  assert.equal(r.caso.propuesta, 'recuperar');
  assert.equal(r.caso.estado, 'en_plazo'); // no cambia solo
});

test('reevaluar: nota >= 7 -> recuperar; nota baja sin vencer -> null', () => {
  assert.equal(reevaluar(caso(), { hoy: '2026-01-14', nota: 8.1 }).propuesta, 'recuperar');
  assert.equal(reevaluar(caso(), { hoy: '2026-01-14', nota: 5 }).propuesta, null);
});

test('reevaluar: entrega por olvido dentro de 5 dias habiles -> recuperar con tope 7', () => {
  const r = reevaluar(caso(), { hoy: '2026-01-14', entrega: { fecha: '2026-01-14', por_olvido: true }, nota: 9 });
  assert.equal(r.propuesta, 'recuperar');
  assert.equal(r.caso.nota_final, 7);
  assert.equal(r.caso.nota_maxima, 7);
});

test('reevaluar: entrega por olvido fuera del plazo no recupera (KB-R2)', () => {
  const r = reevaluar(caso(), { hoy: '2026-01-19', entrega: { fecha: '2026-01-19', por_olvido: true } });
  assert.equal(r.propuesta, 'escalar');
});

test('detectar: entrega tardia por olvido nunca vence ni propone escalar', () => {
  const d = { hoy: '2026-01-15', notas: [], faltas: [], casosExistentes: [],
    tareas: [{ tarea_id: 'T9', est: 'E3', ...base, fecha_limite: '2026-01-02', estado: 'tardia_olvido' }] };
  const [c] = detectar(d);
  assert.equal(c.estado, 'informativo');
  assert.equal(c.propuesta, 'ninguna');
  assert.equal(c.nota_maxima, 7);
  assert.equal(c.fecha_limite, '');
  assert.equal(reevaluar(c, { hoy: '2026-02-20' }).propuesta, null);
});

test('reevaluar: vencido sin mejora -> propone escalar, no escala', () => {
  const r = reevaluar(caso(), { hoy: '2026-01-16' });
  assert.equal(r.propuesta, 'escalar');
  assert.equal(r.caso.nivel, 0);
  assert.equal(r.caso.estado, 'vencido');
  assert.equal(reevaluar(caso(), { hoy: '2026-01-15' }).propuesta, null);
});

test('reevaluar: desde padre vencido propone dece (requiere confirmacion)', () => {
  const r = reevaluar(caso({ nivel: 3 }), { hoy: '2026-01-16' });
  assert.equal(r.propuesta, 'escalar');
  assert.equal(r.caso.propuesta, 'dece');
  assert.equal(r.caso.requiere_confirmacion, true);
  assert.equal(r.caso.nivel, 3);
});

test('bloque pegable: sin imports, sin APIs de Node', () => {
  const src = readFileSync(new URL('./reglas.mjs', import.meta.url), 'utf8');
  const bloque = src.split('INICIO BLOQUE PEGABLE')[1].split('FIN BLOQUE PEGABLE')[0];
  assert.doesNotMatch(bloque, /\bimport\b|\bexport\b|\brequire\(|process\.|Buffer|node:/);
  // se ejecuta aislado como en un nodo Code
  const f = new Function(bloque.replace(/^[^\n]*\n/, '') + '\n; return diaPlazo("2026-01-09","2026-01-15").dia;');
  assert.equal(f(), 4);
});

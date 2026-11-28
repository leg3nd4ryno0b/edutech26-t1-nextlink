import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { construirPanel, filtrarRiesgo, detalleEstudiante, borradorRecordatorio, adaptarParaUI } from './panel.mjs';

const ruta = (rel) => fileURLToPath(new URL(rel, import.meta.url));

// Los CSV del seed no tienen campos entre comillas (se verifica abajo).
function leerCsv(nombre) {
  const texto = readFileSync(ruta('../data/seed/' + nombre), 'utf8');
  assert.ok(!texto.includes('"'), nombre + ' tiene comillas: este lector no las soporta');
  const [cab, ...filas] = texto.trim().split(/\r?\n/).map((l) => l.split(','));
  return filas.map((f) => Object.fromEntries(cab.map((h, i) => [h, f[i]])));
}

const demo = JSON.parse(readFileSync(ruta('../data/seed/casos_demo.json'), 'utf8'));
const datos = {
  resumen: leerCsv('resumen.csv'),
  pendientes: leerCsv('pendientes.csv'),
  notas: leerCsv('notas_q1.csv'),
  faltas: leerCsv('faltas.csv'),
  casos: demo.casos,
};
const OPC = { docente: 'DOC-01', hoy: '2026-01-15' };
const panel = construirPanel(datos, OPC);
const ui = adaptarParaUI(panel);
const docentes = [...new Set(datos.resumen.map((r) => r.docente))].sort();

test('DOC-01: meta y kpis', () => {
  assert.deepEqual(panel.meta, { docente: 'DOC-01', materia: 'Matemática', hoy: '2026-01-15', generado_con: 'datos sintéticos' });
  assert.deepEqual(panel.kpis, {
    estudiantes: 120, promedio_general: 7.57, bajo_7: 35, con_pendientes_en_plazo: 3,
    vencen_hoy: 1, entregas_vencidas: 12, casos_listos_para_dece: 1,
  });
});

test('DOC-01: 6 grupos, el peor es 10mo EGB A y el mejor 3ro BGU A', () => {
  assert.equal(panel.grupos.length, 6);
  assert.equal(panel.grupos[0].grupo, '10mo EGB A');
  assert.equal(panel.grupos[5].grupo, '3ro BGU A');
  for (let i = 1; i < 6; i++) assert.ok(panel.grupos[i - 1].promedio <= panel.grupos[i].promedio);
  // coincide con los promedios del escenario (3 decimales en casos_demo)
  for (const g of demo.promedios_grupos_matematica_doc01) {
    const p = panel.grupos.find((x) => x.curso === g.curso);
    assert.ok(Math.abs(p.promedio - g.promedio) <= 0.005 + 1e-9, g.curso);
  }
  assert.equal(panel.grupos.reduce((s, g) => s + g.estudiantes, 0), 120);
});

test('no_entregados: en plazo son EST-092, EST-096 y EST-100; EST-100 vence hoy', () => {
  const enPlazo = panel.no_entregados.filter((t) => t.estado === 'en_plazo');
  assert.deepEqual(enPlazo.map((t) => t.est), ['EST-100', 'EST-096', 'EST-092']);
  assert.deepEqual(enPlazo.map((t) => t.vence_hoy), [true, false, false]);
  assert.deepEqual(enPlazo.map((t) => t.dias_restantes), [0, 1, 3]);
  assert.deepEqual(panel.no_entregados.slice(0, 3), enPlazo, 'las en plazo van primero');
});

test('el plazo recalculado coincide con pendientes.csv en todos los docentes', () => {
  let total = 0;
  for (const docente of docentes) {
    const p = construirPanel(datos, { docente, hoy: '2026-01-15' });
    for (const t of p.no_entregados) {
      const fila = datos.pendientes.find((x) => x.tarea_id === t.tarea_id);
      assert.equal(t.dia_plazo, Number(fila.dia_plazo), t.tarea_id);
      assert.equal(t.estado, fila.estado, t.tarea_id);
      total++;
    }
  }
  assert.equal(total, datos.pendientes.length);
});

test('flujo: 5 columnas, EST-093 en Padre, DECE vacia y sin recordatorio para EST-093', () => {
  assert.deepEqual(panel.flujo.map((c) => c.nombre), ['Docente', 'Mentoría', 'Coordinación académica', 'Padre', 'DECE']);
  assert.deepEqual(panel.flujo.map((c) => c.nivel), [0, 1, 2, 3, 4]);
  assert.deepEqual(panel.flujo[3].casos.map((c) => c.est), ['EST-093']);
  assert.equal(panel.flujo[4].casos.length, 0);
  assert.match(panel.flujo[3].casos[0].siguiente_paso, /requiere la decisión del docente/);
  assert.equal(borradorRecordatorio(panel, 'EST-093'), null);
  for (const c of panel.flujo.flatMap((x) => x.casos)) assert.ok(['abierto', 'vencido'].includes(c.estado));
  const abiertos = datos.resumen.filter((r) => r.docente === 'DOC-01' && ['abierto', 'vencido'].includes(r.estado));
  assert.equal(panel.flujo.reduce((s, c) => s + c.casos.length, 0), abiertos.length);
});

test('en_riesgo: reglas, orden y sin puntajes', () => {
  const orden = { alta: 0, media: 1, baja: 2 };
  for (let i = 1; i < panel.en_riesgo.length; i++) {
    const a = panel.en_riesgo[i - 1], b = panel.en_riesgo[i];
    assert.ok(orden[a.prioridad] < orden[b.prioridad] || (a.prioridad === b.prioridad && a.promedio <= b.promedio));
  }
  // Las reglas se vuelven a evaluar aqui de forma independiente.
  for (const d of Object.values(panel.estudiantes)) {
    const bajo = d.promedio < 7;
    const enPlazo = d.tareas_pendientes.some((t) => t.estado === 'en_plazo');
    const baja = d.tendencia === 'baja';
    const alta = (bajo && (enPlazo || baja)) || d.tareas_pendientes.some((t) => t.vence_hoy) ||
      (!!d.caso && d.caso.nivel >= 3 && d.caso.estado === 'vencido');
    const esperada = alta ? 'alta' : (bajo || enPlazo ? 'media' : (baja || d.notas.p3 < 7 ? 'baja' : null));
    const fila = panel.en_riesgo.find((r) => r.est === d.est);
    assert.equal(fila ? fila.prioridad : null, esperada, d.est);
    if (fila) {
      assert.ok(fila.razones_prioridad.length >= 1);
      assert.ok(fila.motivos.length >= 1);
      assert.ok(!fila.explicacion.includes('\n'));
      assert.doesNotMatch(fila.explicacion, /\d\.\d/, 'decimales con coma');
      assert.ok(!Object.keys(fila).some((k) => /puntaje|score|probabilidad/i.test(k)));
    }
  }
});

test('lo_que_ve_la_ia tiene exactamente las llaves de la lista blanca', () => {
  for (const d of Object.values(panel.estudiantes)) {
    assert.deepEqual(Object.keys(d.lo_que_ve_la_ia).sort(), ['dia_plazo', 'est', 'materia', 'motivo', 'notas', 'pendientes']);
  }
});

test('pendientes salen de pendientes.csv y no de resumen.pendientes', () => {
  const alterado = { ...datos, resumen: datos.resumen.map((r) => ({ ...r, pendientes: '99' })) };
  assert.deepEqual(construirPanel(alterado, OPC), panel);
});

test('filtro por docente: no se filtran estudiantes ni materias de otros docentes', () => {
  for (const docente of docentes) {
    const p = construirPanel(datos, { docente, hoy: '2026-01-15' });
    const filas = datos.resumen.filter((r) => r.docente === docente);
    const suyos = new Set(filas.map((r) => r.est));
    const materias = new Set(filas.map((r) => r.materia));
    assert.equal(p.kpis.estudiantes, suyos.size, docente);
    const vistos = [...Object.keys(p.estudiantes), ...p.en_riesgo.map((r) => r.est), ...p.no_entregados.map((t) => t.est),
      ...p.flujo.flatMap((c) => c.casos.map((x) => x.est))];
    assert.ok(vistos.every((e) => suyos.has(e)), docente);
    assert.ok(Object.values(p.estudiantes).every((d) => materias.has(d.materia)), docente);
    const tareasSuyas = new Set(datos.pendientes.filter((x) => x.docente === docente).map((x) => x.tarea_id));
    assert.ok(p.no_entregados.every((t) => tareasSuyas.has(t.tarea_id)), docente);
    for (const d of Object.values(p.estudiantes)) {
      const faltas = datos.faltas.filter((f) => f.docente === docente && f.est === d.est).map((f) => f.fecha).sort();
      assert.deepEqual(d.faltas, faltas);
    }
  }
});

test('filtro por docente: filas de otro docente con el mismo estudiante no se mezclan', () => {
  const intruso = {
    ...datos,
    pendientes: [...datos.pendientes, { docente: 'DOC-99', est: 'EST-100', materia: 'Matemática', tarea_id: 'T-INTRUSA', fecha_limite: '2026-01-14' }],
    faltas: [...datos.faltas, { docente: 'DOC-99', est: 'EST-100', materia: 'Matemática', fecha: '2026-01-14' }],
    casos: [...datos.casos, { docente: 'DOC-99', caso_id: 'C-X', est: 'EST-100', materia: 'Matemática', motivo: 'nota_baja', nivel: 4, estado: 'abierto' }],
  };
  assert.deepEqual(construirPanel(intruso, OPC), panel);
});

test('acepta numeros como texto o como numero', () => {
  const comoNumero = {
    ...datos,
    resumen: datos.resumen.map((r) => ({ ...r, p1: +r.p1, p2: +r.p2, p3: +r.p3, promedio: +r.promedio, nivel: +r.nivel, dia_plazo: +r.dia_plazo })),
    notas: datos.notas.map((n) => ({ ...n, nota: +n.nota, parcial: +n.parcial })),
    casos: datos.casos.map((c) => ({ ...c, nivel: String(c.nivel), dia_plazo: String(c.dia_plazo) })),
  };
  assert.deepEqual(construirPanel(comoNumero, OPC), panel);
  const roto = { ...datos, resumen: datos.resumen.map((r) => ({ ...r, p1: '' })) };
  assert.throws(() => construirPanel(roto, OPC), /no numérico/);
});

test('no copia campos privados que vengan en las entradas', () => {
  const secreto = { nombre_ficticio: 'ZZSECRETO', necesidad_educativa: 'ZZSECRETO', representante_codigo: 'ZZSECRETO', pension: 'ZZSECRETO' };
  const sucio = Object.fromEntries(Object.entries(datos).map(([k, v]) => [k, v.map((f) => ({ ...f, ...secreto }))]));
  const p = construirPanel(sucio, OPC);
  const todo = JSON.stringify([p, adaptarParaUI(p)]);
  assert.ok(!todo.includes('ZZSECRETO'));
  assert.doesNotMatch(todo, /nombre_ficticio|necesidad_educativa|representante|pension|beca|borrador_texto|payload_ia/);
});

test('casos: la tabla manda sobre resumen y DECE nunca se asigna solo', () => {
  const cambiar = (cambios) => construirPanel({
    ...datos, casos: datos.casos.map((c) => (c.est === 'EST-100' ? { ...c, ...cambios } : c)),
  }, OPC);

  const cerrado = cambiar({ estado: 'cerrado' });
  assert.equal(cerrado.estudiantes['EST-100'].caso, null);
  assert.ok(!cerrado.flujo.some((c) => c.casos.some((x) => x.est === 'EST-100')));

  for (const nivel of [0, 1, 2]) {
    const p = cambiar({ nivel, estado: 'vencido', dia_plazo: 7, propuesta: 'escalar' });
    assert.ok(p.flujo[nivel].casos.some((x) => x.est === 'EST-100'));
    assert.match(p.estudiantes['EST-100'].siguiente_paso, /el docente aprueba/);
    assert.notEqual(borradorRecordatorio(p, 'EST-100'), null);
  }

  const dece = cambiar({ nivel: 4, estado: 'abierto' });
  assert.ok(dece.flujo[4].casos.some((x) => x.est === 'EST-100'));
  // EST-100 tiene una entrega en plazo, pero en nivel DECE no se redacta nada.
  assert.equal(borradorRecordatorio(dece, 'EST-100'), null);
  const uiDece = adaptarParaUI(dece);
  assert.ok(!uiDece.drafts.some((d) => d.code === 'EST-100'));
  assert.equal(uiDece.students.find((s) => s.code === 'EST-100').aiView, null);

  const padreVencido = cambiar({ nivel: 3, estado: 'vencido', dia_plazo: 6, propuesta: 'dece' });
  assert.ok(padreVencido.flujo[3].casos.some((x) => x.est === 'EST-100'));
  assert.equal(padreVencido.flujo[4].casos.length, 0);
  assert.equal(padreVencido.kpis.casos_listos_para_dece, 2);
  assert.ok(!adaptarParaUI(padreVencido).drafts.some((d) => d.code === 'EST-100'));
});

test('caso en nivel Padre todavia abierto: borrador a la familia, sin DECE', () => {
  const p = construirPanel({
    ...datos, casos: datos.casos.map((c) => (c.est === 'EST-093' ? { ...c, estado: 'abierto', dia_plazo: 3, propuesta: 'ninguna' } : c)),
  }, OPC);
  const familia = adaptarParaUI(p).drafts.filter((d) => d.recipient.startsWith('Familia'));
  assert.deepEqual(familia.map((d) => [d.id, d.code]), [['D-EST-093-familia', 'EST-093']]);
  assert.doesNotMatch(familia[0].text, /DECE/);
});

test('borradorRecordatorio: respetuoso, solo codigo EST y exige confirmacion', () => {
  const b = borradorRecordatorio(panel, 'EST-100');
  assert.equal(b.requiere_confirmacion, true);
  assert.equal(b.para, 'estudiante');
  assert.match(b.texto, /EST-100/);
  assert.match(b.texto, /hasta hoy, jueves 15 de enero/);
  assert.match(borradorRecordatorio(panel, 'EST-096').texto, /hasta el viernes 16 de enero/);
  for (const est of Object.keys(panel.estudiantes)) {
    const x = borradorRecordatorio(panel, est);
    if (!x) continue;
    assert.deepEqual(x.texto.match(/EST-\d+/g), [est]);
    assert.doesNotMatch(x.texto, /DECE|riesgo|bajo rendimiento|incumpl|irrespons|promedio|reprob/i);
  }
  const varias = borradorRecordatorio(panel, 'EST-046'); // dos entregas vencidas
  assert.equal(varias.tarea_ids.length, 2);
  assert.doesNotMatch(varias.texto, /puedes entregarla hasta/);
  const sinTareas = Object.values(panel.estudiantes).find((d) => !d.tareas_pendientes.length).est;
  assert.equal(borradorRecordatorio(panel, sinTareas), null);
  assert.equal(borradorRecordatorio(panel, 'EST-999'), null);
});

test('selectores: filtrarRiesgo y detalleEstudiante', () => {
  assert.deepEqual(filtrarRiesgo(panel, {}), panel.en_riesgo);
  const g = filtrarRiesgo(panel, { grupo: '10mo EGB A', prioridad: 'alta' });
  assert.ok(g.length > 0 && g.every((r) => r.grupo === '10mo EGB A' && r.prioridad === 'alta'));
  assert.deepEqual(filtrarRiesgo(panel, { texto: 'est-093' }).map((r) => r.est), ['EST-093']);
  assert.ok(filtrarRiesgo(panel, { texto: 'ULTIMO parcial' }).length > 0, 'ignora tildes y mayusculas');
  assert.equal(detalleEstudiante(panel, 'EST-093').caso.nivel_nombre, 'Padre');
  assert.equal(detalleEstudiante(panel, 'EST-999'), null);
  assert.equal(detalleEstudiante(panel, 'toString'), null);
});

test('UI: students.json con llaves exactas, formatos y orden', () => {
  const llaves = ['code', 'group', 'subject', 'grade', 'absences', 'trend', 'status', 'reason', 'day', 'grades',
    'priority', 'reasons', 'explanation', 'level', 'levelName', 'nextStep', 'pending', 'absenceDates', 'aiView'];
  assert.equal(ui.students.length, 120);
  assert.equal(new Set(ui.students.map((s) => s.code)).size, 120);
  const rango = { attention: 0, following: 1, recovered: 2, ok: 3 };
  const prio = { alta: 0, media: 1, baja: 2, null: 3 };
  ui.students.forEach((s, i) => {
    assert.deepEqual(Object.keys(s), llaves);
    assert.match(s.group, /^(8|9|10)\.º A$|^[123]\.º BGU A$/);
    assert.ok(['bajando', 'estable', 'mejorando'].includes(s.trend));
    assert.ok(s.status in rango);
    assert.equal(typeof s.grade, 'number');
    assert.equal(s.grades.length, 3);
    assert.ok(Number.isInteger(s.day) && s.day >= 0 && s.day <= 5);
    assert.ok(Number.isInteger(s.level) && s.level >= 0 && s.level <= 4);
    assert.equal(s.absences, s.absenceDates.length);
    assert.ok(s.reason.length > 0);
    for (const p of s.pending) assert.deepEqual(Object.keys(p), ['id', 'dueDate', 'day', 'daysLeft', 'state', 'dueToday']);
    if (s.aiView) assert.deepEqual(Object.keys(s.aiView).sort(), ['dia_plazo', 'est', 'materia', 'motivo', 'notas', 'pendientes']);
    if (i) {
      const a = ui.students[i - 1];
      const clave = (x) => [rango[x.status], prio[x.priority], x.grade];
      const [x, y] = [clave(a), clave(s)];
      const j = x.findIndex((v, n) => v !== y[n]);
      assert.ok(j < 0 || x[j] < y[j], a.code + ' antes de ' + s.code);
    }
  });
  const de = (code) => ui.students.find((s) => s.code === code);
  assert.deepEqual([de('EST-100').reason, de('EST-100').day, de('EST-100').status], ['Entrega vence hoy', 5, 'attention']);
  assert.deepEqual([de('EST-096').day, de('EST-092').day, de('EST-093').day], [4, 2, 0]);
  assert.deepEqual([de('EST-093').level, de('EST-093').levelName, de('EST-093').aiView], [3, 'Padre', null]);
});

test('UI: estados segun la regla declarada', () => {
  const conteo = {};
  for (const s of ui.students) {
    conteo[s.status] = (conteo[s.status] || 0) + 1;
    const [p1, p2, p3] = s.grades;
    const recuperado = !s.priority && (p1 < 7 || p2 < 7) && p3 >= 7 && s.grade >= 7 && s.pending.length === 0;
    const esperado = s.priority === 'alta' ? 'attention' : s.priority ? 'following' : recuperado ? 'recovered' : 'ok';
    assert.equal(s.status, esperado, s.code);
  }
  assert.deepEqual(conteo, { attention: 15, following: 43, recovered: 11, ok: 51 });
});

test('UI: 3 recordatorios y ningun borrador DECE para EST-093', () => {
  assert.equal(ui.drafts.length, 3);
  assert.deepEqual(ui.drafts.map((d) => d.code), ['EST-100', 'EST-096', 'EST-092']);
  assert.equal(new Set(ui.drafts.map((d) => d.id)).size, 3);
  for (const d of ui.drafts) {
    assert.deepEqual(Object.keys(d), ['id', 'code', 'recipient', 'reason', 'text']);
    assert.equal(d.recipient, 'Estudiante ' + d.code);
    assert.equal(d.text, borradorRecordatorio(panel, d.code).texto);
  }
  assert.ok(!ui.drafts.some((d) => d.code === 'EST-093'));
  assert.doesNotMatch(JSON.stringify(ui.drafts), /DECE/i);
});

test('bloques pegables: reglas + panel corren juntos sin modulos (n8n Code node)', () => {
  const bloque = (archivo, inicio, fin) => {
    const t = readFileSync(ruta(archivo), 'utf8');
    return t.slice(t.indexOf(inicio), t.indexOf(fin));
  };
  const codigo = bloque('./reglas.mjs', '// ===================== INICIO', '// ===================== FIN') +
    bloque('./panel.mjs', '// ===================== INICIO', '// ===================== FIN');
  assert.doesNotMatch(codigo, /\bimport\b|\bexport\b|\brequire\s*\(|\bprocess\.|\bBuffer\b/);
  const f = new Function('datos', 'opc', codigo + '\nvar p = construirPanel(datos, opc); return [p, adaptarParaUI(p)];');
  assert.deepEqual(f(datos, OPC), [panel, ui]);
});

test('build-panel: determinista y el JSON versionado esta al dia', () => {
  const archivos = ['panel-DOC-01.json', 'lovable/students.json', 'lovable/drafts.json'];
  const dirs = [0, 1].map(() => mkdtempSync(join(tmpdir(), 'panel-')));
  try {
    for (const dir of dirs) execFileSync(process.execPath, [ruta('./build-panel.mjs'), '--out', dir], { stdio: 'pipe' });
    const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
    for (const a of archivos) {
      assert.equal(sha(join(dirs[0], a)), sha(join(dirs[1], a)), a);
      assert.equal(sha(join(dirs[0], a)), sha(ruta('../data/panel/' + a)), a + ': ejecutar npm run build:panel');
    }
  } finally {
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  }
});

const dirDataset = process.env.DATASET_DIR || ruta('../../dataset/x/dataset-ficticio-colegio');
const csvNombres = join(dirDataset, 'estudiantes.csv');

test('ningun nombre del dataset original aparece en los JSON', { skip: !existsSync(csvNombres) && 'dataset no disponible' }, () => {
  const [cab, ...filas] = readFileSync(csvNombres, 'utf8').trim().split(/\r?\n/).map((l) => l.split(','));
  const col = cab.indexOf('nombre_ficticio');
  assert.ok(col >= 0);
  const nombres = filas.map((f) => f[col].replace(/"/g, '').trim()).filter(Boolean);
  assert.ok(nombres.length >= 200);
  // Nombre completo y cada palabra del nombre, como palabra entera y sin distinguir tildes.
  const norma = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const prohibidas = new Set(nombres.flatMap((n) => norma(n).split(/\s+/)).filter((p) => p.length >= 3));
  const textos = ['panel-DOC-01.json', 'lovable/students.json', 'lovable/drafts.json']
    .map((a) => readFileSync(ruta('../data/panel/' + a), 'utf8'));
  for (const docente of docentes) {
    const p = construirPanel(datos, { docente, hoy: '2026-01-15' });
    textos.push(JSON.stringify([p, adaptarParaUI(p)]));
  }
  let completos = 0;
  const sueltas = new Set();
  for (const t of textos) {
    const plano = norma(t);
    completos += nombres.filter((n) => plano.includes(norma(n))).length;
    for (const palabra of plano.split(/[^a-z]+/)) if (prohibidas.has(palabra)) sueltas.add(palabra);
  }
  assert.equal(completos, 0, 'hay nombres completos en la salida');
  assert.equal(sueltas.size, 0, 'hay partes de nombres en la salida');
});

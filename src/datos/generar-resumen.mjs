// Genera resumen.csv y pendientes.csv desde el dataset ficticio (solo datos sintéticos).
// Uso: node generar-resumen.mjs <carpeta_dataset> <carpeta_salida>
import fs from 'node:fs'; import path from 'node:path';
const [,, DIN, DOUT] = process.argv;
const HOY = '2026-01-15';
const UMBRAL = 7, FALTAS_REITERADAS = 6, PLAZO = 5;
const csv = f => { const [h, ...rs] = fs.readFileSync(path.join(DIN, f), 'utf8').trim().split(/\r?\n/); const H = h.split(','); return rs.map(r => { const v = r.split(','); return Object.fromEntries(H.map((k, i) => [k, v[i]])); }); };
const est = csv('estudiantes.csv'), notas = csv('notas.csv'), asis = csv('asistencia.csv'), hor = csv('horarios.csv');
// días hábiles
const d2s = d => d.toISOString().slice(0, 10);
const addBD = (s, n) => { const d = new Date(s + 'T12:00:00Z'); let k = 0; const st = n >= 0 ? 1 : -1; while (k < Math.abs(n)) { d.setUTCDate(d.getUTCDate() + st); const w = d.getUTCDay(); if (w && w < 6) k++; } return d2s(d); };
const fnv = s => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } return h; };
const docenteDe = {}; for (const h of hor) docenteDe[`${h.curso}|${h.paralelo}|${h.materia}`] = h.docente_codigo;
const faltas = {}; for (const a of asis) if (a.estado === 'falta_injustificada') faltas[a.codigo_estudiante] = (faltas[a.codigo_estudiante] || 0) + 1;
const nq1 = {}; for (const n of notas) if (n.quimestre === '1') (nq1[`${n.codigo_estudiante}|${n.materia}`] ??= {})[n.parcial] = +n.nota;
const materias = [...new Set(notas.map(n => n.materia))];
// pendientes forzados para la demo (DOC-01, Matemática, 10mo EGB A)
const FORZADOS = { 'EST-092|Matemática': { dia: 2 }, 'EST-096|Matemática': { dia: 4 }, 'EST-100|Matemática': { dia: 5 }, 'EST-093|Matemática': { dia: 9, nivel: 3, propuesta: 'derivar_dece' } };
const pend = []; const resumen = [];
let t = 0;
for (const e of est) for (const m of materias) {
  const doc = docenteDe[`${e.curso}|${e.paralelo}|${m}`]; const q = nq1[`${e.codigo}|${m}`]; if (!doc || !q) continue;
  const p1 = q[1], p2 = q[2], p3 = q[3]; const prom = Math.round((p1 + p2 + p3) / 3 * 100) / 100;
  const dif = p3 - p1; const tend = dif > 0.3 ? 'sube' : dif < -0.3 ? 'baja' : 'estable';
  const key = `${e.codigo}|${m}`; const mis = [];
  if (FORZADOS[key]) mis.push(FORZADOS[key]);
  else { const h = fnv(key) % 100; if (prom < UMBRAL && h < 30) mis.push({ dia: doc === 'DOC-01' ? 6 + (h % 4) : 1 + (h % 9) }); }
  for (const x of mis) {
    const enPlazo = x.dia <= PLAZO; const ini = addBD(HOY, -x.dia); const lim = addBD(ini, PLAZO);
    pend.push({ tarea_id: `T-${String(++t).padStart(4, '0')}`, docente: doc, est: e.codigo, curso: e.curso, paralelo: e.paralelo, materia: m,
      motivo: fnv(key + 'm') % 4 === 0 ? 'falta_injustificada' : 'tarea_no_entregada', fecha_inicio: ini, fecha_limite: lim,
      dia_plazo: x.dia, nivel: x.nivel ?? (enPlazo ? 0 : 1), estado: enPlazo ? 'en_plazo' : 'vencido',
      propuesta: x.propuesta ?? (enPlazo ? 'recordatorio' : 'escalar_coordinacion') });
  }
  const mine = pend.filter(p => p.est === e.codigo && p.materia === m);
  const motivos = []; if (prom < UMBRAL) motivos.push('nota_baja'); if (tend === 'baja') motivos.push('tendencia_baja');
  if (mine.length) motivos.push('tarea_no_entregada'); if ((faltas[e.codigo] || 0) >= FALTAS_REITERADAS) motivos.push('faltas_reiteradas');
  const top = mine.sort((a, b) => b.nivel - a.nivel)[0];
  const enp = mine.filter(p => p.estado === 'en_plazo');
  resumen.push({ docente: doc, est: e.codigo, curso: e.curso, paralelo: e.paralelo, materia: m, p1, p2, p3, promedio: prom, tendencia: tend,
    pendientes: mine.length, faltas: faltas[e.codigo] || 0, motivos: motivos.join(';'),
    dia_plazo: enp.length ? Math.max(...enp.map(p => p.dia_plazo)) : '', nivel: top ? top.nivel : 0,
    estado: top ? top.estado : (prom < UMBRAL ? 'abierto' : 'ok'), propuesta: top ? top.propuesta : (prom < UMBRAL ? 'refuerzo' : 'ninguna') });
}
const out = (f, rows) => { const H = Object.keys(rows[0]); fs.writeFileSync(path.join(DOUT, f), [H.join(','), ...rows.map(r => H.map(k => r[k]).join(','))].join('\n') + '\n'); };
out('resumen.csv', resumen); out('pendientes.csv', pend);
console.log('resumen', resumen.length, 'pendientes', pend.length);
// verificación demo
const g = {}; for (const r of resumen.filter(r => r.docente === 'DOC-01')) { const k = `${r.curso} ${r.paralelo}`; (g[k] ??= []).push(r.promedio); }
for (const [k, v] of Object.entries(g).sort((a, b) => a[1].reduce((x, y) => x + y) / a[1].length - b[1].reduce((x, y) => x + y) / b[1].length)) console.log(k, (v.reduce((x, y) => x + y) / v.length).toFixed(2), 'bajo7:', v.filter(x => x < 7).length, '/', v.length);
console.log('DOC-01 en_plazo:', pend.filter(p => p.docente === 'DOC-01' && p.estado === 'en_plazo').map(p => `${p.est} día ${p.dia_plazo} (límite ${p.fecha_limite})`));
console.log('DOC-01 vencidos:', pend.filter(p => p.docente === 'DOC-01' && p.estado === 'vencido').map(p => `${p.est} n${p.nivel}`).join(' '));
console.log('top10 DOC-01:', resumen.filter(r => r.docente === 'DOC-01').sort((a, b) => a.promedio - b.promedio).slice(0, 10).map(r => `${r.est} ${r.promedio}`).join(' | '));

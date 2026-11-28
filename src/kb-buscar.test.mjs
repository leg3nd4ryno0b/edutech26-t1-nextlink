import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { buscarKB } from './kb-buscar.mjs';
import { construir } from './build-kb.mjs';

const dirKb = new URL('../data/kb/', import.meta.url);
const texto = readdirSync(dirKb).filter((f) => f.endsWith('.md')).sort()
  .map((f) => readFileSync(new URL(f, dirKb), 'utf8')).join('\n\n');
const ids = (r) => [...r.matchAll(/^id:\s*(KB-\S+)/gm)].map((m) => m[1]);

test('fichas: 10 a 12, cada una con cabecera y hasta 150 palabras', () => {
  const archivos = readdirSync(dirKb).filter((f) => f.endsWith('.md'));
  assert.ok(archivos.length >= 10 && archivos.length <= 12);
  for (const f of archivos) {
    const t = readFileSync(new URL(f, dirKb), 'utf8');
    for (const h of ['id:', 'titulo:', 'cuando_usar:', 'fuente:']) assert.ok(t.includes(h), `${f} sin ${h}`);
    assert.ok(t.split(/\s+/).filter(Boolean).length <= 150, `${f} pasa de 150 palabras`);
  }
});

test('"plan para nivelar a los que van mal" devuelve KB-01 o KB-03', () => {
  const r = ids(buscarKB(texto, 'plan para nivelar a los que van mal'));
  assert.ok(r.includes('KB-01') || r.includes('KB-03'), r.join());
});

test('"entregó tarde porque se olvidó" devuelve KB-R2', () => {
  const r = ids(buscarKB(texto, 'entregó tarde porque se olvidó'));
  assert.ok(r.includes('KB-R2'), r.join());
  assert.equal(r[0], 'KB-R2');
});

test('"derivar al DECE" devuelve KB-R4', () => {
  const r = ids(buscarKB(texto, 'derivar al DECE'));
  assert.ok(r.includes('KB-R4'), r.join());
});

test('"piscina" devuelve sin_coincidencias', () => {
  assert.equal(buscarKB(texto, 'piscina'), 'sin_coincidencias');
  assert.equal(buscarKB(texto, 'el de la'), 'sin_coincidencias');
});

test('respeta k y el texto completo de la ficha', () => {
  const r = buscarKB(texto, 'refuerzo', 2);
  assert.ok(ids(r).length <= 2);
  assert.ok(r.includes('pasos:'));
});

test('dist/kb-tool.js corre con new Function("query", code) y devuelve string', () => {
  construir();
  const code = readFileSync(new URL('../dist/kb-tool.js', import.meta.url), 'utf8');
  assert.ok(!/^\s*import\b/m.test(code));
  const f = new Function('query', code);
  const a = f('derivar al DECE');
  assert.equal(typeof a, 'string');
  assert.ok(a.includes('KB-R4'));
  assert.equal(typeof f({ input: 'plan de recuperación' }), 'string');
  assert.ok(f({ query: 'padres y familia' }).includes('KB-06'));
  assert.equal(f('piscina'), 'sin_coincidencias');
  assert.equal(f(undefined), 'sin_coincidencias');
});

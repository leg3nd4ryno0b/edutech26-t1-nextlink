// Genera dist/kb-tool.js: jsCode completo del Code Tool de n8n (buscar_kb)
// con la KB incrustada como string JSON (no template literal).
// Uso: node src/build-kb.mjs
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');

export function construir() {
  const dirKb = join(raiz, 'data', 'kb');
  const kb = readdirSync(dirKb)
    .filter((f) => f.endsWith('.md'))
    .sort()
    .map((f) => readFileSync(join(dirKb, f), 'utf8').replace(/^﻿/, '').replace(/\r\n/g, '\n').trim())
    .join('\n\n');

  const fuente = readFileSync(join(raiz, 'src', 'kb-buscar.mjs'), 'utf8').replace(/\r\n/g, '\n');
  const ini = fuente.indexOf('// INICIO BLOQUE n8n');
  const fin = fuente.indexOf('// FIN BLOQUE n8n');
  if (ini < 0 || fin < ini) throw new Error('No se encontraron los marcadores del bloque n8n');
  const bloque = fuente
    .slice(fuente.indexOf('\n', ini) + 1, fin)
    .split('\n').map((l) => l.replace(/^ {2}/, '')).join('\n').trim();
  if (/^\s*(import|export)\b/m.test(bloque)) throw new Error('El bloque n8n no puede tener import/export');

  const codigo = `// Generado por src/build-kb.mjs. No editar a mano.\nconst KB = ${JSON.stringify(kb)};\n${bloque}\n`;
  const salida = join(raiz, 'dist', 'kb-tool.js');
  mkdirSync(dirname(salida), { recursive: true });
  writeFileSync(salida, codigo, 'utf8');
  return { salida, fichas: (kb.match(/^id:/gm) || []).length, bytes: Buffer.byteLength(codigo) };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const r = construir();
  console.log(`OK ${r.salida}: ${r.fichas} fichas, ${r.bytes} bytes`);
}

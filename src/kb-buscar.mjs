// Búsqueda por palabras clave sobre las fichas de la KB (data/kb/*.md concatenadas).
//
// Fuente única: el código entre INICIO BLOQUE n8n y FIN BLOQUE n8n es el cuerpo
// del Code Tool de n8n. Aquí se ejecuta dentro de bloqueN8n(query, KB, k) y
// build-kb.mjs lo extrae tal cual a dist/kb-tool.js, anteponiendo `const KB = "...";`.
// Reglas del bloque: sin imports, lee `query` (string, query.input o query.query),
// devuelve un string.

function bloqueN8n(query, KB, k) {
  // INICIO BLOQUE n8n
  const TOP = typeof k === 'number' && k > 0 ? k : 3;
  const consultaCruda = typeof query === 'string'
    ? query
    : (query && (query.input ?? query.query)) ?? '';

  const norm = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const STOP = new Set(('a al algo ante aqui as asi aun bien cada como con cual cuales cuando de del desde donde '
    + 'e el ella ellas ellos en entre era eran es esa esas ese eso esos esta estan estas este esto estos fue '
    + 'ha han hay la las le les lo los me mi mis mucho muy ni no nos nosotros o os otra otro para pero poco por '
    + 'porque que quien se ser si sin sobre son su sus tambien te tengo tiene tienen todo tu tus un una uno unos '
    + 'unas y ya yo hacer puedo puede quiero necesito dame dime tema favor').split(/\s+/));
  const stem = (w) => (w.length > 6 ? w.slice(0, 6) : w);
  const tokens = (s) => norm(s).split(/[^a-z0-9]+/)
    .filter((w) => (w.length >= 3 || /^\d+$/.test(w)) && !STOP.has(w))
    .map(stem);

  const GRUPOS = [
    ['refuerzo', 'nivelar', 'nivelacion', 'recuperar', 'recuperacion', 'apoyo', 'reforzar'],
    ['padres', 'padre', 'familia', 'representante', 'apoderado'],
    ['atrasado', 'atraso', 'tarde', 'tardia', 'olvido', 'olvidar'],
    ['plazo', 'dias', 'habiles']
  ].map((g) => g.map((w) => stem(norm(w))));
  const grupoDe = new Map();
  GRUPOS.forEach((g, i) => g.forEach((s) => grupoDe.set(s, i)));

  // Términos de la consulta: directos pesan 1, sinónimos 0.5
  const terminos = new Map();
  for (const t of tokens(consultaCruda)) terminos.set(t, 1);
  for (const t of [...terminos.keys()]) {
    if (grupoDe.has(t)) {
      for (const s of GRUPOS[grupoDe.get(t)]) if (!terminos.has(s)) terminos.set(s, 0.5);
    }
  }
  if (terminos.size === 0) return 'sin_coincidencias';

  const fichas = String(KB).split(/\n(?=id:\s*KB-)/).map((f) => f.trim()).filter(Boolean);
  const puntuadas = fichas.map((texto, orden) => {
    const lineas = texto.split('\n');
    const cab = new Set(tokens(lineas.filter((l) => /^(id|titulo|cuando_usar):/.test(l)).join(' ')));
    const cuerpo = new Set(tokens(texto));
    let score = 0;
    for (const [t, peso] of terminos) {
      if (cab.has(t)) score += 3 * peso;
      else if (cuerpo.has(t)) score += peso;
    }
    return { texto, orden, score };
  }).filter((f) => f.score > 0);

  if (puntuadas.length === 0) return 'sin_coincidencias';
  puntuadas.sort((a, b) => b.score - a.score || a.orden - b.orden);
  return puntuadas.slice(0, TOP).map((f) => f.texto).join('\n\n---\n\n');
  // FIN BLOQUE n8n
}

export function buscarKB(texto, consulta, k = 3) {
  return bloqueN8n(consulta, texto, k);
}

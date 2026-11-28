// Pruebas de n8n/W-aprobar.json: estructura del workflow y logica del nodo "Validar".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const crudo = readFileSync(new URL('../n8n/W-aprobar.json', import.meta.url), 'utf8');
const wf = JSON.parse(crudo);

const RESPOND = 'n8n-nodes-base.respondToWebhook';
const STICKY = 'n8n-nodes-base.stickyNote';
const nodo = (nombre) => {
  const n = wf.nodes.find((x) => x.name === nombre);
  assert.ok(n, `falta el nodo ${nombre}`);
  return n;
};
const salidas = (nombre) => (wf.connections[nombre]?.main ?? []).map((s) => (s ?? []).map((c) => c.node));

const validar = (body) => {
  const $input = { all: () => [{ json: { headers: {}, query: {}, body } }] };
  const resultado = new Function('$input', nodo('Validar').parameters.jsCode)($input);
  assert.equal(resultado.length, 1);
  return resultado[0].json;
};

const pedido = (cambios = {}) => ({
  id: 'borrador-1',
  code: 'EST-096',
  recipient: 'Estudiante EST-096',
  reason: 'Entrega en plazo (día 4 de 5)',
  text: 'Hola, EST-096. La tarea aún no aparece como entregada. Todavía estás a tiempo.',
  approved: true,
  approvedAt: '2027-01-15T10:30:00.000Z',
  ...cambios,
});

const rechazado = (cambios) => {
  const r = validar(pedido(cambios));
  assert.equal(r.ok, false, `debió rechazarse: ${JSON.stringify(cambios)}`);
  assert.ok(r.error.length > 0);
  assert.equal(r.mensaje, '');
};

test('el workflow es importable: nodos con nombre único y webhook en sd/aprobar', () => {
  assert.equal(new Set(wf.nodes.map((n) => n.name)).size, wf.nodes.length);
  assert.ok(wf.settings);
  const hook = nodo('Webhook');
  assert.equal(hook.typeVersion, 2);
  assert.equal(hook.parameters.httpMethod, 'POST');
  assert.equal(hook.parameters.path, 'sd/aprobar');
  assert.equal(hook.parameters.responseMode, 'responseNode');
  assert.equal(hook.parameters.options.allowedOrigins, '*');
  // Sin webhookId la URL de produccion no seria /webhook/sd/aprobar.
  assert.ok(hook.webhookId);
});

test('todas las conexiones apuntan a nodos existentes', () => {
  const nombres = new Set(wf.nodes.map((n) => n.name));
  for (const [origen, tipos] of Object.entries(wf.connections)) {
    assert.ok(nombres.has(origen), `origen inexistente: ${origen}`);
    for (const destino of Object.values(tipos).flat(2)) {
      assert.ok(nombres.has(destino.node), `destino inexistente: ${destino.node}`);
    }
  }
});

test('cada rama termina en Respond to Webhook', () => {
  for (const n of ['¿Pedido válido?', 'Enviar por Telegram', '¿Telegram confirmó?']) {
    assert.equal(salidas(n).length, 2, `${n} debe tener 2 salidas`);
    assert.ok(salidas(n).every((s) => s.length > 0), `${n} tiene una salida sin conectar`);
  }
  const visitados = new Set();
  const recorrer = (nombre, camino) => {
    assert.ok(!camino.includes(nombre), `ciclo en ${nombre}`);
    visitados.add(nombre);
    const siguientes = salidas(nombre).flat();
    if (siguientes.length === 0) assert.equal(nodo(nombre).type, RESPOND, `${nombre} termina sin responder`);
    for (const s of siguientes) recorrer(s, [...camino, nombre]);
  };
  recorrer('Webhook', []);
  for (const n of wf.nodes.filter((x) => x.type !== STICKY)) assert.ok(visitados.has(n.name), `nodo suelto: ${n.name}`);
});

test('solo responde 200 si Telegram devuelve message_id', () => {
  const codigo = (nombre) => nodo(nombre).parameters.options.responseCode;
  const [valido, invalido] = salidas('¿Pedido válido?');
  assert.deepEqual(valido, ['Enviar por Telegram']);
  assert.deepEqual(invalido.map(codigo), [400]);

  assert.equal(nodo('Enviar por Telegram').onError, 'continueErrorOutput');
  const [exito, error] = salidas('Enviar por Telegram');
  assert.deepEqual(exito, ['¿Telegram confirmó?']);
  assert.deepEqual(error.map(codigo), [502]);

  assert.match(nodo('¿Telegram confirmó?').parameters.conditions.conditions[0].leftValue, /message_id/);
  const [confirmado, sinConfirmar] = salidas('¿Telegram confirmó?');
  assert.deepEqual(confirmado.map(codigo), [200]);
  assert.deepEqual(sinConfirmar.map(codigo), [502]);

  assert.deepEqual(wf.nodes.filter((n) => n.type === RESPOND && n.parameters.options.responseCode === 200).length, 1);
});

test('el nodo Telegram usa el chat de ejemplo, sin atribución y con HTML escapado', () => {
  const t = nodo('Enviar por Telegram');
  assert.equal(t.type, 'n8n-nodes-base.telegram');
  assert.equal(t.parameters.operation, 'sendMessage');
  assert.equal(t.parameters.chatId, 'REEMPLAZAR_CHAT_ID');
  assert.equal(t.parameters.text, '={{ $json.mensaje }}');
  assert.deepEqual(t.parameters.additionalFields, { appendAttribution: false, parse_mode: 'HTML' });
});

test('no hay credenciales ni cadenas con forma de token', () => {
  const claves = [];
  JSON.parse(crudo, (clave, valor) => (claves.push(clave), valor));
  assert.ok(!claves.includes('credentials'));
  const patrones = [
    /\d{6,12}:[A-Za-z0-9_-]{30,}/, // bot de Telegram
    /\bsk-[A-Za-z0-9_-]{16,}/, // OpenAI y similares
    /\bBearer\s+[A-Za-z0-9._-]{16,}/i,
    /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\./, // JWT
    /\b(?:ghp|gho|xoxb|xoxp)[-_][A-Za-z0-9-]{16,}/,
    /api\.telegram\.org\/bot/i,
  ];
  for (const p of patrones) assert.doesNotMatch(crudo, p);
});

test('Validar: acepta un pedido válido y arma el mensaje', () => {
  const r = validar(pedido({ text: '  Hola, EST-096. Revisa tu tarea pendiente.  ' }));
  assert.equal(r.ok, true);
  assert.equal(r.error, null);
  assert.equal(
    r.mensaje,
    'NextLink · mensaje aprobado por el docente\nPara: Estudiante EST-096\n\nHola, EST-096. Revisa tu tarea pendiente.',
  );
});

test('Validar: escapa & < > para que el texto no rompa el parse_mode HTML', () => {
  const r = validar(pedido({ text: 'Si x < 3 & y > 2, <b>avísame</b> _sin_ *cerrar' }));
  assert.equal(r.ok, true);
  assert.ok(r.mensaje.endsWith('Si x &lt; 3 &amp; y &gt; 2, &lt;b&gt;avísame&lt;/b&gt; _sin_ *cerrar'));
});

test('Validar: approved debe ser el booleano true', () => {
  for (const approved of ['true', 1, false, undefined]) rechazado({ approved });
});

test('Validar: rechaza códigos mal formados', () => {
  for (const code of ['EST-96', 'EST-0960', 'est-096', 'XYZ-096', ' EST-096', 96, undefined]) rechazado({ code });
});

test('Validar: nunca envía mensajes del DECE (sin importar mayúsculas ni tildes)', () => {
  for (const recipient of ['DECE EST-096', 'Dece · EST-096', 'décé EST-096', 'D.E.C.E. EST-096']) rechazado({ recipient });
  rechazado({ reason: 'Derivación al dece' });
  rechazado({ reason: 'Caso en DÉCE' });
  rechazado({ text: 'Tu caso pasa al DECE de inmediato.' });
});

test('Validar: palabras que solo contienen "dece" no se confunden con DECE', () => {
  assert.equal(validar(pedido({ reason: 'Padece atraso en una decena de entregas' })).ok, true);
});

test('Validar: el destinatario debe corresponder al código', () => {
  rechazado({ recipient: 'Estudiante EST-097' });
  rechazado({ recipient: 'Estudiante EST-0961' });
  rechazado({ recipient: 'Estudiante' });
});

test('Validar: rechaza el código de otro estudiante en el texto', () => {
  rechazado({ text: 'Hola, EST-096. Trabaja con EST-097 en la tarea.' });
  rechazado({ text: 'Hola, tu compañero est-012 ya entregó la tarea.' });
});

test('Validar: texto de 10 a 1000 caracteres tras recortar', () => {
  assert.equal(validar(pedido({ text: 'a'.repeat(10) })).ok, true);
  assert.equal(validar(pedido({ text: 'a'.repeat(1000) })).ok, true);
  for (const text of ['a'.repeat(1001), 'a'.repeat(9), '     corto     ', '', 12345678901, undefined]) rechazado({ text });
});

test('Validar: fecha, destinatario y motivo', () => {
  for (const approvedAt of ['ayer', '', 0, undefined]) rechazado({ approvedAt });
  rechazado({ recipient: 'EST-096 ' + 'a'.repeat(200) });
  rechazado({ recipient: undefined });
  rechazado({ reason: 'a'.repeat(201) });
  rechazado({ reason: null });
});

test('Validar: un cuerpo que no es un objeto se rechaza sin lanzar error', () => {
  for (const body of [undefined, null, 'texto', [pedido()]]) assert.equal(validar(body).ok, false);
});

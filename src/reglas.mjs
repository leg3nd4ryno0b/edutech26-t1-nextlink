// Reglas de seguimiento docente. Funciones puras sobre fechas 'YYYY-MM-DD' (matematica UTC).
// Para n8n: copiar SOLO el bloque entre INICIO y FIN en un nodo Code (sin imports, sin APIs de Node).

// ===================== INICIO BLOQUE PEGABLE n8n (Code node) =====================
var PLAZO_DIAS = 5;
var VENTANA_EVENTOS = 10;
var NOTA_MINIMA = 7;
var NIVELES = ['docente', 'mentoria', 'coordinacion', 'padre', 'dece'];
var _DIA = 86400000;

function _ms(f) {
  var p = String(f).split('-');
  return Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
}
function _fmt(ms) {
  var d = new Date(ms);
  var m = d.getUTCMonth() + 1, dd = d.getUTCDate();
  return d.getUTCFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (dd < 10 ? '0' : '') + dd;
}

function esHabil(fecha) {
  var w = new Date(_ms(fecha)).getUTCDay();
  return w >= 1 && w <= 5;
}

// n puede ser negativo. n=0 devuelve la misma fecha.
function sumarDiasHabiles(fecha, n) {
  var ms = _ms(fecha);
  var paso = n < 0 ? -1 : 1;
  var resta = Math.abs(n);
  while (resta > 0) {
    ms += paso * _DIA;
    if (esHabil(_fmt(ms))) resta--;
  }
  return _fmt(ms);
}

// Dias habiles en (desde, hasta]. Negativo si hasta < desde.
function diasHabilesEntre(desde, hasta) {
  var a = _ms(desde), b = _ms(hasta);
  if (a === b) return 0;
  var signo = 1;
  if (b < a) { var t = a; a = b; b = t; signo = -1; }
  var c = 0;
  for (var ms = a + _DIA; ms <= b; ms += _DIA) {
    if (esHabil(_fmt(ms))) c++;
  }
  return signo * c;
}

// Dia 1 = primer dia habil despues del evento.
function diaPlazo(fechaEvento, hoy) {
  var dia = diasHabilesEntre(fechaEvento, hoy);
  return { dia: dia, vencido: dia > PLAZO_DIAS, fecha_limite: sumarDiasHabiles(fechaEvento, PLAZO_DIAS) };
}

function notaConTope(nota, porOlvido) {
  return porOlvido ? Math.min(nota, NOTA_MINIMA) : nota;
}

function _coma(n) { return Number(n).toFixed(2).replace('.', ','); }

function _llaveCaso(est, materia, motivo, evento) {
  return [est, materia, motivo, evento].join('|');
}

function _evidenciaDe(caso) {
  var e = caso.evidencia;
  if (typeof e === 'string') { try { e = JSON.parse(e); } catch (x) { e = {}; } }
  return e || {};
}

function _mismoGrupo(x, est, curso, paralelo, materia) {
  return x.est === est && x.materia === materia &&
    (x.curso === undefined || x.curso === curso) &&
    (x.paralelo === undefined || x.paralelo === paralelo);
}

function _esParcial(n) { return n.tipo === undefined || n.tipo === 'parcial'; }

// Devuelve casos nuevos (los que ya existen para est+materia+motivo+evento se omiten).
function detectar(entrada) {
  var hoy = entrada.hoy;
  var notas = entrada.notas || [];
  var faltas = entrada.faltas || [];
  var tareas = entrada.tareas || [];
  var existentes = entrada.casosExistentes || [];

  var eventos = [];
  var ultima = {}; // ultima nota parcial por est|materia
  notas.forEach(function (n) {
    if (!_esParcial(n)) return;
    var k = n.est + '|' + n.materia;
    if (!ultima[k] || n.fecha > ultima[k].fecha) ultima[k] = n;
  });
  Object.keys(ultima).forEach(function (k) {
    var n = ultima[k];
    if (Number(n.nota) < NOTA_MINIMA) {
      eventos.push({ src: n, motivo: 'nota_baja', evento: n.fecha, ref: { nota: Number(n.nota) } });
    }
  });
  faltas.forEach(function (f) {
    eventos.push({ src: f, motivo: 'falta_injustificada', evento: f.fecha, ref: {} });
  });
  tareas.forEach(function (t) {
    if (t.estado === 'no_entregada') {
      eventos.push({ src: t, motivo: 'tarea_no_entregada', evento: t.fecha_limite, ref: { tarea_id: t.tarea_id } });
    } else if (t.estado === 'tardia_olvido') {
      eventos.push({ src: t, motivo: 'entrega_tardia_olvido', evento: t.fecha_limite, ref: { tarea_id: t.tarea_id } });
    }
  });

  var vistas = {};
  var maxId = 0;
  existentes.forEach(function (c) {
    var ev = _evidenciaDe(c).evento || c.evento;
    vistas[_llaveCaso(c.est, c.materia, c.motivo, ev)] = true;
    var m = /(\d+)$/.exec(String(c.caso_id || ''));
    if (m && Number(m[1]) > maxId) maxId = Number(m[1]);
  });

  var salida = [];
  eventos.forEach(function (e) {
    var s = e.src;
    var d = diasHabilesEntre(e.evento, hoy);
    if (d < 0 || d > VENTANA_EVENTOS) return; // futuro o fuera de los ultimos 10 dias habiles
    var llave = _llaveCaso(s.est, s.materia, e.motivo, e.evento);
    if (vistas[llave]) return;
    vistas[llave] = true;

    var plazo = diaPlazo(e.evento, hoy);
    var notasMat = notas
      .filter(function (n) { return _esParcial(n) && _mismoGrupo(n, s.est, s.curso, s.paralelo, s.materia); })
      .sort(function (a, b) { return a.fecha < b.fecha ? -1 : (a.fecha > b.fecha ? 1 : 0); })
      .map(function (n) { return Number(n.nota); });
    var pendientes = tareas.filter(function (t) {
      return (t.estado === 'no_entregada' || t.estado === 'pendiente') && _mismoGrupo(t, s.est, s.curso, s.paralelo, s.materia);
    }).length;

    var ultimaNota = notasMat.length ? notasMat[notasMat.length - 1] : null;
    var etiqueta;
    if (e.motivo === 'nota_baja') etiqueta = _coma(e.ref.nota) + ' en ' + s.materia;
    else if (e.motivo === 'falta_injustificada') etiqueta = 'Falta injustificada en ' + s.materia;
    else if (e.motivo === 'tarea_no_entregada') etiqueta = 'Tarea no entregada en ' + s.materia;
    else etiqueta = 'Entrega tardía por olvido en ' + s.materia;
    if (e.motivo !== 'nota_baja' && ultimaNota !== null) etiqueta += ' (ultima nota ' + _coma(ultimaNota) + ')';
    // Entrega tardía por olvido: la tarea ya se entregó; el caso es solo informativo (tope 7), sin plazo que venza.
    var info = e.motivo === 'entrega_tardia_olvido';
    var explicacion = etiqueta + ', ' + pendientes + (pendientes === 1 ? ' pendiente' : ' pendientes') +
      (info ? ', entregada con tope 7' : ', día ' + plazo.dia + ' de ' + PLAZO_DIAS);

    // Lista blanca: es lo unico que puede ver la IA.
    var lo = { est: s.est, materia: s.materia, motivo: e.motivo, notas: notasMat, pendientes: pendientes, dia_plazo: plazo.dia };
    maxId++;
    var id = String(maxId);
    while (id.length < 3) id = '0' + id;
    var evid = { evento: e.evento };
    Object.keys(e.ref).forEach(function (k) { evid[k] = e.ref[k]; });

    salida.push({
      caso_id: 'C-' + id,
      est: s.est,
      curso: s.curso,
      paralelo: s.paralelo,
      materia: s.materia,
      motivo: e.motivo,
      evidencia: JSON.stringify(evid),
      explicacion: explicacion,
      fecha_inicio: hoy,
      fecha_limite: info ? '' : plazo.fecha_limite,
      dia_plazo: plazo.dia,
      nota_maxima: e.motivo === 'entrega_tardia_olvido' ? 7 : 10,
      nivel: 0,
      estado: info ? 'informativo' : (plazo.vencido ? 'vencido' : 'abierto'),
      propuesta: (!info && plazo.vencido) ? 'escalar' : 'ninguna',
      borrador_texto: '',
      borrador_para: '',
      borrador_origen: '',
      borrador_estado: 'pendiente',
      payload_ia: JSON.stringify(lo),
      actualizado: hoy,
      lo_que_ve_la_ia: lo
    });
  });
  return salida;
}

// DECE nunca es automatico: desde nivel 3 solo hay una propuesta "dece" que exige confirmacion humana.
function siguienteNivel(nivel) {
  if (nivel >= 4) return { nivel: 4, nombre: 'dece', propuesta: null, automatico: false, requiere_confirmacion: false };
  var sig = nivel + 1;
  if (sig === 4) return { nivel: 4, nombre: 'dece', propuesta: 'dece', automatico: false, requiere_confirmacion: true };
  return { nivel: sig, nombre: NIVELES[sig], propuesta: 'escalar', automatico: true, requiere_confirmacion: false };
}

// ctx: {hoy, entrega, nota}. entrega: 'YYYY-MM-DD' | {fecha, por_olvido} | undefined.
// Nunca escala solo: devuelve una propuesta y el caso con ese campo marcado (el humano confirma).
function reevaluar(caso, ctx) {
  var hoy = ctx.hoy;
  if (caso.motivo === 'entrega_tardia_olvido' || caso.estado === 'informativo') {
    return { propuesta: null, caso: Object.assign({}, caso) }; // ya entregada: nada que reevaluar
  }
  var entrega = ctx.entrega;
  var nota = ctx.nota;
  var hayNota = nota !== undefined && nota !== null;
  var fechaEntrega = null;
  var porOlvido = caso.motivo === 'entrega_tardia_olvido';
  if (entrega) {
    if (typeof entrega === 'string') fechaEntrega = entrega;
    else { fechaEntrega = entrega.fecha || hoy; if (entrega.por_olvido) porOlvido = true; }
  }
  var copia = {};
  Object.keys(caso).forEach(function (k) { copia[k] = caso[k]; });

  // KB-R2: la entrega por olvido cuenta (con tope 7) solo si llega dentro de los 5 días hábiles.
  var dentroVentana = fechaEntrega !== null && fechaEntrega <= caso.fecha_limite;
  var conOlvido = dentroVentana && porOlvido;
  var notaOk = hayNota && Number(nota) >= NOTA_MINIMA;

  if (dentroVentana || notaOk) {
    if (hayNota) copia.nota_final = notaConTope(Number(nota), conOlvido);
    if (conOlvido) copia.nota_maxima = 7;
    copia.propuesta = 'recuperar';
    copia.actualizado = hoy;
    return { propuesta: 'recuperar', caso: copia };
  }

  if (diasHabilesEntre(caso.fecha_limite, hoy) > 0) {
    var sig = siguienteNivel(caso.nivel || 0);
    copia.estado = 'vencido';
    copia.propuesta = sig.propuesta === 'dece' ? 'dece' : 'escalar';
    copia.requiere_confirmacion = true;
    copia.actualizado = hoy;
    return { propuesta: 'escalar', caso: copia };
  }
  return { propuesta: null, caso: copia };
}
// ===================== FIN BLOQUE PEGABLE n8n =====================

export {
  sumarDiasHabiles, diasHabilesEntre, esHabil, diaPlazo,
  detectar, siguienteNivel, reevaluar, notaConTope
};

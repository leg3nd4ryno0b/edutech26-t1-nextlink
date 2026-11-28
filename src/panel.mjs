// Logica del panel del docente. Funciones puras: sin APIs de Node ni dependencias externas.
// La unica importacion es reglas.mjs (tambien pura).
// - App web/React: copiar panel.mjs y reglas.mjs juntos.
// - n8n (Code node): pegar el bloque pegable de reglas.mjs y despues el de este archivo
//   (sin las lineas import/export).
//
// "Pendientes" en este modulo sale SIEMPRE de pendientes.csv (tareas no_entregada):
//   pendientes_en_plazo = filas con dia <= 5 a la fecha `hoy`; entregas_vencidas = dia > 5.
// No se usan resumen.pendientes ni el conteo de detectar() (que tambien suma 'pendiente').
import { diaPlazo, esHabil, sumarDiasHabiles, siguienteNivel } from './reglas.mjs';

// ===================== INICIO BLOQUE PEGABLE PANEL =====================
var MINIMA_PANEL = 7;
var DIAS_PLAZO_PANEL = 5;
var NOMBRES_NIVEL = ['Docente', 'Mentoría', 'Coordinación académica', 'Padre', 'DECE'];
var ORDEN_PRIORIDAD = { alta: 0, media: 1, baja: 2 };
var MESES_PANEL = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
var DIAS_SEMANA_PANEL = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

// ---------- utilidades ----------
function numero(valor, campo) {
  var n = typeof valor === 'number' ? valor : (String(valor === undefined || valor === null ? '' : valor).trim() === '' ? NaN : Number(valor));
  if (!Number.isFinite(n)) throw new Error('Valor no numérico en ' + campo + ': ' + JSON.stringify(valor));
  return n;
}
function redondear(n, dec) {
  var f = Math.pow(10, dec === undefined ? 2 : dec);
  return Math.round((n + Number.EPSILON) * f) / f;
}
function media(lista) {
  return lista.length ? lista.reduce(function (s, x) { return s + x; }, 0) / lista.length : 0;
}
function conComa(n) { return Number(n).toFixed(2).replace('.', ','); }
function cmp(a, b) { return a < b ? -1 : (a > b ? 1 : 0); }
function unicos(lista) { return lista.filter(function (x, i) { return lista.indexOf(x) === i; }); }
function plural(n, uno, varios) { return n + ' ' + (n === 1 ? uno : varios); }
function fechaEnPalabras(f) {
  var p = String(f).split('-').map(Number);
  var dow = new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay();
  return DIAS_SEMANA_PANEL[dow] + ' ' + p[2] + ' de ' + MESES_PANEL[p[1] - 1];
}
function nombreGrupo(curso, paralelo) { return curso + ' ' + paralelo; }
// Orden escolar: 8vo, 9no, 10mo EGB y luego 1ro, 2do, 3ro BGU.
function ordenCurso(curso) {
  return (/BGU/.test(curso) ? 100 : 0) + parseInt(curso, 10);
}

// ---------- casos ----------
function esAbierto(c) { return c.estado === 'abierto' || c.estado === 'vencido'; }

// Nivel DECE: ya esta en DECE, o esta en Padre, vencido y el siguiente paso es DECE.
// En esos casos la app no redacta ningun mensaje.
function esNivelDece(c) {
  if (!c) return false;
  if (c.nivel >= 4 || c.propuesta === 'dece') return true;
  return c.nivel === 3 && c.estado === 'vencido' && c.propuesta !== 'recuperar';
}

function compararCasos(a, b) {
  return (esNivelDece(b) - esNivelDece(a)) ||
    ((b.estado === 'vencido') - (a.estado === 'vencido')) ||
    (b.nivel - a.nivel) || (b.dia_plazo - a.dia_plazo) ||
    cmp(String(a.caso_id || ''), String(b.caso_id || ''));
}

function siguientePaso(caso, ctx) {
  if (!caso) {
    if (ctx.vencidas > 0) return 'Sin caso abierto: revisar con el estudiante las entregas vencidas.';
    if (ctx.enPlazo > 0) return 'Sin caso abierto: recordar la entrega en plazo, con confirmación del docente.';
    if (ctx.informativo) return 'Informativo: entrega tardía por olvido ya recibida (nota máxima 7).';
    return 'Sin caso abierto: seguimiento habitual.';
  }
  if (caso.nivel >= 4) return 'Caso en DECE: el seguimiento lo llevan personas; la app no redacta mensajes.';
  if (caso.propuesta === 'recuperar') return 'Hay propuesta de recuperación: el docente la revisa y confirma.';
  if (esNivelDece(caso) && siguienteNivel(3).requiere_confirmacion) {
    return 'Plazo vencido en nivel Padre: el paso al DECE no es automático y requiere la decisión del docente.';
  }
  if (caso.estado === 'vencido') {
    var sig = siguienteNivel(caso.nivel);
    return 'Plazo vencido: proponer escalar a ' + NOMBRES_NIVEL[sig.nivel] + '; el docente aprueba antes de enviar.';
  }
  var donde = 'Nivel ' + NOMBRES_NIVEL[caso.nivel] + ': ';
  if (caso.dia_plazo === DIAS_PLAZO_PANEL) return donde + 'el plazo vence hoy (día 5 de 5); dar seguimiento hoy.';
  return donde + 'dar seguimiento dentro del plazo (día ' + caso.dia_plazo + ' de 5).';
}

// resumen.csv guarda un solo caso por estudiante y materia, sin id ni fecha: se reconstruye.
function casoDesdeResumen(fila, tareas, parciales, hoy) {
  var motivos = String(fila.motivos || '').split('|');
  var dia = numero(fila.dia_plazo || 0, 'resumen.dia_plazo');
  var tarea = motivos.indexOf('tarea_no_entregada') >= 0
    ? tareas.filter(function (t) { return t.dia_plazo === dia; })[0] : undefined;
  var motivo = tarea ? 'tarea_no_entregada'
    : ['nota_baja', 'falta_injustificada', 'tarea_no_entregada', 'entrega_tardia_olvido'].filter(function (m) { return motivos.indexOf(m) >= 0; })[0] || 'sin_detalle';
  var limite = null;
  if (tarea) limite = diaPlazo(tarea.fecha_limite, hoy).fecha_limite;
  else if (motivo === 'nota_baja' && parciales.length) {
    var ultimo = parciales[parciales.length - 1];
    // Solo si la fecha del ultimo parcial explica el dia de plazo del resumen.
    if (diaPlazo(ultimo.fecha, hoy).dia === dia) limite = sumarDiasHabiles(ultimo.fecha, DIAS_PLAZO_PANEL);
  }
  return {
    caso_id: null,
    motivo: motivo,
    nivel: numero(fila.nivel || 0, 'resumen.nivel'),
    estado: fila.estado,
    dia_plazo: dia,
    fecha_limite: limite,
    propuesta: fila.propuesta || 'ninguna'
  };
}

// Solo se copian estos campos: nunca textos libres, borradores ni evidencia de la tabla de casos.
function casoDesdeTabla(c) {
  return {
    caso_id: c.caso_id || null,
    motivo: c.motivo,
    nivel: numero(c.nivel || 0, 'casos.nivel'),
    estado: c.estado,
    dia_plazo: numero(c.dia_plazo || 0, 'casos.dia_plazo'),
    fecha_limite: c.fecha_limite || null,
    propuesta: c.propuesta || 'ninguna'
  };
}

// ---------- prioridad (reglas visibles, sin puntajes) ----------
// El orden de la lista define cual es la regla principal de cada nivel de prioridad.
function reglasDisparadas(d) {
  var bajo = d.promedio < MINIMA_PANEL;
  var enPlazo = d.enPlazo > 0;
  var baja = d.tendencia === 'baja';
  var escalado = d.casos.filter(function (c) { return c.nivel >= 3 && c.estado === 'vencido'; })[0];
  var reglas = [
    ['alta', !!escalado, 'Caso en nivel Padre o superior con plazo vencido',
      escalado ? 'Caso vencido en nivel ' + NOMBRES_NIVEL[escalado.nivel] : ''],
    ['alta', d.venceHoy, 'Una entrega vence hoy (día 5 de 5)', 'Entrega vence hoy'],
    ['alta', bajo && enPlazo, 'Promedio bajo 7 y entrega pendiente en plazo', 'Promedio bajo 7 con entrega en plazo'],
    ['alta', bajo && baja, 'Promedio bajo 7 y tendencia a la baja', 'Promedio bajo 7 y a la baja'],
    ['media', bajo, 'Promedio bajo 7', 'Promedio bajo 7'],
    ['media', enPlazo, 'Entrega pendiente en plazo', 'Entrega pendiente en plazo'],
    ['baja', baja, 'Tendencia a la baja', 'Tendencia a la baja'],
    ['baja', d.p3 < MINIMA_PANEL, 'Último parcial bajo 7', 'Último parcial bajo 7']
  ].filter(function (r) { return r[1]; });
  if (!reglas.length) return { prioridad: null, razones: [], principal: null };
  var prioridad = reglas[0][0];
  var propias = reglas.filter(function (r) { return r[0] === prioridad; });
  return { prioridad: prioridad, razones: propias.map(function (r) { return r[2]; }), principal: propias[0][3] };
}

function motivosLegibles(d) {
  var m = [];
  var n = d.notas;
  if (d.promedio < MINIMA_PANEL) m.push('Promedio bajo 7 (' + conComa(d.promedio) + ')');
  if (d.tendencia === 'baja') m.push('Tendencia a la baja (P1 ' + conComa(n.p1) + ' → P3 ' + conComa(n.p3) + ')');
  if (n.p3 < MINIMA_PANEL) m.push('Último parcial bajo 7 (' + conComa(n.p3) + ')');
  if (d.enPlazo > 0) m.push(plural(d.enPlazo, 'entrega pendiente en plazo', 'entregas pendientes en plazo') + (d.venceHoy ? ' (vence hoy)' : ''));
  if (d.vencidas > 0) m.push(plural(d.vencidas, 'entrega vencida sin entregar', 'entregas vencidas sin entregar'));
  if (d.faltas > 0) m.push(plural(d.faltas, 'falta injustificada', 'faltas injustificadas'));
  if (d.caso) m.push('Caso en nivel ' + NOMBRES_NIVEL[d.caso.nivel] + (d.caso.estado === 'vencido' ? ' con plazo vencido' : ' abierto'));
  return m;
}

function explicar(d) {
  var n = d.notas;
  var partes = [
    'promedio ' + conComa(d.promedio),
    'parciales ' + conComa(n.p1) + ' → ' + conComa(n.p2) + ' → ' + conComa(n.p3) + ' (tendencia ' + (d.tendencia === 'baja' ? 'a la baja' : (d.tendencia === 'sube' ? 'al alza' : 'estable')) + ')',
    plural(d.enPlazo, 'entrega en plazo', 'entregas en plazo') + (d.venceHoy ? ' (vence hoy)' : ''),
    plural(d.vencidas, 'vencida', 'vencidas')
  ];
  if (d.caso) partes.push('caso en ' + NOMBRES_NIVEL[d.caso.nivel] + (d.caso.estado === 'vencido' ? ' con plazo vencido' : ', día ' + d.caso.dia_plazo + ' de 5'));
  else partes.push('sin caso abierto');
  return d.est + ': ' + partes.join('; ') + '.';
}

// ---------- panel ----------
function agrupar(filas, docente, clave) {
  var mapa = {};
  (filas || []).forEach(function (f) {
    if (f.docente !== docente) return;
    var k = clave(f);
    (mapa[k] = mapa[k] || []).push(f);
  });
  return mapa;
}

function construirPanel(datos, opciones) {
  var docente = opciones && opciones.docente;
  var hoy = opciones && opciones.hoy;
  if (!docente) throw new Error('Falta el docente');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(hoy))) throw new Error('hoy debe tener formato AAAA-MM-DD');

  var filas = (datos.resumen || []).filter(function (r) { return r.docente === docente; })
    .slice().sort(function (a, b) { return cmp(a.est, b.est); });
  var porEst = function (x) { return x.est + '|' + x.materia; };
  var notasDe = agrupar(datos.notas, docente, porEst);
  var faltasDe = agrupar(datos.faltas, docente, porEst);
  var pendientesDe = agrupar(datos.pendientes, docente, porEst);
  var casosDe = agrupar(datos.casos, docente, porEst);

  var fichas = []; // datos internos por estudiante
  var vistos = {};
  filas.forEach(function (r) {
    if (vistos[r.est]) throw new Error('El panel no admite dos materias del mismo docente para ' + r.est);
    vistos[r.est] = true;
    var k = porEst(r);
    var notas = { p1: numero(r.p1, 'resumen.p1'), p2: numero(r.p2, 'resumen.p2'), p3: numero(r.p3, 'resumen.p3') };
    var grupo = nombreGrupo(r.curso, r.paralelo);

    var parciales = (notasDe[k] || []).map(function (n) {
      return { parcial: numero(n.parcial, 'notas.parcial'), fecha: n.fecha, nota: numero(n.nota, 'notas.nota') };
    }).sort(function (a, b) { return a.parcial - b.parcial; });

    var faltas = (faltasDe[k] || []).map(function (f) { return f.fecha; })
      .filter(function (f) { return f <= hoy; }).sort(cmp);

    // El plazo se recalcula con reglas.mjs a la fecha `hoy`. Una tarea cuya fecha limite
    // no ha pasado todavia no cuenta como no entregada.
    var tareas = (pendientesDe[k] || []).filter(function (p) { return p.fecha_limite < hoy; }).map(function (p) {
      var plazo = diaPlazo(p.fecha_limite, hoy);
      return {
        est: r.est,
        grupo: grupo,
        tarea_id: p.tarea_id,
        fecha_limite: p.fecha_limite,
        dia_plazo: plazo.dia,
        dias_restantes: Math.max(0, DIAS_PLAZO_PANEL - plazo.dia),
        estado: plazo.vencido ? 'vencido' : 'en_plazo',
        vence_hoy: plazo.dia === DIAS_PLAZO_PANEL && esHabil(hoy)
      };
    }).sort(compararTareas);

    // La tabla de casos manda sobre la foto de resumen.csv cuando tiene ese estudiante y materia.
    var deTabla = (casosDe[k] || []).filter(function (c) { return c.estado !== 'informativo'; });
    var casos = deTabla.length
      ? deTabla.map(casoDesdeTabla).filter(esAbierto)
      : (esAbierto(r) ? [casoDesdeResumen(r, tareas, parciales, hoy)] : []);
    casos.sort(compararCasos);

    fichas.push({
      est: r.est,
      curso: r.curso,
      paralelo: r.paralelo,
      grupo: grupo,
      materia: r.materia,
      notas: notas,
      promedio: numero(r.promedio, 'resumen.promedio'),
      promedioExacto: (notas.p1 + notas.p2 + notas.p3) / 3,
      p3: notas.p3,
      tendencia: r.tendencia,
      parciales: parciales,
      fechasFaltas: faltas,
      faltas: faltas.length,
      tareas: tareas,
      enPlazo: tareas.filter(function (t) { return t.estado === 'en_plazo'; }).length,
      vencidas: tareas.filter(function (t) { return t.estado === 'vencido'; }).length,
      venceHoy: tareas.some(function (t) { return t.vence_hoy; }),
      casos: casos,
      caso: casos[0] || null,
      informativo: !casos.length && (r.estado === 'informativo' || (casosDe[k] || []).some(function (c) { return c.estado === 'informativo'; }))
    });
  });

  fichas.forEach(function (d) {
    d.prio = reglasDisparadas(d);
    d.paso = siguientePaso(d.caso, d);
    d.explicacion = explicar(d);
  });

  var estudiantes = {};
  fichas.forEach(function (d) { estudiantes[d.est] = detalleDeFicha(d); });

  var enRiesgo = fichas.filter(function (d) { return d.prio.prioridad; }).sort(function (a, b) {
    return (ORDEN_PRIORIDAD[a.prio.prioridad] - ORDEN_PRIORIDAD[b.prio.prioridad]) ||
      (a.promedio - b.promedio) || cmp(a.est, b.est);
  }).map(function (d) {
    return {
      est: d.est,
      grupo: d.grupo,
      promedio: d.promedio,
      notas: copiarNotas(d.notas),
      tendencia: d.tendencia,
      pendientes_en_plazo: d.enPlazo,
      entregas_vencidas: d.vencidas,
      faltas: d.faltas,
      motivos: motivosLegibles(d),
      explicacion: d.explicacion,
      prioridad: d.prio.prioridad,
      razones_prioridad: d.prio.razones.slice(),
      nivel: d.caso ? d.caso.nivel : null,
      nivel_nombre: d.caso ? NOMBRES_NIVEL[d.caso.nivel] : null,
      estado: d.caso ? d.caso.estado : (d.informativo ? 'informativo' : 'sin_caso'),
      dia_plazo: d.caso ? d.caso.dia_plazo : 0,
      siguiente_paso: d.paso
    };
  });

  var porGrupo = {};
  fichas.forEach(function (d) { (porGrupo[d.grupo] = porGrupo[d.grupo] || []).push(d); });
  var grupos = Object.keys(porGrupo).map(function (g) {
    var lista = porGrupo[g];
    var exacto = media(lista.map(function (d) { return d.promedioExacto; }));
    var bajo = lista.filter(function (d) { return d.promedio < MINIMA_PANEL; }).length;
    return {
      exacto: exacto,
      salida: {
        grupo: g,
        curso: lista[0].curso,
        paralelo: lista[0].paralelo,
        estudiantes: lista.length,
        promedio: redondear(exacto),
        bajo_7: bajo,
        porcentaje_bajo_7: redondear(100 * bajo / lista.length, 1),
        evolucion: {
          p1: redondear(media(lista.map(function (d) { return d.notas.p1; }))),
          p2: redondear(media(lista.map(function (d) { return d.notas.p2; }))),
          p3: redondear(media(lista.map(function (d) { return d.notas.p3; })))
        },
        pendientes_en_plazo: lista.reduce(function (s, d) { return s + d.enPlazo; }, 0)
      }
    };
  }).sort(function (a, b) {
    return (a.exacto - b.exacto) || (ordenCurso(a.salida.curso) - ordenCurso(b.salida.curso)) || cmp(a.salida.grupo, b.salida.grupo);
  }).map(function (g) { return g.salida; });

  var noEntregados = fichas.reduce(function (acc, d) {
    return acc.concat(d.tareas.map(copiar));
  }, []).sort(compararTareas);

  var flujo = NOMBRES_NIVEL.map(function (nombre, nivel) {
    var tarjetas = [];
    fichas.forEach(function (d) {
      d.casos.forEach(function (c) {
        if (c.nivel !== nivel) return; // la columna es el nivel registrado: nunca se avanza solo
        tarjetas.push({
          est: d.est,
          grupo: d.grupo,
          caso_id: c.caso_id,
          motivo: c.motivo,
          estado: c.estado,
          dia_plazo: c.dia_plazo,
          fecha_limite: c.fecha_limite,
          propuesta: c.propuesta,
          promedio: d.promedio,
          prioridad: d.prio.prioridad,
          siguiente_paso: siguientePaso(c, d)
        });
      });
    });
    tarjetas.sort(function (a, b) {
      return ((b.estado === 'vencido') - (a.estado === 'vencido')) || (b.dia_plazo - a.dia_plazo) ||
        (a.promedio - b.promedio) || cmp(a.est, b.est) || cmp(String(a.caso_id), String(b.caso_id));
    });
    return { nivel: nivel, nombre: nombre, casos: tarjetas };
  });

  return {
    meta: {
      docente: docente,
      materia: unicos(fichas.map(function (d) { return d.materia; })).sort(cmp).join(', '),
      hoy: hoy,
      generado_con: 'datos sintéticos'
    },
    kpis: {
      estudiantes: fichas.length,
      promedio_general: redondear(media(fichas.map(function (d) { return d.promedioExacto; }))),
      bajo_7: fichas.filter(function (d) { return d.promedio < MINIMA_PANEL; }).length,
      con_pendientes_en_plazo: fichas.filter(function (d) { return d.enPlazo > 0; }).length,
      vencen_hoy: noEntregados.filter(function (t) { return t.vence_hoy; }).length,
      entregas_vencidas: noEntregados.filter(function (t) { return t.estado === 'vencido'; }).length,
      casos_listos_para_dece: flujo[3].casos.filter(esNivelDece).length
    },
    grupos: grupos,
    en_riesgo: enRiesgo,
    no_entregados: noEntregados,
    flujo: flujo,
    estudiantes: estudiantes
  };
}

// En plazo primero y, dentro de cada estado, el dia de plazo mayor primero.
function compararTareas(a, b) {
  return ((a.estado === 'vencido') - (b.estado === 'vencido')) || (b.dia_plazo - a.dia_plazo) ||
    cmp(a.est, b.est) || cmp(a.tarea_id, b.tarea_id);
}
function copiar(o) { return Object.assign({}, o); }
function copiarNotas(n) { return { p1: n.p1, p2: n.p2, p3: n.p3 }; }

function detalleDeFicha(d) {
  return {
    est: d.est,
    grupo: d.grupo,
    curso: d.curso,
    paralelo: d.paralelo,
    materia: d.materia,
    promedio: d.promedio,
    notas: copiarNotas(d.notas),
    parciales: d.parciales,
    tendencia: d.tendencia,
    faltas: d.fechasFaltas,
    tareas_pendientes: d.tareas.map(copiar),
    caso: d.caso ? Object.assign({}, d.caso, { nivel_nombre: NOMBRES_NIVEL[d.caso.nivel] }) : null,
    estado: d.caso ? d.caso.estado : (d.informativo ? 'informativo' : 'sin_caso'),
    explicacion: d.explicacion,
    siguiente_paso: d.paso,
    regla_principal: d.prio.principal,
    // Lista blanca: mismas llaves que usa detectar() en reglas.mjs.
    // 'pendientes' = filas de pendientes.csv (en plazo + vencidas).
    lo_que_ve_la_ia: {
      est: d.est,
      materia: d.materia,
      motivo: d.caso ? d.caso.motivo : 'sin_caso',
      notas: [d.notas.p1, d.notas.p2, d.notas.p3],
      pendientes: d.tareas.length,
      dia_plazo: d.caso ? d.caso.dia_plazo : 0
    }
  };
}

// ---------- selectores ----------
function sinTildes(s) { return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }

// Filtra en_riesgo. grupo y prioridad son exactos; texto busca en codigo, grupo y motivos.
function filtrarRiesgo(panel, filtros) {
  var f = filtros || {};
  var texto = f.texto ? sinTildes(f.texto).trim() : '';
  return panel.en_riesgo.filter(function (r) {
    if (f.grupo && r.grupo !== f.grupo) return false;
    if (f.prioridad && r.prioridad !== f.prioridad) return false;
    if (!texto) return true;
    return sinTildes([r.est, r.grupo].concat(r.motivos, r.razones_prioridad).join(' ')).indexOf(texto) >= 0;
  });
}

function detalleEstudiante(panel, est) {
  return Object.prototype.hasOwnProperty.call(panel.estudiantes, est) ? panel.estudiantes[est] : null;
}

// Borrador de recordatorio al estudiante. Plantilla fija, solo con el codigo EST.
// null si el estudiante no existe, si el caso es de nivel DECE o si no hay entregas que recordar.
// opciones.tarea_id limita el texto a esa entrega; sin ella usa las que estan en plazo
// y, si no hay ninguna, las vencidas.
function borradorRecordatorio(panel, est, opciones) {
  var d = detalleEstudiante(panel, est);
  if (!d || esNivelDece(d.caso)) return null;
  var tareas = d.tareas_pendientes;
  var id = opciones && opciones.tarea_id;
  if (id) tareas = tareas.filter(function (t) { return t.tarea_id === id; });
  else {
    var enPlazo = tareas.filter(function (t) { return t.estado === 'en_plazo'; });
    if (enPlazo.length) tareas = enPlazo;
  }
  if (!tareas.length) return null;

  var hoy = panel.meta.hoy;
  var t = tareas[0];
  var limite = fechaEnPalabras(t.fecha_limite);
  var cuerpo;
  if (tareas.length > 1) {
    var lista = tareas.map(function (x) {
      return 'la tarea con fecha límite del ' + fechaEnPalabras(x.fecha_limite) +
        (x.estado === 'en_plazo' ? ' (puedes entregarla hasta el ' + fechaEnPalabras(diaPlazo(x.fecha_limite, hoy).fecha_limite) + ')' : '');
    }).join('; ');
    cuerpo = 'Estas tareas aún no aparecen como entregadas: ' + lista + '. Si ya entregaste alguna, avísame para revisarlo.';
  } else if (t.estado === 'en_plazo') {
    cuerpo = 'La tarea con fecha límite del ' + limite + ' aún no aparece como entregada. Todavía estás a tiempo: puedes entregarla hasta ' +
      (t.vence_hoy ? 'hoy, ' : 'el ') + fechaEnPalabras(diaPlazo(t.fecha_limite, hoy).fecha_limite) + '. Si ya la entregaste, avísame para revisarlo.';
  } else {
    cuerpo = 'La tarea con fecha límite del ' + limite + ' aún no aparece como entregada. Me gustaría conversar contigo para acordar cómo ponerte al día. Si ya la entregaste, avísame para revisarlo.';
  }
  return {
    est: d.est,
    para: 'estudiante',
    tarea_ids: tareas.map(function (x) { return x.tarea_id; }),
    texto: 'Hola, ' + d.est + '. Te escribe tu docente de ' + d.materia + '. ' + cuerpo +
      ' Si algo te está dificultando avanzar, cuéntame y buscamos juntos cómo apoyarte. Gracias.',
    requiere_confirmacion: true
  };
}

// ---------- adaptador para la UI de Lovable ----------
var TENDENCIA_UI = { baja: 'bajando', estable: 'estable', sube: 'mejorando' };
var ORDEN_STATUS = { attention: 0, following: 1, recovered: 2, ok: 3 };

// '10mo EGB' + 'A' -> '10.º A'; '1ro BGU' + 'A' -> '1.º BGU A'
function grupoUI(curso, paralelo) {
  return parseInt(curso, 10) + '.º ' + (/BGU/.test(curso) ? 'BGU ' : '') + paralelo;
}

// Regla visible: un parcial anterior bajo 7, el ultimo y el promedio en 7 o mas,
// y ninguna entrega pendiente ni vencida. Solo aplica fuera de en_riesgo.
function esRecuperado(d) {
  return (d.notas.p1 < MINIMA_PANEL || d.notas.p2 < MINIMA_PANEL) &&
    d.notas.p3 >= MINIMA_PANEL && d.promedio >= MINIMA_PANEL && d.tareas_pendientes.length === 0;
}

// Frase corta: la regla principal de la prioridad ganadora; si no hay, se dice lo que queda.
function razonCorta(d, status) {
  if (d.regla_principal) return d.regla_principal;
  if (status === 'recovered') return 'Volvió a 7 o más';
  // Sin prioridad no puede haber entregas en plazo: lo que quede esta vencido.
  if (d.tareas_pendientes.length) return plural(d.tareas_pendientes.length, 'entrega vencida', 'entregas vencidas');
  return 'Sin alertas';
}

function diaUI(d) {
  var dias = d.tareas_pendientes.filter(function (t) { return t.estado === 'en_plazo'; })
    .map(function (t) { return t.dia_plazo; });
  if (d.caso && d.caso.estado === 'abierto') dias.push(d.caso.dia_plazo);
  dias = dias.filter(function (x) { return x >= 1 && x <= DIAS_PLAZO_PANEL; });
  return dias.length ? Math.max.apply(null, dias) : 0;
}

function adaptarParaUI(panel) {
  var riesgoDe = {};
  panel.en_riesgo.forEach(function (r) { riesgoDe[r.est] = r; });

  var students = Object.keys(panel.estudiantes).map(function (est) {
    var d = panel.estudiantes[est];
    var r = riesgoDe[est] || null;
    var status = r ? (r.prioridad === 'alta' ? 'attention' : 'following') : (esRecuperado(d) ? 'recovered' : 'ok');
    var nivel = d.caso ? d.caso.nivel : 0;
    var ia = d.lo_que_ve_la_ia;
    return {
      code: d.est,
      group: grupoUI(d.curso, d.paralelo),
      subject: d.materia,
      grade: redondear(d.promedio),
      absences: d.faltas.length,
      trend: TENDENCIA_UI[d.tendencia] || 'estable',
      status: status,
      reason: razonCorta(d, status),
      day: diaUI(d),
      grades: [d.notas.p1, d.notas.p2, d.notas.p3],
      priority: r ? r.prioridad : null,
      reasons: r ? r.razones_prioridad.slice() : [],
      explanation: d.explicacion,
      level: nivel,
      levelName: NOMBRES_NIVEL[nivel],
      nextStep: d.siguiente_paso,
      pending: d.tareas_pendientes.map(function (t) {
        return { id: t.tarea_id, dueDate: t.fecha_limite, day: t.dia_plazo, daysLeft: t.dias_restantes, state: t.estado, dueToday: t.vence_hoy };
      }),
      absenceDates: d.faltas.slice(),
      // En casos de nivel DECE la IA no interviene.
      aiView: esNivelDece(d.caso) ? null : Object.assign({}, ia, { notas: ia.notas.slice() })
    };
  }).sort(function (a, b) {
    var pa = a.priority ? ORDEN_PRIORIDAD[a.priority] : 3;
    var pb = b.priority ? ORDEN_PRIORIDAD[b.priority] : 3;
    return (ORDEN_STATUS[a.status] - ORDEN_STATUS[b.status]) || (pa - pb) || (a.grade - b.grade) || cmp(a.code, b.code);
  });

  var drafts = [];
  panel.no_entregados.forEach(function (t) {
    if (t.estado !== 'en_plazo') return;
    var b = borradorRecordatorio(panel, t.est, { tarea_id: t.tarea_id });
    if (!b) return; // nivel DECE: no se redacta nada
    drafts.push({
      id: 'D-' + t.tarea_id,
      code: t.est,
      recipient: 'Estudiante ' + t.est,
      reason: t.vence_hoy ? 'Entrega vence hoy' : 'Entrega en plazo (día ' + t.dia_plazo + ' de 5)',
      text: b.texto
    });
  });
  // Mensaje a la familia: solo para casos en nivel Padre todavia abiertos (siguiente paso distinto de DECE).
  panel.flujo[3].casos.forEach(function (c) {
    var d = panel.estudiantes[c.est];
    if (c.estado !== 'abierto' || esNivelDece(c) || esNivelDece(d.caso) || c.propuesta === 'recuperar') return;
    var id = 'D-' + c.est + '-familia';
    if (drafts.some(function (x) { return x.id === id; })) return;
    drafts.push({
      id: id,
      code: c.est,
      recipient: 'Familia de ' + c.est,
      reason: 'Seguimiento en nivel Padre',
      text: 'Estimada familia de ' + c.est + ': les escribimos con respeto y con ánimo de colaborar. Estamos dando seguimiento académico en ' +
        d.materia + ' y queremos conocer su mirada para acordar juntos cómo apoyar al estudiante. Pueden responder este mensaje o proponernos un horario para conversar. Gracias por su confianza.'
    });
  });

  return { students: students, drafts: drafts };
}
// ===================== FIN BLOQUE PEGABLE PANEL =====================

export { construirPanel, filtrarRiesgo, detalleEstudiante, borradorRecordatorio, adaptarParaUI };

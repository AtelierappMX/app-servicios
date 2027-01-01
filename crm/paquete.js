// Vistas y filtros, agenda, reportes por periodo, plantillas, envíos con consentimiento, importar contactos,
// enlaces de cotización y de pago, menciones y ajustes de la plantilla. Usa lo de conectado.js y diario.js.
// Nada de aquí manda mensajes reales: lo que sale a clientes queda en la cola de avisos o en el canal de prueba.
'use strict';

// Tipos y nombres que el taller escribió en la app (Configuración → «Lo que recibes»). El tipo siempre se puede escribir a mano.
const formatoCrm = () => { try { return JSON.parse(D.config.pieza_formato || '{}') || {}; } catch { return {}; } };
const equipoDe = (id) => D.equipo.find((p) => p.id === id);
const opciones = (lista, actual) => lista.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(actual ?? '') ? 'selected' : ''}>${esc(t)}</option>`).join('');
const camposPieza = (o) => { const f = formatoCrm(), lista = `tipos-${o?.id || 'nuevo'}`; return `<div class="fila"><label>Tipo<input name="tipo" list="${lista}" value="${esc(o?.tipo || '')}" maxlength="40" autocomplete="off" placeholder="Qué es"></label><datalist id="${lista}">${(Array.isArray(f.tipos) ? f.tipos : []).map((t) => `<option value="${esc(t)}">`).join('')}</datalist>
  <label>${esc(f.campos?.marca || 'Marca')}<input name="marca" value="${esc(o?.marca || '')}" maxlength="40"></label><label>${esc(f.campos?.modelo || 'Modelo')}<input name="modelo" value="${esc(o?.modelo || '')}" maxlength="40"></label></div>`; };
const textoPieza = (o) => [o.tipo, o.marca, o.modelo].filter(Boolean).join(' ') || o.pieza || 'su pieza';
const fechaLarga = (iso) => new Date(String(iso).slice(0, 10) + 'T12:00:00').toLocaleDateString('es-MX', { day: 'numeric', month: 'long' });
const enlaceDe = (clase, codigo) => new URL(`conectado.html#${clase}=${codigo}`, location.href).href;
const horasDesde = (t) => (Date.now() - Date.parse(t)) / 36e5;
const primer = (n) => (CRM.reglas.nombreClaro(n) ? CRM.reglas.primerNombre(n) : String(n || '').split(' ')[0]);

// Función «pagos» del servidor (Mercado Pago).
async function funcionPagos(cuerpo) {
  const t = await token();
  const r = await fetch(`${SB}/functions/v1/pagos`, { method: 'POST', headers: { apikey: LLAVE, Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(30_000) })
    .catch(() => { throw new Error('El servidor tardó demasiado o no hay conexión. Intente de nuevo.'); });
  if (!r.ok) throw Object.assign(new Error((await r.json().catch(() => ({}))).error || `No se pudo (${r.status}).`), { status: r.status });
  return r.json();
}
async function estadoPagos() {
  const hueco = document.getElementById('mp-estado');
  if (!hueco) return;
  try {
    const e = await funcionPagos({ accion: 'estado' }), si = (x) => (x ? '<b>Guardado</b>' : '<span class="tenue">Falta</span>');
    hueco.innerHTML = `Mercado Pago · Access Token: ${si(e.llave)} · Clave del webhook: ${si(e.firma)}${e.llave ? ` · Modo ${e.prueba ? 'de prueba' : '<b>real: cobra dinero</b>'}` : ''}<br>Dirección del webhook: <span style="word-break:break-all">${esc(e.webhook)}</span>`;
  } catch { hueco.textContent = 'No se pudo revisar Mercado Pago.'; }
}

// La liga se crea siempre; si Mercado Pago todavía no está conectado queda marcada como simulada (no cobra).
function crearLiga(unidad, monto, proveedor, boton) {
  let aviso = 'Liga creada. Cópiela y envíela.';
  return hacer(async () => {
    const l = await alta('ligas_pago', { unidad_id: unidad, monto, proveedor });
    if (proveedor !== 'mercadopago') aviso = 'Liga simulada creada: no cobra.';
    else await funcionPagos({ accion: 'crear', liga_id: l.id }).catch((e) => { aviso = `Liga simulada (no cobra): ${e.message}`; });
  }, null, boton).then(() => avisar(aviso));
}

// ---------- cotización ----------
const METODOS = ['Efectivo', 'Transferencia', 'Tarjeta', 'Liga de pago'];
const metodos = () => String(D.config.crm_pago_metodos || '').split(',').filter(Boolean);
function textoCotizacion(c, o, q) {
  const anticipo = q.anticipo_pct ? ` Anticipo: ${dinero(q.total * q.anticipo_pct / 100)} (${q.anticipo_pct}%).` : D.config.crm_anticipo_tipo === 'sin' ? ' No se requiere anticipo: el total se cubre antes de la entrega.' : '';
  // La liga de pago no se ofrece a quien cotiza mientras no haya proveedor real.
  const formas = metodos().filter((m) => m !== 'Liga de pago');
  return `${primer(c.nombre)}, esta es la cotización para ${textoPieza(o)}: ${(q.servicios || []).join(', ') || 'servicio acordado'}. Total ${dinero(q.total)}.${anticipo}${q.dias_trabajo ? ` Tiempo estimado de trabajo: ${q.dias_trabajo} días.` : ''} Vigente hasta el ${fechaLarga(q.vigente_hasta)}.${formas.length ? ` Formas de pago: ${formas.join(', ').toLowerCase()}.` : ''} Puede revisarla y aceptarla aquí: ${enlaceDe('cot', q.codigo)}`;
}
function accionesCotizacion(o, q) {
  const quien = q.respondida_por ? `<br><span class="tenue">${esc(q.respondida_por)}, ${cuando(q.respondida_en)}</span>` : '';
  if (!vende() || q.estado !== 'enviada' || vencida(q) || !q.codigo) return quien;
  return `${quien}<details class="chica"><summary>Enviar cotización por el chat</summary><form data-f="enviar-cot" data-c="${o.cliente_id}"><label>Revise y edite antes de enviar<textarea name="texto" rows="5" required>${esc(textoCotizacion(cliente(o.cliente_id), o, q))}</textarea></label>
    <div class="fila"><button class="boton primario">Enviar por el chat</button><button type="button" class="boton chico" data-copiar="${esc(enlaceDe('cot', q.codigo))}">Copiar solo el enlace</button></div></form></details>`;
}

// ---------- pieza: fotos del chat y liga de pago ----------
function extrasPieza(u, saldo) {
  const fotos = D.mensajes.filter((m) => m.unidad_id === u.id && m.foto_drive_id);
  const ligas = D.ligas.filter((l) => l.unidad_id === u.id && l.estado !== 'cancelada');
  const vencio = (l) => l.estado === 'pendiente' && l.vence_en && new Date(l.vence_en) < new Date();
  const mpSin = (l) => l.estado === 'pendiente' && !l.url;
  const prueba = /PRUEBA/.test(cliente(u.cliente_id)?.nombre || '');
  return `${fotos.length ? `<details class="chica"><summary>Fotos que mandó por el chat (${fotos.length})</summary><div class="chat-real">${fotos.map((m) => `<div class="burbuja"><img data-foto-chat="${m.id}" alt="Foto del cliente"></div>`).join('')}</div></details>` : ''}
    ${cobra() && saldo > 0 ? `<details class="chica"><summary>Liga de pago ${D.config.crm_pago_proveedor === 'mercadopago' ? '(Mercado Pago)' : '(simulada: no cobra)'}</summary><form data-f="liga" data-u="${u.id}"><label>Cantidad<input name="monto" inputmode="decimal" value="${saldo}" required></label><button class="boton">Crear liga</button></form>
      <p class="tenue">${D.config.crm_pago_proveedor === 'mercadopago' ? 'Se genera la página de pago de Mercado Pago; al pagarse, el saldo se actualiza solo.' : 'Sin proveedor elegido todavía: la liga está en modo simulado y no cobra dinero.'}</p></details>` : ''}
    ${ligas.map((l) => `<p class="chica">${mpSin(l) ? '<b>Liga SIMULADA (no cobra)</b>' : 'Liga'} ${dinero(l.monto)} · ${l.estado === 'pagada' ? `pagada${l.referencia === 'SIMULADO' ? ' (simulado)' : ''}` : vencio(l) ? 'vencida' : `pendiente${l.vence_en ? `, vence ${fecha(l.vence_en)}` : ''}`} ${l.estado === 'pendiente' && !vencio(l) && cobra() ? `${mpSin(l) && l.proveedor === 'mercadopago' ? `<button type="button" class="boton chico" data-mp="${l.id}">Conectar con Mercado Pago</button> ` : ''}<button type="button" class="boton chico" data-copiar="${esc(l.url || enlaceDe('pago', l.codigo))}">Copiar liga</button> <button type="button" class="boton chico" data-liga-cancela="${l.id}">Cancelar</button>${yo.rol === 'admin' && prueba && mpSin(l) ? ` <button type="button" class="boton chico" data-liga-simula="${l.id}">Simular pago</button>` : ''}` : ''}</p>`).join('')}`;
}

// ---------- calendario de Google (opcional, sin conectar cuentas) ----------
function enlaceCalendario(titulo, dia) {
  if (D.config.crm_agenda_google !== 'si' || !dia) return '';
  const d = String(dia).slice(0, 10).replace(/-/g, ''), fin = new Date(String(dia).slice(0, 10) + 'T12:00:00Z'); fin.setUTCDate(fin.getUTCDate() + 1);
  const url = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(titulo)}&dates=${d}/${fin.toISOString().slice(0, 10).replace(/-/g, '')}`;
  return ` <a class="boton chico" target="_blank" rel="noopener" href="${esc(url)}">Agregar a Google Calendar</a>`;
}

// ---------- alertas y vistas ----------
const sinResponder = () => D.clientes.map((c) => ({ c, u: mensajesDe(c.id).filter((m) => m.de !== 'nota').at(-1) })).filter((x) => x.u?.de === 'cliente');
const fria = (o) => abierta(o) && horasDesde(o.actualizado_en || o.creado_en) > 24 * (Number(D.config.crm_fria_dias) || 7);
const porVencer = () => D.cotizaciones.filter((q) => q.estado === 'enviada' && q.vigente_hasta >= hoy() && q.vigente_hasta <= hoy(2));
const entregasProximas = () => D.unidades.filter((u) => u.fecha_promesa && !['entregada', 'por_recibir'].includes(estatusDe(u)?.tipo) && u.fecha_promesa.slice(0, 10) <= hoy(3));
function alertasHoy() {
  const limite = Number(D.config.crm_alerta_horas) || 4;
  const tarde = sinResponder().filter((x) => horasDesde(x.u.creado_en) > limite), frias = D.oportunidades.filter(fria);
  const mias = D.actividades.filter((a) => a.tipo === 'mencion' && a.para === yo.id && !a.hecha);
  const chip = (k, t, n) => `<a class="boton chico"${k === 'sinresponder' ? '' : ' data-piezas'} href="#/vistas/${k}">${t} (${n})</a>`;
  return `<section class="panel separa"><div class="fila">${chip('sinresponder', 'Sin responder', sinResponder().length)}${chip('porvencer', 'Cotización por vencer', porVencer().length)}${chip('saldo', 'Saldo pendiente', D.clientes.filter((c) => saldoCliente(c.id) > 0).length)}${chip('entrega', 'Entrega próxima', entregasProximas().length)}${chip('frias', 'Tratos fríos', frias.length)}</div>
    ${tarde.length ? `<p class="alerta">Sin respuesta hace más de ${limite} h: ${tarde.slice(0, 8).map((x) => `<a href="#/cliente/${x.c.id}">${esc(x.c.nombre)}</a>`).join(', ')}</p>` : ''}
    ${mias.map((a) => `<div class="opcion"><a href="#/cliente/${a.cliente_id}"><b>Le mencionaron</b><br><span class="chica">${esc(a.texto)}</span></a><button type="button" class="boton chico" data-hecha="${a.id}">Vista</button></div>`).join('')}</section>`;
}
let filtroVista = { origen: '', etiqueta: '', responsable: '' };
const vistasGuardadas = () => { try { return JSON.parse(localStorage.getItem('crm-vistas')) || []; } catch { return []; } };
function vistasVista(clase = '') {
  const c2 = (id, extra) => (cliente(id) ? filaCliente(cliente(id), extra) : '');
  const listas = {
    sinresponder: ['Sin responder', sinResponder().map((x) => c2(x.c.id, x.u.texto.slice(0, 70)))],
    porvencer: ['Cotización por vencer (2 días)', porVencer().map((q) => c2(D.oportunidades.find((o) => o.id === q.oportunidad_id)?.cliente_id, `${dinero(q.total)} · vence ${fecha(q.vigente_hasta)}`))],
    saldo: ['Saldo pendiente', D.clientes.filter((c) => saldoCliente(c.id) > 0).map((c) => c2(c.id, `Debe ${dinero(saldoCliente(c.id))}`))],
    entrega: ['Entrega en 3 días o vencida', entregasProximas().map((u) => c2(u.cliente_id, `Folio ${u.folio} · ${fecha(u.fecha_promesa)}`))],
    frias: ['Tratos sin movimiento', D.oportunidades.filter(fria).map((o) => c2(o.cliente_id, `${textoPieza(o)} · ${o.siguiente_accion || ''}`))],
  };
  const f = filtroVista;
  const hallados = D.clientes.filter((c) => (!f.origen || c.origen === f.origen) && (!f.etiqueta || (c.etiquetas || []).some((e) => e.toLowerCase() === f.etiqueta.toLowerCase())) && (!f.responsable || c.responsable === f.responsable));
  const [titulo, filas] = listas[clase] || [null, []];
  return `<h1>Vistas</h1><div class="fila">${Object.entries(listas).map(([k, [t, l]]) => `<a class="boton chico"${k === 'sinresponder' ? '' : ' data-piezas'} href="#/vistas/${k}">${t} (${l.length})</a>`).join('')}</div>
    ${titulo ? `<section class="panel separa"><h2>${titulo}</h2>${filas.join('') || '<p class="tenue">Nada aquí.</p>'}</section>` : ''}
    <section class="panel separa"><h2>Filtrar clientes</h2><form data-f="filtrar"><div class="fila"><label>Origen<select name="origen">${opciones([['', 'Todos'], ...[...new Set(D.clientes.map((c) => c.origen).filter(Boolean))].map((o) => [o, o])], f.origen)}</select></label>
      <label>Etiqueta<input name="etiqueta" value="${esc(f.etiqueta)}"></label><label>Atiende<select name="responsable">${opciones([['', 'Cualquiera'], ...D.equipo.map((p) => [p.id, p.nombre])], f.responsable)}</select></label></div>
      <div class="fila"><button class="boton primario">Aplicar</button><input name="nombre" placeholder="Nombre para guardar esta vista"><button type="button" class="boton" data-vista="guardar">Guardar vista</button></div></form>
      <div class="fila">${vistasGuardadas().map((v, i) => `<button type="button" class="boton chico" data-vista="${i}">${esc(v.nombre)}</button><button type="button" class="boton chico" data-vista-borra="${i}">×</button>`).join('')}</div>
      <p class="tenue">${hallados.length} clientes</p>${hallados.slice(0, 100).map((c) => filaCliente(c)).join('')}</section>`;
}

// ---------- agenda ----------
function agendaVista() {
  const fin = hoy(14), items = [];
  for (const o of D.oportunidades) {
    const u = D.unidades.find((x) => x.id === o.unidad_id);
    if (u && porRecibir(u) && o.entrega_fecha) items.push({ dia: o.entrega_fecha, c: o.cliente_id, u, t: `${o.entrega_tipo === 'envio' ? 'Envía' : 'Trae'} su pieza · folio ${u.folio}`, clase: 'cita' });
  }
  for (const u of D.unidades) if (u.fecha_promesa && !['entregada', 'por_recibir'].includes(estatusDe(u)?.tipo)) items.push({ dia: u.fecha_promesa.slice(0, 10), c: u.cliente_id, u, t: `Entrega prometida · folio ${u.folio}`, clase: 'entrega' });
  for (const a of D.actividades) if (a.tipo !== 'aviso' && a.tipo !== 'cita' && !a.hecha && a.vence) items.push({ dia: a.vence, c: a.cliente_id, t: a.texto, clase: 'tarea' });
  const dias = [...new Set(items.filter((i) => i.dia <= fin).map((i) => i.dia))].sort();
  return `<h1>Agenda</h1><p class="tenue">Lo atrasado y los próximos 14 días (hora de ${esc(D.config.crm_zona || 'America/Monterrey')}).<span data-piezas> El recordatorio al cliente queda en «Avisos por enviar»: usted decide si lo manda.</span></p>
    ${dias.map((dia) => `<section class="panel separa"><h2>${dia < hoy() ? 'Atrasado · ' : dia === hoy() ? 'Hoy · ' : ''}${fechaLarga(dia)}</h2>${items.filter((i) => i.dia === dia).map((i) => `<div class="opcion"><a href="#/cliente/${i.c}"><b>${esc(cliente(i.c)?.nombre)}</b><br><span class="tenue chica">${esc(i.t)}</span></a><span>${i.clase !== 'tarea' ? `<button type="button" class="boton chico" data-recuerda="${i.u.id}" data-clase="${i.clase}" data-dia="${i.dia}">Preparar recordatorio</button>` : ''}${enlaceCalendario(`${cliente(i.c)?.nombre || ''}: ${i.t}`, i.dia)}</span></div>`).join('')}</section>`).join('') || '<p class="tenue">Nada agendado.</p>'}`;
}

// ---------- reportes ----------
let periodo = null;
function reportesPeriodo() {
  periodo ||= { desde: hoy().slice(0, 8) + '01', hasta: hoy(), canal: '' };
  const { desde, hasta, canal } = periodo;
  const en = (t) => { if (!t) return false; const d = String(t).length > 10 ? diaEnZona(t) : t; return d >= desde && d <= hasta; };
  const delCanal = (id) => !canal || cliente(id)?.origen === canal;
  const nuevos = D.clientes.filter((c) => en(c.creado_en) && (!canal || c.origen === canal));
  const clienteDeOp = (id) => D.oportunidades.find((o) => o.id === id)?.cliente_id;
  const cots = D.cotizaciones.filter((q) => en(q.creado_en) && delCanal(clienteDeOp(q.oportunidad_id)));
  const ganadas = D.cotizaciones.filter((q) => q.estado === 'aceptada' && en(q.respondida_en || q.actualizado_en) && delCanal(clienteDeOp(q.oportunidad_id)));
  const pagos = D.pagos.filter((p) => en(String(p.fecha).slice(0, 10)) && delCanal(D.unidades.find((u) => u.id === p.unidad_id)?.cliente_id));
  const suma = (l, k) => l.reduce((s, x) => s + Number(x[k]), 0);
  const respuestas = [], solos = [];
  for (const c of D.clientes) {
    if (!delCanal(c.id)) continue;
    const ms = mensajesDe(c.id).filter((m) => m.de !== 'nota' && en(m.creado_en));
    const pregunta = ms.find((m) => m.de === 'cliente');
    if (!pregunta) continue;
    const contesta = ms.find((m) => m.de !== 'cliente' && Date.parse(m.creado_en) >= Date.parse(pregunta.creado_en));
    if (contesta) respuestas.push((Date.parse(contesta.creado_en) - Date.parse(pregunta.creado_en)) / 6e4);
    solos.push(!c.con_persona && !ms.some((m) => m.de === 'persona'));
  }
  const perdidos = D.oportunidades.filter((o) => o.motivo_perdido && en(o.actualizado_en || o.creado_en) && delCanal(o.cliente_id));
  const vencidas = D.unidades.filter((u) => u.fecha_promesa && u.fecha_promesa < hoy() && !['entregada', 'por_recibir'].includes(estatusDe(u)?.tipo) && delCanal(u.cliente_id));
  const grupo = (l, f) => Object.entries(l.reduce((m, x) => { const k = f(x) || 'sin dato'; (m[k] ||= []).push(x); return m; }, {}));
  const conCot = new Set(cots.map((q) => clienteDeOp(q.oportunidad_id))), conGanada = new Set(ganadas.map((q) => clienteDeOp(q.oportunidad_id)));
  const ia = D.iaUso.filter((u) => en(u.creado_en)), fallidas = ia.filter((u) => u.error);
  const prom = respuestas.length ? respuestas.reduce((a, b) => a + b, 0) / respuestas.length : null;
  const filas = [
    ['Prospectos nuevos', nuevos.length], ['Cotizado', `${dinero(suma(cots, 'total'))} (${cots.length})`], ['Ganado', `${dinero(suma(ganadas, 'total'))} (${ganadas.length})`], ['Cobrado', dinero(suma(pagos, 'monto'))],
    ['Conversión (cotizados que aceptan)', conCot.size ? Math.round([...conCot].filter((x) => conGanada.has(x)).length * 100 / conCot.size) + '%' : '—'],
    ['Ticket promedio', ganadas.length ? dinero(suma(ganadas, 'total') / ganadas.length) : '—'],
    ['Primera respuesta (promedio)', prom === null ? '—' : prom < 1 ? 'menos de 1 min' : Math.round(prom) + ' min'],
    ['Resuelto sin persona', solos.length ? Math.round(solos.filter(Boolean).length * 100 / solos.length) + '%' : '—'],
    ['Saldos por cobrar (hoy)', dinero(D.clientes.filter((c) => delCanal(c.id)).reduce((s, c) => s + saldoCliente(c.id), 0))], ['Entregas vencidas (hoy)', vencidas.length],
  ];
  const panel = (t, l) => `<section class="panel"><h2>${t}</h2>${l.map(([a, b]) => renglon(a, b)).join('') || '<p class="tenue">Sin datos.</p>'}</section>`;
  return `<h1>Reportes</h1><form data-f="periodo" class="fila"><label>Desde<input type="date" name="desde" value="${desde}"></label><label>Hasta<input type="date" name="hasta" value="${hasta}"></label>
      <label>Canal<select name="canal">${opciones([['', 'Todos'], ...['whatsapp', 'instagram', 'facebook', 'anuncio', 'recomendacion', 'local'].map((o) => [o, o])], canal)}</select></label><button class="boton">Ver</button></form>
    <div class="rejilla-kpi">${panel('Resumen', filas)}
      ${panel('Prospectos por canal', grupo(nuevos, (c) => c.origen).map(([k, l]) => [k, l.length]))}
      ${panel('Por campaña', grupo(nuevos.filter((c) => c.campana), (c) => c.campana).map(([k, l]) => [k, l.length]))}
      ${panel('Tratos abiertos por etapa', grupo(D.oportunidades.filter((o) => abierta(o) && delCanal(o.cliente_id)), (o) => ETAPAS.find(([k]) => k === o.etapa)?.[1]).map(([k, l]) => [k, l.length]))}
      ${panel('Etapa en que se pierden', grupo(perdidos, (o) => ETAPAS.find(([k]) => k === o.etapa)?.[1]).map(([k, l]) => [k, l.length]))}
      ${panel('IA en el periodo', [['Consultas', ia.length], ['Fallidas', fallidas.length], ['Costo estimado (no es el cargo real de Google)', usd(ia.reduce((s, u) => s + Number(u.costo_usd), 0))]])}
    </div>`;
}

// ---------- plantillas y envíos ----------
function plantillasVista() {
  const puede = vende();
  const forma = (p) => `<form data-f="plantilla" data-id="${p?.id || ''}" class="panel separa">${p ? '' : '<h2>Nueva</h2>'}
    <div class="fila"><label>Tipo<select name="tipo">${opciones([['rapida', 'Respuesta rápida (chat)'], ['whatsapp', 'WhatsApp (fuera de 24 h)']], p?.tipo)}</select></label>
    <label>Categoría<select name="categoria">${opciones([['utilidad', 'Utilidad'], ['mercadotecnia', 'Mercadotecnia'], ['servicio', 'Servicio']], p?.categoria)}</select></label></div>
    <label>Nombre<input name="nombre" value="${esc(p?.nombre || '')}" required></label><label>Texto (puede usar {nombre}; trate de usted)<textarea name="texto" rows="3" required>${esc(p?.texto || '')}</textarea></label>
    <div class="fila"><label>Nombre en Meta<input name="nombre_meta" value="${esc(p?.nombre_meta || '')}"></label><label>Estado en Meta<select name="estado">${opciones([['pendiente', 'Pendiente'], ['aprobada', 'Aprobada']], p?.estado)}</select></label></div>
    <div class="fila"><button class="boton primario">${p ? 'Guardar' : 'Agregar'}</button>${p ? `<button type="button" class="boton peligro" data-plantilla-borra="${p.id}">Eliminar</button>` : ''}</div></form>`;
  return `<h1>Plantillas</h1><p class="tenue">Las respuestas rápidas aparecen en la conversación. Las de WhatsApp se marcan «Aprobada» solo cuando Meta las apruebe.<span data-piezas> Los avisos automáticos de recibida, lista y enviada se editan en Diagrama, en «Cuando cambia el estado o se envía».</span></p>
    ${D.plantillas.map((p) => (puede ? forma(p) : `<section class="panel separa"><b>${esc(p.nombre)}</b><p>${esc(p.texto)}</p></section>`)).join('') || '<p class="tenue">Todavía no hay plantillas.</p>'}${puede ? forma() : ''}`;
}
let segmento = { etiqueta: '', origen: '', plantilla: '' };
const delSegmento = () => D.clientes.filter((c) => (!segmento.origen || c.origen === segmento.origen) && (!segmento.etiqueta || (c.etiquetas || []).some((e) => e.toLowerCase() === segmento.etiqueta.toLowerCase())));
const conPermiso = () => delSegmento().filter((c) => c.permiso_promos && !c.baja);
function enviosVista() {
  if (yo.rol !== 'admin') return '<div class="panel vacio">Los envíos a varios clientes los prepara el administrador.</div>';
  const aprobadas = D.plantillas.filter((p) => p.tipo === 'whatsapp' && p.estado === 'aprobada' && p.activo);
  const grupo = delSegmento(), si = conPermiso();
  return `<h1>Envíos a varios clientes</h1><p class="tenue">Solo entran quienes aceptaron promociones y no pidieron BAJA, con una plantilla aprobada. No se manda nada solo: cada mensaje queda en «Avisos por enviar» y usted lo envía.</p>
    <form data-f="segmento" class="panel"><div class="fila"><label>Etiqueta<input name="etiqueta" value="${esc(segmento.etiqueta)}"></label><label>Origen<select name="origen">${opciones([['', 'Todos'], ...[...new Set(D.clientes.map((c) => c.origen).filter(Boolean))].map((o) => [o, o])], segmento.origen)}</select></label>
      <label>Plantilla aprobada<select name="plantilla">${opciones([['', aprobadas.length ? 'Elija' : 'No hay ninguna aprobada'], ...aprobadas.map((p) => [p.id, p.nombre])], segmento.plantilla)}</select></label></div><button class="boton">Ver quiénes</button></form>
    <section class="panel separa"><p><b>${si.length}</b> pueden recibirlo · ${grupo.length - si.length} quedan fuera (sin permiso o con BAJA).</p>
      ${si.slice(0, 50).map((c) => filaCliente(c)).join('')}
      ${si.length && segmento.plantilla ? `<button type="button" class="boton primario" id="encolar">Poner ${si.length} en la cola de avisos</button>` : ''}</section>`;
}

// ---------- importar contactos ----------
let porImportar = null;
const COLUMNAS = ['nombre', 'telefono', 'correo', 'origen', 'campana', 'etiquetas'];
function leerContactos(texto) {
  const lineas = String(texto).replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
  const sep = lineas[0]?.includes('\t') ? '\t' : lineas[0]?.includes(';') ? ';' : ',';
  const partes = (l) => (sep === '\t' ? l.split('\t') : [...l.matchAll(new RegExp(`(?:^|${sep})("(?:[^"]|"")*"|[^${sep}]*)`, 'g'))].map((m) => m[1].replace(/^"|"$/g, '').replace(/""/g, '"'))).map((x) => x.trim());
  if (/nombre/i.test(lineas[0] || '')) lineas.shift();
  const vistos = new Set(D.clientes.map((c) => tel10(c.telefono)).filter(Boolean));
  return lineas.slice(0, 1000).map((l) => {
    const f = Object.fromEntries(partes(l).map((v, i) => [COLUMNAS[i], v]).filter(([k]) => k)), t = tel10(f.telefono);
    const motivo = !f.nombre ? 'sin nombre' : t && vistos.has(t) ? 'teléfono repetido' : '';
    if (!motivo && t) vistos.add(t);
    return { ...f, motivo };
  });
}
function importarVista() {
  if (!vende()) return '<div class="panel vacio">Los contactos los importa ventas o el administrador.</div>';
  return `<h1>Importar contactos</h1><p class="tenue">Columnas en este orden: nombre, teléfono, correo, origen, campaña, etiquetas (separadas con /). Pegue desde Excel o elija un archivo CSV. No se asume ningún permiso de contacto.</p>
    <form data-f="leer" class="panel"><label class="boton chico">Elegir archivo CSV<input type="file" id="csv" accept=".csv,text/csv,text/plain" hidden></label><label>O pegue aquí<textarea name="texto" rows="6" required></textarea></label><button class="boton primario">Ver vista previa</button></form>
    ${porImportar ? `<section class="panel separa"><h2>Vista previa: ${porImportar.filter((x) => !x.motivo).length} por agregar, ${porImportar.filter((x) => x.motivo).length} se omiten</h2>
      ${porImportar.slice(0, 100).map((x) => renglon(`${x.nombre || '—'} · ${x.telefono || 'sin teléfono'}`, x.motivo || 'nuevo')).join('')}
      <div class="fila"><button type="button" class="boton primario" id="importar-si">Agregar</button><button type="button" class="boton" id="importar-no">Cancelar</button></div></section>` : ''}`;
}

// ---------- ajustes de la plantilla ----------
function ajustesPlantilla() {
  if (yo.rol !== 'admin') return '';
  const c = (k) => esc(D.config[k] || ''), si = (k, t) => `<label class="check"><input type="checkbox" name="${k}" ${D.config[k] === 'si' ? 'checked' : ''}> ${t}</label>`;
  const sel = (k, l) => `<select name="${k}">${opciones(l, D.config[k])}</select>`;
  setTimeout(estadoPagos);
  return `<form data-f="plantilla-ajustes" class="panel separa"><h2>Operación</h2>
    <label data-piezas>Días de trabajo habituales (vacío = se escribe en cada cotización)<input type="number" min="1" name="crm_dias_trabajo" value="${c('crm_dias_trabajo')}"></label>
    <label>Avisar si no se ha respondido en (horas)<input type="number" min="1" name="crm_alerta_horas" value="${c('crm_alerta_horas')}"></label>
    <label data-piezas>Trato frío a los (días sin movimiento)<input type="number" min="1" name="crm_fria_dias" value="${c('crm_fria_dias')}"></label>
    ${si('crm_asignar_auto', 'Repartir clientes nuevos entre ventas automáticamente')}${si('crm_avisos_auto', 'En el canal de prueba, enviar los avisos al momento')}${si('crm_agenda_google', 'Mostrar «Agregar a Google Calendar»')}
    <label>Enlace para pedir reseña<input name="crm_resena_url" value="${c('crm_resena_url')}" placeholder="https://"></label>
    <label>Respaldos semanales que se conservan<input type="number" min="4" max="104" name="crm_respaldos_guardar" value="${c('crm_respaldos_guardar') || 12}"></label>
    <h2>WhatsApp (todavía sin conectar)</h2>
    <label>Modo${sel('crm_wa_modo', [['borrador', 'Borrador: una persona aprueba cada respuesta'], ['prueba', 'Prueba: solo al número de prueba'], ['real', 'Real']])}</label>
    <label>Número de prueba (10 dígitos)<input name="crm_wa_numero_prueba" inputmode="tel" value="${c('crm_wa_numero_prueba')}"></label>
    <label data-piezas>Plantilla aprobada para avisos de estado<input name="crm_wa_plantilla_estado" value="${c('crm_wa_plantilla_estado')}"></label>
    <div data-piezas><h2>Pagos en línea</h2><fieldset><legend>Métodos de pago aceptados</legend>${METODOS.map((m, i) => `<label class="check"><input type="checkbox" name="metodo${i}" ${metodos().includes(m) ? 'checked' : ''}> ${m}${m === 'Liga de pago' ? ' (simulada)' : ''}</label>`).join('')}</fieldset>
    <p class="tenue chica">La liga se genera en la ficha del cliente, en la tarjeta de la pieza (después de agendar). Hoy es simulada y no cobra.</p><label>Proveedor${sel('crm_pago_proveedor', [['simulado', 'Simulado (no cobra)'], ['mercadopago', 'Mercado Pago']])}</label>
    <p id="mp-estado" class="tenue chica">Revisando…</p><p class="tenue chica">Las llaves se guardan en Supabase (Secrets), nunca aquí. Sin mensualidad: Mercado Pago cobra comisión por cada pago.</p></div>
    <button class="boton primario">Guardar operación</button></form>`;
}

// ---------- páginas del cliente (sin sesión) ----------
const rutaPublica = () => location.hash.match(/^#(cot|pago)=(.*)$/);
async function publica(clase, codigo, aviso = '') {
  $('#menu').innerHTML = ''; $('#volver').hidden = true;
  const rpc = (f, cuerpo) => pedir('/rest/v1/rpc/' + f, { metodo: 'POST', cuerpo });
  const d = /^[0-9a-f]{64}$/.test(codigo) ? await rpc(clase === 'cot' ? 'cotizacion_publica' : 'pago_publico', { p_codigo: codigo }) : null;
  $('#negocio').textContent = d?.negocio || 'Enlace';
  if (!d) { app.innerHTML = '<div class="panel vacio">Este enlace ya no está disponible. Pida uno nuevo en el negocio.</div>'; return; }
  if (clase === 'pago') {
    app.innerHTML = `<section class="portada"><div class="portada-cab"><div><div class="portada-saludo">Folio ${esc(d.folio)}</div><h1>${dinero(d.monto)}</h1></div></div><p>${d.estado === 'pagada' ? 'Pago registrado. Muchas gracias.' : d.estado === 'cancelada' ? 'Esta liga se canceló.' : d.url ? 'Puede realizar su pago de forma segura en Mercado Pago.' : 'El pago en línea todavía no está disponible. El negocio le indicará cómo realizarlo.'}</p></section>${d.estado === 'pendiente' && d.url ? `<section class="panel separa"><a class="boton primario grande" href="${esc(d.url)}" rel="noopener">Pagar con Mercado Pago</a></section>` : ''}`;
    return;
  }
  const estados = { aceptada: 'Cotización aceptada. Muchas gracias: le contactaremos para agendar.', rechazada: 'Quedó registrado que no desea continuar. Gracias.', vencida: 'Esta cotización venció. Pida una actualizada.', reemplazada: 'Hay una cotización más reciente. Pida el enlace nuevo.' };
  app.innerHTML = `<section class="portada"><div class="portada-cab"><div><div class="portada-saludo">${esc(d.nombre || '')}</div><h1>Su cotización</h1></div></div><p>${esc(d.pieza || '')}</p></section>
    <section class="panel separa"><p>${esc((d.servicios || []).join(', '))}</p><dl class="datos"><div><dt>Total</dt><dd>${dinero(d.total)}</dd></div>${d.anticipo_pct ? `<div><dt>Anticipo</dt><dd>${dinero(d.total * d.anticipo_pct / 100)}</dd></div>` : d.sin_anticipo ? '<div><dt>Anticipo</dt><dd>Sin anticipo</dd></div>' : ''}${d.dias ? `<div><dt>Días de trabajo</dt><dd>${d.dias}</dd></div>` : ''}<div><dt>Vigente hasta</dt><dd>${fecha(d.vigente_hasta)}</dd></div></dl>
    ${d.estado === 'enviada' ? '<div class="fila"><button type="button" class="boton primario grande" data-responde="si">Acepto la cotización</button><button type="button" class="boton" data-responde="no">No deseo continuar</button></div>' : `<p><b>${esc(estados[d.estado] || d.estado)}</b></p>`}
    ${aviso ? `<p class="alerta">${esc(aviso)}</p>` : ''}</section>`;
}

// ---------- acciones ----------
document.addEventListener('submit', (ev) => {
  const f = ev.target, tipo = f.dataset.f, v = Object.fromEntries(new FormData(f)), b = f.querySelector('button'), { c, u } = f.dataset;
  if (tipo === 'enviar-cot') return hacer(() => funcionAgente({ accion: 'responder', cliente_id: c, texto: v.texto.trim(), sin_tomar: true }), 'Cotización enviada por el chat.', b);
  if (tipo === 'liga') {
    const monto = numero(v.monto);
    if (!(monto > 0) || monto > saldoDe(u) + 0.001) return avisar(`Escriba una cantidad hasta ${dinero(saldoDe(u))}.`, true);
    const proveedor = D.config.crm_pago_proveedor || 'simulado';
    return crearLiga(u, monto, proveedor, b);
  }
  if (tipo === 'filtrar') { filtroVista = { origen: v.origen, etiqueta: v.etiqueta.trim(), responsable: v.responsable }; return pintar(); }
  if (tipo === 'periodo') { periodo = { desde: v.desde || hoy(), hasta: v.hasta || hoy(), canal: v.canal }; return pintar(); }
  if (tipo === 'segmento') { segmento = { etiqueta: v.etiqueta.trim(), origen: v.origen, plantilla: v.plantilla }; return pintar(); }
  if (tipo === 'leer') { porImportar = leerContactos(v.texto); return porImportar.length ? pintar() : avisar('No encontré filas.', true); }
  if (tipo === 'plantilla') {
    const fila = { tipo: v.tipo, categoria: v.categoria, nombre: v.nombre.trim(), texto: v.texto.trim(), nombre_meta: v.nombre_meta.trim() || null, estado: v.estado };
    return hacer(() => (f.dataset.id ? cambia('crm_plantillas', `id=eq.${f.dataset.id}`, fila) : alta('crm_plantillas', fila).then(() => f.reset())), 'Plantilla guardada.', b);
  }
  if (tipo === 'plantilla-ajustes') {
    const claves = ['crm_dias_trabajo', 'crm_alerta_horas', 'crm_fria_dias', 'crm_resena_url', 'crm_respaldos_guardar', 'crm_wa_modo', 'crm_wa_numero_prueba', 'crm_wa_plantilla_estado', 'crm_pago_proveedor'];
    if (v.crm_wa_modo === 'prueba' && tel10(v.crm_wa_numero_prueba) === '') return avisar('Para el modo de prueba escriba el número de prueba.', true);
    return hacer(async () => {
      for (const k of claves) await cambia('config', `clave=eq.${k}`, { valor: String(v[k] ?? '').trim() });
      await cambia('config', 'clave=eq.crm_pago_metodos', { valor: METODOS.filter((_, i) => v['metodo' + i]).join(',') });
      for (const k of ['crm_asignar_auto', 'crm_avisos_auto', 'crm_agenda_google']) await cambia('config', `clave=eq.${k}`, { valor: v[k] ? 'si' : 'no' });
    }, 'Guardado.', b);
  }
});
document.addEventListener('click', (ev) => {
  const t = ev.target.closest('button');
  if (!t) return;
  const d = t.dataset;
  if (d.responde) {
    if (!confirmado(t, d.responde === 'si' ? 'Tocar otra vez para aceptar' : 'Tocar otra vez para confirmar')) return;
    const [, clase, codigo] = rutaPublica();
    t.disabled = true;
    return pedir('/rest/v1/rpc/cotizacion_responder_publica', { metodo: 'POST', cuerpo: { p_codigo: codigo, p_acepta: d.responde === 'si' } }).then(() => publica(clase, codigo), (e) => publica(clase, codigo, e.message));
  }
  if (!D) return;
  if (d.rapida) { const a = $('form[data-f=responder] textarea'), p = D.plantillas.find((x) => x.id === d.rapida); if (a && p) { a.value = p.texto.replaceAll('{nombre}', primer(cliente(a.form.dataset.c)?.nombre)); a.focus(); } return; }
  if (d.mp) return hacer(() => funcionPagos({ accion: 'crear', liga_id: d.mp }), 'Liga de Mercado Pago lista.', t);
  if (d.ligaSaldo) return confirmado(t, 'Tocar otra vez para crear la liga') && crearLiga(d.ligaSaldo, saldoDe(d.ligaSaldo), D.config.crm_pago_proveedor || 'simulado', t);
  if (d.ligaCancela) return confirmado(t, '¿Cancelar? Tocar otra vez') && hacer(() => cambia('ligas_pago', `id=eq.${d.ligaCancela}`, { estado: 'cancelada' }), 'Liga cancelada.', t);
  if (d.ligaSimula) return confirmado(t, 'Tocar otra vez para simular') && hacer(() => rest('rpc/crm_pago_simulado', { metodo: 'POST', cuerpo: { p_liga: d.ligaSimula } }), 'Pago simulado: saldo actualizado.', t);
  if (d.plantillaBorra) return confirmado(t, '¿Eliminar? Tocar otra vez') && hacer(() => cambia('crm_plantillas', `id=eq.${d.plantillaBorra}`, { borrado: true }), 'Eliminada.', t);
  if (d.vista !== undefined) {
    const l = vistasGuardadas();
    if (d.vista === 'guardar') {
      const f = t.form, nombre = f.nombre.value.trim();
      if (!nombre) return avisar('Escriba un nombre para la vista.', true);
      filtroVista = { origen: f.origen.value, etiqueta: f.etiqueta.value.trim(), responsable: f.responsable.value };
      localStorage.setItem('crm-vistas', JSON.stringify([...l, { nombre, ...filtroVista }]));
    } else { const { nombre, ...resto } = l[d.vista] || {}; filtroVista = { origen: '', etiqueta: '', responsable: '', ...resto }; }
    return pintar();
  }
  if (d.vistaBorra !== undefined) { const l = vistasGuardadas(); l.splice(Number(d.vistaBorra), 1); localStorage.setItem('crm-vistas', JSON.stringify(l)); return pintar(); }
  if (d.recuerda) {
    const un = D.unidades.find((x) => x.id === d.recuerda), c = cliente(un.cliente_id);
    if (c.baja) return avisar('Pidió la BAJA: no le escriba.', true);
    if (porEnviar().some((a) => a.unidad_id === un.id && /recordamos/.test(a.texto))) return avisar('Ya hay un recordatorio en la cola.', true);
    const texto = d.clase === 'cita' ? `${primer(c.nombre)}, le recordamos que tenemos agendada la recepción de su pieza (folio ${un.folio}) para el ${fechaLarga(d.dia)}.` : `${primer(c.nombre)}, le recordamos que la entrega estimada de su pieza (folio ${un.folio}) es el ${fechaLarga(d.dia)}.`;
    return hacer(() => alta('actividades', { cliente_id: c.id, unidad_id: un.id, tipo: 'aviso', texto, vence: hoy() }), 'Recordatorio en «Avisos por enviar».', t);
  }
  if (d.fusiona) return confirmado(t, 'Tocar otra vez para unir') && hacer(() => rest('rpc/crm_fusionar', { metodo: 'POST', cuerpo: { p_queda: d.queda, p_quita: d.fusiona } }), 'Fichas unidas, con todo su historial.', t);
  if (t.id === 'encolar') {
    const p = D.plantillas.find((x) => x.id === segmento.plantilla && x.estado === 'aprobada'), si = conPermiso();
    if (!p || !si.length || !confirmado(t, `Tocar otra vez: ${si.length} mensajes a la cola`)) return;
    return hacer(async () => { for (const c of si) await alta('actividades', { cliente_id: c.id, tipo: 'aviso', texto: p.texto.replaceAll('{nombre}', primer(c.nombre)), vence: hoy() }); }, `${si.length} en la cola. Envíelos desde «Hoy».`, t);
  }
  if (t.id === 'importar-no') { porImportar = null; return pintar(); }
  if (t.id === 'importar-si') {
    const filas = porImportar.filter((x) => !x.motivo);
    return hacer(async () => {
      for (const x of filas) await alta('clientes', { nombre: x.nombre.slice(0, 80), telefono: x.telefono || null, correo: x.correo || null, origen: (x.origen || 'local').toLowerCase(), campana: x.campana || null, etiquetas: String(x.etiquetas || '').split('/').map((e) => e.trim()).filter(Boolean) });
      porImportar = null;
    }, `Se agregaron ${filas.length}.`, t);
  }
});
document.addEventListener('change', (ev) => {
  if (ev.target.id !== 'csv' || !ev.target.files[0]) return;
  ev.target.files[0].text().then((t) => { porImportar = leerContactos(t); pintar(); });
});
// Menciones: «@nombre» en una nota le deja un aviso a esa persona del equipo.
async function avisarMenciones(clienteId, texto) {
  const b = CRM.reglas.sinAcentos(texto);
  for (const p of D.equipo) {
    const alias = CRM.reglas.sinAcentos(p.nombre).split(' ')[0];
    if (p.id !== yo.id && alias && b.includes('@' + alias)) await alta('actividades', { cliente_id: clienteId, para: p.id, tipo: 'mencion', texto: `${yo.nombre || 'Alguien'}: ${texto.slice(0, 200)}`, vence: hoy() });
  }
}

// Demostración del CRM (bolsas). Todo es inventado y vive solo en este navegador: no envía mensajes ni cobra.
// Este archivo solo dibuja pantallas; las reglas viven en reglas.js y lo que sale pasa por agente.js.
'use strict';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const dinero = (n) => Number(n || 0).toLocaleString('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 });
const app = $('#app');
const { reglas: R, reloj: T, datos: Dt, motor: M } = CRM;
const { ETAPAS, COLOR_ETAPA, E, ESTATUS } = Dt;
const COLORES = ['#7a1f2b', '#1a1614', '#556b2f', '#a9764a', '#1f3a5f', '#5b3a29'];
const artesanas = () => ['Sin asignar', ...D.ajustes.artesanas];
const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

let D;
function cargar(texto) { try { const x = JSON.parse(texto); return x?.version === Dt.VERSION ? x : null; } catch { return null; } }
D = cargar(localStorage.getItem('demo-crm')) || Dt.inicial(Date.now());
const guardar = () => { try { localStorage.setItem('demo-crm', JSON.stringify(D)); } catch { /* sin espacio */ } };
const listo = () => { guardar(); pintar(); };
const op = (id) => M.oportunidad(D, id);
const ahora = () => T.ahora(D);
const etiqueta = (i) => `<span class="etiqueta-est" style="--c:${COLOR_ETAPA[i]}">${ETAPAS[i]}</span>`;
const vivos = () => D.clientes.filter((c) => !op(c.id).perdido);
const piezaDe = (c) => { const o = op(c.id); return o.unidad_id ? M.unidad(D, o.unidad_id) : null; };
const tareasAbiertas = () => D.tareas.filter((t) => !t.hecha);
const avisar = (t) => {
  const d = document.createElement('div');
  d.className = 'alerta aviso-demo';
  d.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:110px;z-index:50;max-width:90%;box-shadow:0 8px 24px rgba(0,0,0,.2)';
  d.textContent = t;
  $$('.aviso-demo').forEach((x) => x.remove());
  document.body.append(d);
  setTimeout(() => d.remove(), 3200);
};
const resultado = (como, ok) => avisar(como === 'libre' ? ok : como === 'plantilla' ? `${ok} Fuera de 24 horas: salió como plantilla aprobada.` : como === 'tarea' ? 'No salió solo: quedó como tarea para el equipo.' : 'No se puede enviar por las reglas. Mira «Reloj y envíos».');

// ---------- conversación ----------
function mensajeCliente(id, texto) {
  M.llega(D, id, texto);
  listo();
  setTimeout(() => { if (!M.cliente(D, id)) return; M.contestar(D, id, texto); listo(); }, 700);
}
function simularNuevo() {
  const id = 'n' + Date.now();
  D.clientes.push({ id, nombre: 'Daniela Ríos', tel: '', fotos: 0, canal: 'Instagram', consentimiento: false, baja: false, persona: false, recordatorios: [], tareaSeguimiento: false });
  D.oportunidades.push({ id: 'o' + id, cliente_id: id, etapa: E.nuevo, pieza: '', dano: '', servicios: [], total: 0, envio: false, perdido: '', unidad_id: null });
  M.anota(D, id, 'Llegó por un anuncio de Instagram');
  location.hash = '#/bandeja/' + id;
  ['Hola, vi su anuncio. Se le descosió una esquina a mi bolsa', 'Es una Gucci Marmont', '📷 Foto de la esquina'].forEach((t, i) => setTimeout(() => M.cliente(D, id) && mensajeCliente(id, t), 600 + i * 2400));
}

// ---------- vistas ----------
const fila = (c, extra) => `<a class="opcion" href="#/cliente/${c.id}"><span><b>${esc(c.nombre)}</b><br><span class="tenue chica">${esc(extra ?? (op(c.id).pieza || 'Sin datos todavía'))}</span></span>${etiqueta(op(c.id).etapa)}</a>`;
function ventanaTexto(c) {
  const ultimo = M.ultimoDelCliente(D, c.id);
  if (!ultimo) return 'Todavía no ha escrito: no se le puede escribir primero.';
  const resta = ultimo + R.VENTANA - ahora();
  if (resta > 0) return `🕒 Ventana de 24 horas abierta: quedan ${Math.ceil(resta / T.HORA)} h.`;
  return '🕒 Ventana de 24 horas cerrada. ' + (c.canal === 'WhatsApp' ? (c.consentimiento ? 'Solo plantillas aprobadas.' : 'Sin permiso para plantillas.') : `En ${c.canal} no sale nada automático; una persona puede responder hasta 7 días, sin promociones.`);
}
function bandeja(id) {
  const ultimoMsg = (c) => M.chat(D, c.id).at(-1);
  const con = D.clientes.filter((c) => ultimoMsg(c) || c.id === id).sort((a, b) => (ultimoMsg(b)?.en || ahora()) - (ultimoMsg(a)?.en || ahora()));
  const elegido = M.cliente(D, id);
  const c = elegido || (window.innerWidth > 800 ? con[0] : null);
  const quien = { cliente: c?.nombre, ia: 'IA (simulada)', persona: 'Equipo' };
  return `<div class="entre"><h1>Bandeja</h1><button type="button" class="boton chico primario" data-simular>Simular cliente nuevo</button></div>
    <div class="chats separa ${elegido ? 'abierto' : ''}">
      <div class="lista-chats">${con.map((x) => `<a href="#/bandeja/${x.id}" class="${x.id === c?.id ? 'activo' : ''}"><div class="entre"><b>${esc(x.nombre)}</b><span class="canal">${x.canal}</span></div><div class="ultimo">${esc(ultimoMsg(x)?.texto || '')}</div>${x.persona ? '<span class="pastilla pend">Atiende una persona</span>' : ''}</a>`).join('')}</div>
      <section class="panel panel-charla">${c ? `
        <div class="entre"><div><a href="#/bandeja" class="tenue chica">← Conversaciones</a><h2>${esc(c.nombre)}</h2></div><a class="boton chico" href="#/cliente/${c.id}">Ver ficha</a></div>
        <div class="charla">${M.chat(D, c.id).map((m) => `<div class="msg ${m.de}">${m.de === 'nota' ? '' : `<small>${esc(quien[m.de])}${m.como === 'plantilla' ? ' · plantilla' : ''} · ${T.hace(m.en, ahora())}</small>`}${esc(m.texto)}</div>`).join('') || '<p class="tenue">Esperando el primer mensaje…</p>'}</div>
        <p class="tenue chica">${esc(ventanaTexto(c))}${c.baja ? ' <b>Pidió la baja.</b>' : ''}</p>
        <p class="tenue chica">${c.persona ? '<b>Atiende una persona.</b> La IA no responde.' : 'La IA responde sola. Si tomas la conversación, la IA deja de responder.'} <button type="button" class="boton chico" data-control="${c.id}">${c.persona ? 'Devolver a la IA' : 'Tomar conversación'}</button></p>
        ${c.persona ? `<form class="escribir" data-responder="${c.id}"><input name="t" placeholder="Responder como el equipo" autocomplete="off"><button class="boton primario">Enviar</button></form>` : ''}
        <form class="escribir" data-cliente="${c.id}"><input name="t" placeholder="Probar: escribir como el cliente" autocomplete="off"><button class="boton">Enviar</button></form>
        <div class="sugerencias">${[...(piezaDe(c) ? ['¿Cómo va mi bolsa?'] : []), ...(M.vigente(D, M.cotizacionDe(D, c.id)) ? ['Acepto'] : []), 'Se le gastaron las asas', '📷 Foto', 'Sí', 'Todavía no', '55 1234 5678', 'El sábado a las 11', '¿Cuánto cuesta?', '¿Eres un bot?', '¿Arreglan el forro?', 'Estoy muy molesta', '¿Es original?', 'BAJA'].map((s) => `<button type="button" class="chip" data-sug="${esc(s)}" data-id="${c.id}">${esc(s)}</button>`).join('')}</div>` : '<p class="tenue">Elige una conversación.</p>'}
      </section></div>`;
}
function embudo() {
  return `<h1>Embudo de ventas</h1><p class="tenue">Toca una tarjeta para abrir la ficha.</p>
    <div class="tablero separa">${ETAPAS.map((n, i) => {
    const l = vivos().filter((c) => op(c.id).etapa === i);
    return `<section class="columna ${l.length ? '' : 'sin-piezas'}" style="--c:${COLOR_ETAPA[i]}"><header>${n}<span class="cuenta">${l.length}</span></header>${l.map((c) => `<button type="button" class="tarjeta-lead" data-ir="#/cliente/${c.id}"><b>${esc(c.nombre)}</b><div class="chica">${esc(op(c.id).pieza || 'Sin datos')}</div><div class="tenue chica">${c.canal}${op(c.id).total ? ' · ' + dinero(op(c.id).total) : ''}</div></button>`).join('') || '<div class="vacia">—</div>'}</section>`;
  }).join('')}</div>`;
}
const textoAnticipo = (total) => { const a = R.anticipoDe(total, D.ajustes.anticipo); return a === null ? 'por definir' : dinero(a); };
const fecha = (t) => new Date(t).toLocaleDateString('es-MX', { day: 'numeric', month: 'long' });
function cotizacion(id) {
  const o = op(id), q = M.cotizacionDe(D, id), vig = M.vigente(D, q);
  const estado = !q ? '' : q.estado === 'vencida' ? `<p class="alerta">La cotización de ${dinero(q.total)} venció el ${fecha(q.vence_en)}.</p>`
    : q.estado === 'enviada' ? `<p>Enviada: <b>${dinero(q.total)}</b>, vigente hasta el <b>${fecha(q.vence_en)}</b>.</p>` : '';
  return `<section class="panel"><h2>Cotización (la envía una persona)</h2>${estado}
    ${D.catalogo.map((s) => `<label class="opcion"><span><input type="checkbox" data-serv="${esc(s.nombre)}" ${o.servicios.includes(s.nombre) ? 'checked' : ''}> ${esc(s.nombre)}</span><b>desde ${dinero(s.desde)}</b></label>`).join('')}
    <label class="separa">Precio real<input inputmode="numeric" data-total value="${o.total || ''}" placeholder="0"></label>
    <label>Tiempo estimado (días)<input type="number" min="1" id="c-dias" value="${q?.dias_trabajo || ''}"></label>
    <label>Vigencia (días)<input type="number" min="1" id="c-vigencia" value="${D.ajustes.vigencia_dias}"></label>
    <p>Anticipo: <b id="c-anticipo">${textoAnticipo(o.total)}</b></p>
    <div class="fila"><button type="button" class="boton primario" data-accion="cotizar">${q ? 'Enviar de nuevo' : 'Enviar cotización'}</button>
    ${vig ? '<button type="button" class="boton verde" data-accion="aceptar">El cliente acepta (simulado)</button>' : ''}
    ${q && ['enviada', 'vencida'].includes(q.estado) ? '<button type="button" class="boton" data-accion="extender">Extender vigencia</button>' : ''}</div>
    <div class="fila separa"><select id="c-motivo">${['precio', 'tiempo', 'lo pensará', 'otro'].map((m) => `<option>${m}</option>`).join('')}</select><button type="button" class="boton peligro" data-accion="perder">No compró</button></div></section>`;
}
const FORMAS = ['Efectivo', 'Transferencia', 'Tarjeta'];
const opcionesForma = '<option value="">— Forma de pago —</option>' + FORMAS.map((f) => `<option>${f}</option>`).join('');
const fotosCampo = (id, texto) => `<label>${texto} (simuladas)<input type="number" min="0" max="20" id="${id}" placeholder="0"></label>`;
const boton = (accion, u, texto, clase = 'primario') => `<button type="button" class="boton ${clase}" data-u="${u.id}" data-hacer="${accion}">${texto}</button>`;
// Todo lo de una pieza: lo que se hace según su estatus, el cobro y sus fotos (un folio, un solo cobro).
function tarjetaPieza(u) {
  const e = Dt.estatusDe(u), cb = M.cobroDe(D, u.id), saldo = M.saldoDe(cb), g = M.garantiaDe(D, u.id);
  const pago = !puedo('dinero') ? '' : `<div><dt>Precio</dt><dd>${dinero(cb.precio)}</dd></div>
    <div><dt>Anticipo</dt><dd>${cb.anticipo ? `${dinero(cb.anticipo)} · ${esc(cb.forma_pago)}${cb.comprobante ? ' · ' + esc(cb.comprobante) : ''}` : 'Sin anticipo'}</dd></div>
    <div><dt>Saldo</dt><dd>${saldo ? dinero(saldo) : cb.liquidado ? `Liquidado${cb.forma_liquidacion ? ' · ' + esc(cb.forma_liquidacion) : ''}${cb.comprobante_liquidacion ? ' · ' + esc(cb.comprobante_liquidacion) : ''}` : dinero(0)}</dd></div>`;
  let hacer = '';
  const permiso = { por_ingresar: 'recibir', lista: 'entregar', entregada: 'garantia' }[e.tipo] || (e.tipo === 'garantia' ? (M.garantiaPendiente(D, u) ? 'decidir' : 'asignar') : null);
  if (permiso && !puedo(permiso)) hacer = permiso === 'decidir' ? '<p class="tenue">Esperando la decisión del administrador.</p>' : '';
  else if (e.tipo === 'por_ingresar') {
    const sugerido = R.anticipoDe(cb.precio, D.ajustes.anticipo);
    hacer = `<h3>Recepción: registrar ingreso</h3>${fotosCampo('f-ing-' + u.id, 'Fotos de cómo llega')}
      <label>Anticipo recibido (si hubo)<input inputmode="numeric" id="ant-${u.id}" value="${sugerido ?? ''}" placeholder="0"></label>
      <label>Forma de pago<select id="forma-${u.id}">${opcionesForma}</select></label><label>Comprobante (referencia)<input id="comp-${u.id}"></label>
      ${boton('recibir', u, 'Ya llegó la pieza')}`;
  } else if (e.tipo === 'lista') {
    hacer = `<h3>Entrega</h3>${M.cliente(D, u.cliente_id).entrega ? `<p>El cliente dijo: «${esc(M.cliente(D, u.cliente_id).entrega)}»</p>` : ''}${fotosCampo('f-ent-' + u.id, 'Fotos de cómo sale')}
      ${saldo ? `<label class="check"><input type="checkbox" id="consaldo-${u.id}"> Entregar con saldo pendiente</label>` : ''}${boton('entregar', u, 'Registrar entrega')}`;
  } else if (e.tipo === 'entregada') {
    hacer = `<h3>¿Regresó por garantía?</h3><label>Motivo<textarea id="mot-${u.id}" rows="2"></textarea></label>${fotosCampo('f-gar-' + u.id, 'Fotos de cómo regresa')}${boton('garantia', u, 'Registrar garantía', 'peligro')}`;
  } else if (e.tipo === 'garantia') {
    hacer = M.garantiaPendiente(D, u)
      ? `<h3>¿La garantía cubre? (decide el administrador)</h3><label>Nota o motivo<textarea id="nota-${u.id}" rows="2"></textarea></label><div class="fila">${boton('cubre', u, 'Sí cubre', 'verde')}${boton('nocubre', u, 'No cubre', 'peligro')}</div>`
      : `<h3>Asignar la garantía</h3><label>Técnico/a<select id="art-${u.id}">${D.ajustes.artesanas.map((a) => `<option ${a === u.asignado_a ? 'selected' : ''}>${a}</option>`).join('')}</select></label>${boton('asignar', u, 'Asignar (sin costo)')}`;
  } else hacer = '<a class="boton" href="#/taller">Ver en el taller</a>';
  const cobrar = saldo && e.tipo !== 'por_ingresar' && puedo('cobrar') ? `<h3>Liquidar saldo</h3><label>Forma de pago<select id="lforma-${u.id}">${opcionesForma}</select></label><label>Comprobante (referencia)<input id="lcomp-${u.id}"></label>${boton('liquidar', u, `Registrar pago de ${dinero(saldo)}`, 'verde')}` : '';
  return `<section class="panel tarjeta-pieza"><h2>Folio <span class="mono">${u.folio}</span> · ${esc(u.marca_modelo)}</h2>
    <p><span class="etiqueta-est" style="--c:${e.color}">${e.nombre}</span>${u.fecha_promesa && ['inicio', 'proceso', 'bunker'].includes(e.tipo) ? ` <span class="tenue chica">Entrega estimada: ${fecha(u.fecha_promesa)}</span>` : ''}</p>
    <dl class="datos">${pago}<div><dt>Fotos</dt><dd>${u.fotos_ingreso || 0} de ingreso · ${u.fotos_entrega || 0} de entrega</dd></div></dl>
    ${g ? `<p class="alerta">Garantía del ${fecha(g.en)}: ${esc(g.motivo)} · ${g.fotos} fotos · ${g.cubre === null ? 'por decidir' : g.cubre ? 'cubierta' : 'no cubierta'}${g.nota ? ` («${esc(g.nota)}»)` : ''}</p>` : ''}
    ${hacer}${cobrar}</section>`;
}
function hacerConPieza(accion, unidadId) {
  const v = (p) => $(`#${p}-${unidadId}`)?.value ?? '';
  const r = accion === 'recibir' ? M.recibir(D, unidadId, { fotos: Number(v('f-ing')), anticipo: Number(v('ant').replace(/[$,\s]/g, '')), forma: v('forma'), comprobante: v('comp').trim() })
    : accion === 'liquidar' ? M.liquidar(D, unidadId, { forma: v('lforma'), comprobante: v('lcomp').trim() })
      : accion === 'entregar' ? M.entregar(D, unidadId, { fotos: Number(v('f-ent')), conSaldo: !!$(`#consaldo-${unidadId}`)?.checked })
        : accion === 'garantia' ? M.registrarGarantia(D, unidadId, { motivo: v('mot'), fotos: Number(v('f-gar')) })
          : accion === 'asignar' ? M.asignarGarantia(D, unidadId, v('art'))
            : M.decidirGarantia(D, unidadId, accion === 'cubre', v('nota'));
  if (!r.ok) return avisar(r.error);
  listo();
  avisar({ recibir: 'Pieza recibida.', liquidar: 'Saldo liquidado.', entregar: 'Entrega registrada.', garantia: 'Garantía registrada.', asignar: 'Garantía asignada.', cubre: 'Garantía cubierta.', nocubre: 'Regresó a Entregada. Alguien del equipo lo explica.' }[accion]);
}
function ficha(id) {
  const c = M.cliente(D, id);
  if (!c) return '<div class="panel vacio">No existe. <a href="#/embudo">Ir al embudo</a></div>';
  const o = op(id), u = piezaDe(c);
  let paso = '';
  if (!puedo('cotizar') && o.etapa <= E.cotizado) paso = '';
  else if (o.perdido) paso = `<p class="alerta">No compró: ${esc(o.perdido)}. <button type="button" class="boton chico" data-accion="reabrir">Reabrir</button></p>`;
  else if (o.etapa <= E.cotizado) paso = cotizacion(id);
  else if (D.modulos.envios && o.etapa === E.aceptado) paso = `<section class="panel"><label class="check"><input type="checkbox" data-envio ${o.envio ? 'checked' : ''}> Va por paquetería (guía simulada)</label></section>`;
  paso += D.unidades.filter((x) => x.cliente_id === id).slice().reverse().map(tarjetaPieza).join('');
  const eventos = D.eventos.filter((e) => e.cliente_id === id && (puedo('dinero') || !e.que.includes('$'))).slice().reverse();
  return `<a href="#/embudo" class="tenue">← Embudo</a>
    <div class="entre separa"><div><h1>${esc(c.nombre)}</h1><p>${etiqueta(o.etapa)} <span class="canal">${c.canal}</span></p></div>
      <div class="fila">${puedo('conversar') ? `<a class="boton" href="#/bandeja/${c.id}">Conversación</a>` : ''}${u && puedo('dinero') ? `<a class="boton primario" href="#/seguimiento/${c.id}" target="_blank">Ver como el cliente</a>` : ''}</div></div>
    <div class="columnas separa"><div>
      <section class="panel"><h2>Ficha</h2><dl class="datos">
        <div><dt>Teléfono</dt><dd>${esc(c.tel || 'Por preguntar')}</dd></div><div><dt>Permiso para plantillas</dt><dd>${c.baja ? 'Pidió la baja' : c.consentimiento ? 'Sí (ejemplo)' : 'No'}</dd></div><div><dt>Pieza</dt><dd>${esc(o.pieza || 'Por preguntar')}</dd></div>
        <div><dt>Qué necesita</dt><dd>${esc(o.dano || 'Por preguntar')}</dd></div>${u ? `<div><dt>Folio del taller</dt><dd class="mono">${u.folio}</dd></div>` : ''}
        ${o.total && puedo('dinero') ? `<div><dt>Venta</dt><dd>${dinero(o.total)}</dd></div>` : ''}${o.envio ? '<div><dt>Entrega</dt><dd>Por paquetería</dd></div>' : ''}</dl></section>
      ${o.paquete && puedo('cotizar') ? `<section class="panel"><h2>Paquete para cotizar</h2><p>${esc(o.paquete)}</p></section>` : ''}
      ${paso}${extrasCliente(c)}</div>
      <div><section class="panel"><h2>Historia del cliente</h2><ol class="linea-tiempo">${eventos.map((e) => `<li><div class="que">${esc(e.que)}</div><div class="cuando">${T.hace(e.en, ahora())}</div></li>`).join('')}</ol></section></div></div>`;
}
function meta() {
  const q = R.calidad(D.envios, ahora());
  const planes = vivos().map((c) => [c, M.planDe(D, c)]).filter(([, p]) => p.accion !== 'nada' && p.cuando);
  const nombres = { recordatorio: 'Recordatorio', plantilla: 'Plantilla', tarea: 'Tarea para el equipo' };
  return `<h1>Reloj y envíos</h1><p class="tenue">Simulación: adelanta el reloj para probar la ventana de 24 horas sin esperar días.</p>
    <section class="panel separa"><h2>${T.texto(ahora())}</h2>
      <div class="fila">${[[1, '+1 hora'], [12, '+12 horas'], [24, '+1 día'], [72, '+3 días']].map(([h, t]) => `<button type="button" class="boton" data-reloj="${h}">${t}</button>`).join('')}</div>
      <p class="separa">Calificación de calidad (simulada): <b style="color:${q.color}">${q.nivel}</b> <span class="tenue chica">· ${q.bajas} bajas en 7 días</span></p></section>
    <section class="panel separa"><h2>Próximos seguimientos</h2>${planes.map(([c, p]) => fila(c, `${nombres[p.accion]} · ${T.texto(p.cuando)}`)).join('') || '<p class="tenue">Nadie pendiente de seguimiento.</p>'}</section>
    <section class="panel separa"><h2>Tareas del equipo</h2>${listaTareas(O.tareasDe(D, 'Administrador'))}</section>
    <section class="panel separa"><h2>Registro de envíos</h2>${D.envios.slice(-40).reverse().map((e) => `<div class="opcion"><span><b>${esc(M.cliente(D, e.cliente_id)?.nombre)}</b> <span class="canal">${e.canal}</span><br><span class="chica">${esc(e.texto)}</span><br><span class="tenue chica">${esc(e.motivo)} · ${T.texto(e.en)}</span></span><span class="pastilla ${['libre', 'plantilla'].includes(e.clase) ? 'si' : 'pend'}">${esc(e.clase)}</span></div>`).join('') || '<p class="tenue">Todavía no se ha enviado nada.</p>'}</section>`;
}
// ---------- clientes y taller (la parte del ERP: el mismo cliente, sin capturar dos veces) ----------
function accionTaller(u, e) {
  const enFicha = { por_ingresar: ['recibir', 'Registrar ingreso'], lista: ['entregar', 'Registrar entrega'], garantia: ['asignar', 'Atender garantía'] }[e.tipo];
  if (enFicha) return puedo(enFicha[0]) ? `<a class="boton chico primario" href="#/cliente/${u.cliente_id}">${enFicha[1]}</a>` : '';
  if (e.tipo === 'entregada') return '<span class="pastilla si">✓ Entregada</span>';
  return O.puedeAvanzar(D, rolActual(), u) ? `<button type="button" class="boton chico primario" data-avanza="${u.id}">Pasar a ${M.siguienteEstatus(u).nombre}</button>` : '';
}
function taller() {
  return `<h1>Taller de prueba</h1><p class="tenue">Las piezas que nacen de una venta. Al avanzar el estatus, el cliente recibe el aviso si las reglas lo permiten.</p>
    <div class="tablero separa">${ESTATUS.map((e) => {
    const l = O.misPiezas(D, rolActual()).filter((u) => u.estatus_id === e.id);
    if (e.tipo === 'garantia' && !l.length) return '';
    return `<section class="columna ${l.length ? '' : 'sin-piezas'}" style="--c:${e.color}"><header>${e.nombre}<span class="cuenta">${l.length}</span></header>${l.map((u) => { return `<div class="tarjeta-lead">${puedo('cliente') ? `<a href="#/cliente/${u.cliente_id}">` : '<span>'}<b class="mono">${u.folio}</b> · ${esc(u.marca_modelo)}${puedo('cliente') ? '</a>' : '</span>'}<div class="tenue chica">${puedo('cliente') ? esc(M.cliente(D, u.cliente_id)?.nombre) + ' · ' : ''}${esc(u.trabajo)}</div>
      ${puedo('asignar') ? `<label class="chica">Técnico/a<select data-artesana="${u.id}">${artesanas().map((a) => `<option ${a === (u.asignado_a || 'Sin asignar') ? 'selected' : ''}>${a}</option>`).join('')}</select></label>` : `<div class="chica">Técnico/a: ${esc(u.asignado_a || 'sin asignar')}</div>`}
      ${accionTaller(u, e)}</div>`; }).join('') || '<div class="vacia">—</div>'}</section>`;
  }).join('')}</div>`;
}

// ---------- seguimiento: lo que ve el cliente con su enlace privado (sin nombres del equipo ni notas internas) ----------
function seguimiento(id) {
  const c = M.cliente(D, id), u = c && piezaDe(c);
  if (!u) return '<div class="panel vacio">Este enlace ya no está disponible.</div>';
  const pasos = ESTATUS.filter((e) => e.tipo !== 'garantia'), e = Dt.estatusDe(u), i = pasos.findIndex((x) => x.id === e.id), o = op(id);
  const cobro = D.cobros.find((x) => x.unidad_id === u.id);
  return `<section class="portada"><div class="portada-cab"><div><div class="portada-saludo">Hola, ${esc(c.nombre.split(' ')[0])}</div><h1>${esc(e.nombre)}</h1></div></div>
      <p>${esc(u.marca_modelo)} · folio <span class="mono">${u.folio}</span></p></section>
    <section class="panel separa"><h2>Avance de tu pieza</h2><ol class="linea-tiempo">${pasos.map((x, n) => `<li class="${n <= i ? 'hecho' : 'falta'}"><div class="que">${n <= i ? '✓ ' : ''}${x.nombre}</div></li>`).join('')}</ol></section>
    <section class="panel separa"><h2>Entrega y pago</h2><dl class="datos">
      <div><dt>Entrega</dt><dd>${o.envio ? 'Por paquetería' : 'En el local'}</dd></div><div><dt>Saldo pendiente</dt><dd>${dinero(M.saldoDe(cobro))}</dd></div></dl></section>
    <section class="panel separa"><h2>Fotos</h2><p class="tenue">Aquí aparecen las fotos que el taller decida compartir.</p></section>
    <p class="tenue chica separa">Enlace privado y solo de tu pieza · ${esc(D.negocio)}</p>`;
}

// ---------- menú y rutas ----------
const ICONOS = {
  inicio: '<path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z"/>',
  bandeja: '<path d="M4 5h16v11H9l-5 4z"/>', embudo: '<path d="M4 5h16l-6 7v7l-4-2v-5z"/>',
  taller: '<path d="M5 8.5h14l-1.1 11.6a1 1 0 0 1-1 .9H7.1a1 1 0 0 1-1-.9z"/><path d="M9 8.5V7a3 3 0 0 1 6 0v1.5"/>',
  nueva: '<path d="M12 5v14M5 12h14"/>',
};
const icono = (n) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICONOS[n]}</svg>`;
const ITEMS = [['#/', 'inicio', 'Inicio'], ['#/bandeja', 'bandeja', 'Bandeja'], ['#/embudo', 'embudo', 'Embudo'], ['#/clientes', 'clientes', 'Clientes'], ['#/taller', 'taller', 'Taller'], ['#/auto', 'auto', 'Automatización'], ['#/reportes', 'reportes', 'Reportes'], ['#/meta', 'meta', 'Reloj y envíos'], ['#/ajustes', 'ajustes', 'Ajustes']];
// En el celular caben cuatro pestañas y el botón central; lo demás se abre desde Inicio.
const EN_CELULAR = ['inicio', 'bandeja', 'embudo', 'taller'];
function pintar() {
  const partes = location.hash.slice(1).split('/'), id = partes[2];
  // Quien no puede ver el inicio (artesana) entra directo a sus piezas.
  const ruta = !partes[1] && !O.puedeVer(rolActual(), '') ? 'taller' : partes[1] || '';
  const activo = ruta === 'cliente' ? 'embudo' : ruta || 'inicio';
  const escribiendo = document.activeElement?.matches?.('input[name=t]') ? { forma: document.activeElement.form.dataset.cliente ? 'cliente' : 'responder', valor: document.activeElement.value } : null;
  const permitidos = ITEMS.filter(([, r]) => O.puedeVer(rolActual(), r));
  $('#menu').innerHTML = permitidos.map(([h, r, t]) => `<a href="${h}" class="${r === activo ? 'activo' : ''}">${t}</a>`).join('');
  const tab = ([h, r, t]) => `<a href="${h}" class="${r === activo ? 'activo' : ''}">${icono(r)}<span>${t}</span></a>`;
  const cel = permitidos.filter(([, r]) => EN_CELULAR.includes(r));
  $('#tabs').innerHTML = cel.slice(0, 2).map(tab).join('') + (puedo('conversar') ? `<button type="button" class="tab-nueva" data-simular aria-label="Simular cliente nuevo">${icono('nueva')}</button>` : '') + cel.slice(2).map(tab).join('');
  $('#rol').innerHTML = O.roles(D).map((r) => `<option ${r === rolActual() ? 'selected' : ''}>${r}</option>`).join('');
  $('#rol').hidden = ruta === 'seguimiento';
  $('#avisos-n').textContent = O.tareasDe(D, rolActual()).length || '';
  for (const x of $$('.icono-barra')) x.hidden = ruta === 'seguimiento';
  $('#negocio').textContent = D.negocio;
  document.documentElement.style.setProperty('--marca', D.color);
  // La pantalla del cliente va sola: sin menú ni pestañas del negocio.
  const publico = ruta === 'seguimiento';
  $('#menu').hidden = publico;
  $('#tabs').hidden = publico;
  app.innerHTML = !O.puedeVer(rolActual(), ruta) ? (O.base(rolActual()) === 'Técnico/a' ? '<div class="panel vacio">El técnico/a trabaja en el taller y no entra al CRM. <a href="../nube/index.html">Ir al taller</a></div>' : '<div class="panel vacio">Tu rol no puede ver esta pantalla. <a href="#/">Ir al inicio</a></div>')
    : { bandeja: () => bandeja(id), embudo, clientes, taller, meta, reportes, avisos, buscar: () => buscarVista(decodeURIComponent(id || '')), auto: () => CRM.editor.vista(), cliente: () => ficha(id), seguimiento: () => seguimiento(id), ajustes }[ruta]?.() ?? inicio();
  for (const charla of $$('.charla')) charla.scrollTop = charla.scrollHeight;
  if (escribiendo) { const i = $(`form[data-${escribiendo.forma}] input`); if (i) { i.value = escribiendo.valor; i.focus(); } }
}

document.addEventListener('click', (e) => {
  const t = e.target.closest('button, [data-ir]');
  if (!t) return;
  if (t.dataset.ir) return (location.hash = t.dataset.ir);
  const necesita = t.hasAttribute('data-simular') || t.dataset.sug || t.dataset.control ? 'conversar'
    : t.dataset.hacer ? { recibir: 'recibir', liquidar: 'cobrar', entregar: 'entregar', garantia: 'garantia', asignar: 'asignar', cubre: 'decidir', nocubre: 'decidir' }[t.dataset.hacer]
      : t.dataset.accion ? 'cotizar' : t.hasAttribute('data-reiniciar') ? 'ajustes' : null;
  if (necesita && !puedo(necesita)) return avisar('Tu rol no puede hacer esto.');
  if (t.hasAttribute('data-simular')) return simularNuevo();
  if (t.dataset.hacer) return hacerConPieza(t.dataset.hacer, t.dataset.u);
  if (t.dataset.reloj) { M.avanzarReloj(D, Number(t.dataset.reloj)); return listo(); }
  if (t.dataset.hecha) { D.tareas.find((x) => x.id === t.dataset.hecha).hecha = true; return listo(); }
  if (t.dataset.avanza) {
    if (!O.puedeAvanzar(D, rolActual(), M.unidad(D, t.dataset.avanza))) return avisar('Tu rol no puede mover esta pieza.');
    const antes = D.envios.length, est = M.avanzarPieza(D, t.dataset.avanza);
    listo();
    const env = D.envios[antes];
    return est && avisar(`Estatus: ${est.nombre}. ${env && ['libre', 'plantilla'].includes(env.clase) ? 'Se avisó al cliente (simulado).' : 'El aviso no salió solo: mira «Reloj y envíos».'}`);
  }
  if (t.dataset.sug) return mensajeCliente(t.dataset.id, t.dataset.sug);
  if (t.dataset.control) { const c = M.cliente(D, t.dataset.control); c.persona = !c.persona; M.anota(D, c.id, c.persona ? 'Una persona tomó la conversación' : 'La conversación regresó a la IA'); return listo(); }
  if (t.hasAttribute('data-reiniciar')) { D = Dt.inicial(Date.now()); AB = null; sucio = false; CRM.editor.reiniciar(); guardar(); location.hash = '#/'; return pintar(); }
  const accion = t.dataset.accion;
  if (!accion) return;
  const id = location.hash.split('/')[2], c = M.cliente(D, id), o = op(id);
  if (accion === 'cotizar') {
    if (!o.servicios.length || !(o.total > 0)) return avisar('Marca un servicio y escribe el precio real.');
    const como = M.cotizar(D, id, { total: o.total, servicios: o.servicios, dias_trabajo: Number($('#c-dias').value) || null, vigencia_dias: Number($('#c-vigencia').value) });
    listo(); return resultado(como, 'Cotización enviada (simulado).');
  }
  if (accion === 'aceptar') {
    M.llega(D, id, 'Sí, acepto');
    if (!M.aceptar(D, id)) { listo(); return avisar('La cotización ya venció: extiéndela primero.'); }
    listo(); return avisar(`Pieza ${piezaDe(c).folio} creada como «Por ingresar».`);
  }
  if (accion === 'extender') {
    const dias = Number($('#c-vigencia').value);
    if (!M.extender(D, id, dias)) return avisar('Escribe cuántos días.');
    listo(); return avisar(`Vigencia extendida ${dias} días.`);
  }
  if (accion === 'perder') M.rechazar(D, id, $('#c-motivo').value);
  if (accion === 'reabrir') o.perdido = '';
  listo();
});
document.addEventListener('change', (e) => {
  const t = e.target, id = location.hash.split('/')[2], d = t.dataset;
  // Sin redibujar: al escribir el precio y tocar «Enviar», el botón no debe cambiar antes de que llegue el clic.
  if (t.hasAttribute('data-total')) { op(id).total = Math.max(0, Number(t.value.replace(/[$,\s]/g, '')) || 0); return guardar(); }
  if (d.serv) {
    const o = op(id);
    o.servicios = t.checked ? [...o.servicios, d.serv] : o.servicios.filter((s) => s !== d.serv);
  } else if (!puedo(d.artesana ? 'asignar' : 'recibir')) return;
  else if (d.artesana) { const u = M.unidad(D, d.artesana); u.asignado_a = t.value === 'Sin asignar' ? null : t.value; M.anota(D, u.cliente_id, 'Asignada a ' + t.value); }
  else if (t.hasAttribute('data-envio')) op(id).envio = t.checked;
  else return;
  listo();
});
document.addEventListener('submit', (e) => {
  const f = e.target;
  if (!f.dataset.cliente && !f.dataset.responder) return;
  e.preventDefault();
  const texto = f.t.value.trim();
  if (!texto) return;
  f.t.value = '';
  if (f.dataset.cliente) return mensajeCliente(f.dataset.cliente, texto);
  const como = M.enviar(D, f.dataset.responder, texto, { quien: 'persona' });
  listo();
  if (como !== 'libre') resultado(como, 'Enviado.');
});
// La vista previa del anticipo sigue al precio mientras se escribe, sin redibujar la pantalla.
document.addEventListener('input', (e) => {
  if (e.target.hasAttribute('data-total')) $('#c-anticipo').textContent = textoAnticipo(Number(e.target.value.replace(/[$,\s]/g, '')) || 0);
});
// «Tiempo real» de la demostración: si el taller avanza en otra ventana de este navegador, se actualiza sola.
window.addEventListener('storage', (e) => { const x = e.key === 'demo-crm' && cargar(e.newValue); if (x) { D = x; pintar(); } });
window.addEventListener('hashchange', () => { window.scrollTo(0, 0); pintar(); });
pintar();

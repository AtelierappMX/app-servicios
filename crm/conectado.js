// CRM conectado a la base del taller. Usa la sesión con la que ya entraste en la app: un solo acceso, un solo
// cliente y un solo folio. Lo que cada quien puede ver o cambiar lo decide el servidor (RLS); aquí solo se ocultan
// los botones que de todos modos rechazaría. Con «#seg=código» manda a la página de estatus del cliente (../estatus/).
'use strict';
// Blindaje: igual que el taller, no se deja mostrar dentro de otra página.
if (window.top !== window.self) { try { window.top.location.replace(location.href); } catch { document.documentElement.textContent = ''; } }

const { url: SB, llave: LLAVE, app: APP } = window.TALLER_NUBE || {};
const CLAVE_SESION = String(APP || 'servicios').replace(/[^\w-]/g, '') + '-sesion';
const $ = (s, el = document) => el.querySelector(s);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const dinero = (n) => Number(n || 0).toLocaleString('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 2 });
// El día se calcula en la zona horaria del negocio (Configuración), no en la del servidor ni en hora universal.
const diaEnZona = (t) => new Intl.DateTimeFormat('en-CA', { timeZone: (typeof D !== 'undefined' && D?.config?.crm_zona) || 'America/Monterrey', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));
const hoy = (mas = 0) => diaEnZona(Date.now() + mas * 864e5);
const fecha = (iso) => (iso ? new Date((String(iso).includes('T') ? diaEnZona(iso) : String(iso).slice(0, 10)) + 'T12:00:00').toLocaleDateString('es-MX', { day: 'numeric', month: 'short' }) : '—');
const tel10 = (t) => { const d = String(t || '').replace(/\D/g, ''); return d.length >= 10 ? d.slice(-10) : ''; };
const app = $('#app');
const ETAPAS = [['nuevo', 'Nuevo'], ['calificado', 'Calificado'], ['por_cotizar', 'Por cotizar'], ['cotizado', 'Cotizado'], ['aceptado', 'Aceptado'], ['en_taller', 'En taller'], ['entregado', 'Entregado'], ['postventa', 'Postventa']];
const ROLES = { admin: 'Administrador', ventas: 'Ventas / especialista', lector: 'Recepción' };
const FORMAS = ['Efectivo', 'Transferencia', 'Tarjeta'];
const CERRADAS = ['entregado', 'postventa'];

let sesion = null, yo = null, D = null, filtro = '', crmApagado = false, sinPiezas = false; // sinPiezas: una tienda; no ve lo que es solo de taller
const vende = () => ['admin', 'ventas'].includes(yo?.rol);
const cobra = () => ['admin', 'lector'].includes(yo?.rol);

const avisar = (t, mal = false) => {
  document.querySelectorAll('.aviso-demo').forEach((x) => x.remove());
  const d = document.createElement('div');
  d.className = 'alerta aviso-demo' + (mal ? ' roja' : '');
  d.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:24px;z-index:200;max-width:90%;box-shadow:0 8px 24px rgba(0,0,0,.2)';
  d.textContent = t;
  document.body.append(d);
  setTimeout(() => d.remove(), 4000);
};

// ---------- conexión ----------
async function pedir(ruta, { metodo = 'GET', cuerpo, token, prefer } = {}) {
  let r;
  try {
    r = await fetch(SB + ruta, {
      method: metodo,
      headers: { apikey: LLAVE, 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(prefer ? { Prefer: prefer } : {}) },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(20_000),
    });
  } catch { throw new Error('No hay conexión. El CRM necesita internet.'); }
  const texto = await r.text();
  const datos = texto ? JSON.parse(texto) : null;
  if (!r.ok) {
    const e = new Error(/row-level security|permission denied/i.test(datos?.message || '') ? 'Tu usuario no tiene permiso para eso.' : datos?.message || datos?.msg || `No se pudo (${r.status}).`);
    e.status = r.status;
    throw e;
  }
  return datos;
}
const leerSesion = () => { try { return JSON.parse(localStorage.getItem(CLAVE_SESION)); } catch { return null; } };
let renovando = null;
async function token() {
  // La app del taller puede haber renovado la sesión en otra pestaña: siempre se lee la guardada.
  sesion = leerSesion();
  if (!sesion) throw Object.assign(new Error('Sin sesión'), { status: 401 });
  if (sesion.expires_at - 60 > Date.now() / 1000) return sesion.access_token;
  renovando ||= pedir('/auth/v1/token?grant_type=refresh_token', { metodo: 'POST', cuerpo: { refresh_token: sesion.refresh_token } })
    .then((s) => {
      sesion = { access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at || Math.floor(Date.now() / 1000) + Number(s.expires_in || 3600), user: s.user || sesion.user };
      localStorage.setItem(CLAVE_SESION, JSON.stringify(sesion));
    })
    .catch((e) => { throw Object.assign(e, { status: e.status ? 401 : undefined }); })
    .finally(() => { renovando = null; });
  await renovando;
  return sesion.access_token;
}
const rest = async (ruta, opciones = {}) => pedir('/rest/v1/' + ruta, { ...opciones, token: await token() });
const alta = async (tabla, fila) => (await rest(tabla, { metodo: 'POST', cuerpo: fila, prefer: 'return=representation' }))[0];
const cambia = async (tabla, filtroRuta, cambios) => {
  const r = await rest(`${tabla}?${filtroRuta}`, { metodo: 'PATCH', cuerpo: cambios, prefer: 'return=representation' });
  if (!r?.length) throw new Error('Tu usuario no tiene permiso para eso.');
  return r;
};
const quienSoy = () => { try { return JSON.parse(atob(sesion.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub; } catch { return sesion.user?.id; } };

async function cargar() {
  await token();
  const id = sesion.user?.id || quienSoy();
  [yo] = await rest(`perfiles?select=id,nombre,correo,rol,activo&id=eq.${encodeURIComponent(id)}`);
  if (!yo?.activo || !ROLES[yo.rol]) { D = null; return; }
  // Con dos pasos activados en la cuenta, el servidor no entrega nada hasta escribir el código (se pide en el taller).
  if ((await rest('rpc/mi_rol', { metodo: 'POST', cuerpo: {} })) === null) { D = null; return; }
  const apagados = (await rest('taller_modulos?select=modulo&prendido=eq.false&modulo=in.(crm,piezas)').catch(() => [])).map((m) => m.modulo);
  crmApagado = apagados.includes('crm'); sinPiezas = apagados.includes('piezas');
  document.body.classList.toggle('sin-piezas', sinPiezas); // esconde lo marcado con data-piezas (atelier.css)
  $('#volver').textContent = sinPiezas ? '← Tienda' : '← Taller';
  if (crmApagado) { D = null; return; }
  // El servidor manda como máximo 1000 filas por petición: se piden por páginas hasta tenerlas todas.
  const t = async (ruta) => {
    if (/[?&]limit=/.test(ruta)) return rest(ruta);
    const todo = [];
    for (let desde = 0; ; desde += 1000) {
      const filas = await rest(`${ruta}&limit=1000&offset=${desde}`);
      todo.push(...filas);
      if (filas.length < 1000) return todo;
    }
  };
  const vivas = 'borrado=eq.false';
  const [clientes, unidades, cobros, estatus, oportunidades, cotizaciones, actividades, pagos, enlaces, config, historial, catalogo, mensajes, flujoFilas, conocimiento, dudas, bitacora, iaUso, ligas, plantillas, equipo] = await Promise.all([
    t(`clientes?select=*&${vivas}&order=nombre,id`), t(`unidades?select=id,folio,cliente_id,tipo,marca,modelo,estatus_id,fecha_promesa,trabajo&${vivas}&order=id`),
    t(`cobros?select=unidad_id,precio,anticipo,liquidado&${vivas}&order=unidad_id`), t('estatus?select=id,nombre,color,tipo&order=id'), t(`oportunidades?select=*&${vivas}&order=creado_en,id`),
    t(`cotizaciones?select=*&${vivas}&order=creado_en,id`), t(`actividades?select=*&${vivas}&order=vence,id`), t(`pagos?select=*&${vivas}&order=creado_en,id`),
    t(`enlaces_seguimiento?select=*&${vivas}&order=creado_en,id`), t('config?select=clave,valor&order=clave'), t(`historial?select=unidad_id,estatus_nombre,fecha,comentario,creado_en&${vivas}&order=creado_en,id`), t(`catalogo?select=*&${vivas}&order=nombre,id`), t(`mensajes?select=*&${vivas}&order=creado_en.desc,orden.desc&limit=600`), t(`flujo_versiones?select=*&${vivas}&order=n,id`),
    t(`crm_conocimiento?select=*&${vivas}&order=creado_en.desc,id`), t('crm_dudas?select=*&order=creado_en.desc&limit=200'), t('crm_agente_log?select=*&order=creado_en.desc&limit=200'),
    t(`crm_ia_uso?select=cliente_id,costo_usd,aceptada,error,creado_en&creado_en=gte.${new Date(Date.now() - 366 * 864e5).toISOString().slice(0, 10)}&order=id`),
    t(`ligas_pago?select=*&${vivas}&order=creado_en,id`), t(`crm_plantillas?select=*&${vivas}&order=nombre,id`), rest('rpc/crm_equipo', { metodo: 'POST', cuerpo: {} }),
  ]);
  mensajes.reverse(); // los 600 más recientes, en orden
  D = { ligas, plantillas, equipo, conocimiento, dudas, bitacora, iaUso, flujoFilas, catalogo, mensajes, clientes, unidades, cobros, estatus, oportunidades, cotizaciones, actividades, pagos, enlaces, historial, config: Object.fromEntries(config.map((c) => [c.clave, c.valor])) };
  prepararMotor();
}

// ---------- cuentas ----------
const cliente = (id) => D.clientes.find((c) => c.id === id);
const piezasDe = (id) => D.unidades.filter((u) => u.cliente_id === id);
const estatusDe = (u) => D.estatus.find((e) => e.id === u.estatus_id);
const pagadoDe = (uid) => D.pagos.filter((p) => p.unidad_id === uid).reduce((s, p) => s + Number(p.monto), 0);
const precioDe = (uid) => Number(D.cobros.find((c) => c.unidad_id === uid)?.precio || 0);
const saldoDe = (uid) => Math.max(0, precioDe(uid) - pagadoDe(uid));
const porRecibir = (u) => estatusDe(u)?.tipo === 'por_recibir';
const saldoCliente = (id) => piezasDe(id).filter((u) => !porRecibir(u)).reduce((s, u) => s + saldoDe(u.id), 0);
const camino = () => D.config.crm_camino === 'si';
const vencida = (q) => q.estado === 'enviada' && q.vigente_hasta < hoy();
const nombrePieza = (u) => [u.tipo, u.marca, u.modelo].filter(Boolean).join(' ');
const abierta = (o) => !o.motivo_perdido && !CERRADAS.includes(o.etapa);
const atrasada = (o) => abierta(o) && o.siguiente_fecha && o.siguiente_fecha < hoy();
const dups = (c) => (tel10(c.telefono) ? D.clientes.filter((x) => x.id !== c.id && tel10(x.telefono) === tel10(c.telefono)) : []);
const enlaceCliente = (codigo) => new URL(`../estatus/#${codigo}`, location.href).href;

// ---------- pantallas ----------
const filaCliente = (c, extra) => `<a class="opcion" href="#/cliente/${c.id}"><span><b>${esc(c.nombre)}</b><br><span class="tenue chica">${esc(extra ?? (c.telefono || 'Sin teléfono'))}</span></span><span class="chica">${cobraOVende() && saldoCliente(c.id) ? 'Debe ' + dinero(saldoCliente(c.id)) : ''}</span></a>`;
const cobraOVende = () => cobra() || vende();
// ---------- avisos al cliente (se mandan a mano; aquí se ve cuáles faltan) ----------
const porEnviar = () => D.actividades.filter((a) => a.tipo === 'aviso' && !a.hecha);
function renglonAviso(a, conNombre = true) {
  const c = cliente(a.cliente_id), num = tel10(c?.telefono);
  return `<div class="aviso-cliente">${conNombre ? `<p><a href="#/cliente/${a.cliente_id}"><b>${esc(c?.nombre)}</b></a> <span class="tenue chica">${esc(c?.telefono || 'Sin teléfono')}</span></p>` : ''}
    <p class="chica">${esc(a.texto)}</p><p class="tenue chica">Creado el ${fecha(a.vence)}</p>
    ${c?.baja ? '<p class="alerta">Pidió la BAJA: no le escribas.</p>' : c && !c.permiso_avisos ? '<p class="tenue chica">Todavía no registra que aceptó recibir avisos (ficha del cliente).</p>' : ''}
    <div class="fila">${c?.baja ? `<button type="button" class="boton chico" data-descartar="${a.id}">Descartar</button>` : `<button type="button" class="boton chico" data-copiar="${esc(a.texto)}">Copiar mensaje</button>
      ${num ? `<a class="boton chico" target="_blank" rel="noopener" href="https://wa.me/52${num}?text=${encodeURIComponent(a.texto)}">Abrir WhatsApp</a>` : ''}
      <button type="button" class="boton chico verde" data-enviado="${a.id}">Ya lo envié</button>${c && porWhatsApp(c) ? `<button type="button" class="boton chico primario" data-aviso-wa="${a.id}" data-c="${c.id}">Aprobar y enviar por WhatsApp</button>` : ''}`}</div></div>`;
}
function panelAvisos() {
  const l = porEnviar();
  const enviados = D.actividades.filter((a) => a.tipo === 'aviso' && a.hecha).sort((x, y) => String(y.hecha_en).localeCompare(String(x.hecha_en))).slice(0, 10);
  return `<section class="panel separa" id="avisos"${l.length || enviados.length ? '' : ' data-piezas'}><h2>Avisos por enviar (${l.length})</h2><p class="tenue chica">La app no los manda sola: cópialo o ábrelo en WhatsApp, envíalo y toca «Ya lo envié».</p>
    ${l.map((a) => renglonAviso(a)).join('') || '<p class="tenue">No hay avisos pendientes.</p>'}
    ${enviados.length ? `<details><summary>Enviados (últimos ${enviados.length})</summary>${enviados.map((a) => `<p class="tenue chica"><b>${esc(cliente(a.cliente_id)?.nombre)}</b> · ${esc(a.texto)}<br>Enviado por ${esc(a.hecha_por_nombre || '—')} el ${a.hecha_en ? new Date(a.hecha_en).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' }) : '—'}</p>`).join('')}</details>` : ''}</section>`;
}
function hoyVista() {
  const pendientes = D.actividades.filter((a) => a.tipo !== 'aviso' && a.tipo !== 'mencion' && !a.hecha && (!a.vence || a.vence <= hoy()));
  const frias = D.oportunidades.filter((o) => abierta(o) && o.siguiente_fecha && o.siguiente_fecha <= hoy());
  const vencidas = D.cotizaciones.filter((q) => q.estado === 'enviada' && q.vigente_hasta < hoy());
  const deben = D.clientes.filter((c) => saldoCliente(c.id) > 0).sort((a, b) => saldoCliente(b.id) - saldoCliente(a.id));
  const total = deben.reduce((s, c) => s + saldoCliente(c.id), 0);
  const opo = (o, t) => (cliente(o.cliente_id) ? filaCliente(cliente(o.cliente_id), t) : '');
  return `<section class="portada"><div class="portada-cab"><div><div class="portada-saludo">Hola, ${esc(yo.nombre || ROLES[yo.rol])}</div><h1>${esc(D.config.nombre_taller || 'Mi negocio')}</h1></div></div>
      <div class="portada-cifras"><a href="#/clientes"><b>${D.clientes.length}</b><span>clientes</span></a><a href="#/embudo" data-piezas><b>${D.oportunidades.filter(abierta).length}</b><span>tratos abiertos</span></a><a href="#/"><b>${pendientes.length + frias.length}</b><span>para hoy</span></a>${porEnviar().length ? `<a href="#/"><b>${porEnviar().length}</b><span>avisos por enviar</span></a>` : ''}<a href="#/clientes" data-piezas><b>${dinero(total)}</b><span>por cobrar</span></a></div></section>
    ${alertasHoy()}${panelAvisos()}
    <div class="rejilla-kpi">
      <section class="panel"><h2>Tareas</h2>${pendientes.map((a) => `<div class="opcion"><a href="#/cliente/${a.cliente_id}"><b>${esc(cliente(a.cliente_id)?.nombre)}</b><br><span class="tenue chica">${esc(a.texto)} · ${fecha(a.vence)}</span></a><button type="button" class="boton chico" data-hecha="${a.id}">Hecha</button></div>`).join('') || '<p class="tenue">Nada pendiente.</p>'}</section>
      <section class="panel" data-piezas><h2>Siguiente paso</h2>${frias.map((o) => opo(o, `${atrasada(o) ? 'Atrasado: ' : ''}${o.siguiente_accion || 'Dar seguimiento'} · ${fecha(o.siguiente_fecha)}`)).join('') || '<p class="tenue">Ningún trato pide atención hoy.</p>'}</section>
      <section class="panel" data-piezas><h2>Cotizaciones vencidas</h2>${vencidas.map((q) => { const o = D.oportunidades.find((x) => x.id === q.oportunidad_id); return o ? opo(o, `${dinero(q.total)} · venció ${fecha(q.vigente_hasta)}`) : ''; }).join('') || '<p class="tenue">Ninguna.</p>'}</section>
      <section class="panel" data-piezas><h2>Por cobrar</h2>${deben.slice(0, 6).map((c) => filaCliente(c)).join('') || '<p class="tenue">Sin saldos.</p>'}</section>
    </div>`;
}
function listaClientes() {
  const q = filtro.trim().toLowerCase(), num = q.replace(/\D/g, '');
  const l = D.clientes.filter((c) => !q || [c.nombre, c.telefono, ...(c.etiquetas || []), ...piezasDe(c.id).map((u) => u.folio)].join(' ').toLowerCase().includes(q) || (num.length >= 4 && tel10(c.telefono).includes(num)));
  return `<p class="tenue">${l.length} ${l.length === 1 ? 'cliente' : 'clientes'}${q ? ' que coinciden' : ''}</p><section class="panel">${l.slice(0, 100).map((c) => filaCliente(c, [c.telefono || 'Sin teléfono', ...piezasDe(c.id).map((u) => 'folio ' + u.folio)].join(' · '))).join('') || '<p class="tenue">Sin resultados.</p>'}</section>`;
}
const clientesVista = () => `<h1>Clientes</h1><input type="search" id="buscar" class="separa" placeholder="Nombre, teléfono, folio o etiqueta" value="${esc(filtro)}" autocomplete="off"><div id="lista">${listaClientes()}</div>
  <section class="panel separa"><h2>Cliente nuevo</h2><form data-f="cliente"><label>Nombre<input name="nombre" required maxlength="80"></label><label>Teléfono<input name="telefono" inputmode="tel"></label>
  <label>Campaña<input name="campana" maxlength="60"></label><label>Cómo llegó<select name="origen">${['whatsapp', 'instagram', 'facebook', 'anuncio', 'recomendacion', 'local'].map((o) => `<option>${o}</option>`).join('')}</select></label><button class="boton primario">Guardar cliente</button></form></section>`;

const enviadaOp = (u) => D.oportunidades.find((o) => o.unidad_id === u.id && o.enviada_en);
function tarjetaPieza(u) {
  const e = estatusDe(u), saldo = saldoDe(u.id), pagos = D.pagos.filter((p) => p.unidad_id === u.id);
  const enlaces = D.enlaces.filter((l) => l.unidad_id === u.id && !l.revocado && new Date(l.vence_en) > new Date());
  return `<section class="panel tarjeta-pieza"><h2>Folio <span class="mono">${esc(u.folio)}</span> · ${esc(nombrePieza(u))}</h2>
    <p>${e ? `<span class="etiqueta-est" style="--c:${esc(e.color)}">${esc(e.nombre)}</span>` : ''} ${u.fecha_promesa ? `<span class="tenue chica">Entrega: ${fecha(u.fecha_promesa)}</span>` : ''}</p>
    <dl class="datos"><div><dt>Precio</dt><dd>${dinero(precioDe(u.id))}</dd></div><div><dt>Pagado</dt><dd>${dinero(pagadoDe(u.id))}</dd></div><div><dt>Saldo</dt><dd>${dinero(saldo)}</dd></div></dl>
    ${pagos.map((p) => `<p class="tenue chica">${fecha(p.fecha)} · ${dinero(p.monto)} · ${esc(p.forma || (p.origen === 'taller' ? 'taller' : ''))}${p.referencia ? ' · ' + esc(p.referencia) : ''}</p>`).join('')}
    <details class="chica"><summary>Recorrido de la pieza</summary>${D.historial.filter((h) => h.unidad_id === u.id).map((h) => `<p class="tenue chica">${fecha(h.fecha)} · <b>${esc(h.estatus_nombre || 'Nota')}</b>${h.comentario ? ' · ' + esc(h.comentario) : ''}</p>`).join('') || '<p class="tenue chica">Sin movimientos.</p>'}</details>
    ${extrasPieza(u, saldo)}
    ${porRecibir(u) ? '<p class="alerta">Todavía no llega al taller. Recepción confirma su llegada con fotos.</p>' : ''}
    ${enviadaOp(u) ? `<p>Enviada de regreso el ${fecha(enviadaOp(u).enviada_en)} <button type="button" class="boton chico" data-enviada="${u.id}" data-quitar="1">Quitar</button></p>` : (vende() || cobra()) && !porRecibir(u) && estatusDe(u)?.tipo !== 'entregada' ? `<p><button type="button" class="boton chico" data-enviada="${u.id}">Marcar enviada de regreso</button> <span class="tenue chica">Envía el aviso y se ve «Enviada» en su enlace.</span></p>` : ''}
    ${cobra() && saldo > 0 ? `<form data-f="pago" data-u="${u.id}"><h3>Registrar pago</h3><label>Cantidad<input name="monto" inputmode="decimal" required></label><label>Forma<select name="forma">${FORMAS.map((f) => `<option>${f}</option>`).join('')}</select></label><label>Referencia o comprobante<input name="referencia"></label><button class="boton verde">Registrar pago</button></form>` : ''}
    <div class="fila separa">${yo.rol === 'ventas' ? '' : `<a class="boton" href="../nube/index.html#/pieza/${u.id}">Abrir en el taller</a>`}<button type="button" class="boton" data-enlace="${u.id}">${enlaces.length ? 'Crear otro enlace' : 'Crear enlace para el cliente'}</button></div>
    ${enlaces.map((l) => `<p class="chica">Enlace hasta el ${fecha(l.vence_en)}: <button type="button" class="boton chico" data-copiar="${esc(enlaceCliente(l.codigo))}">Copiar</button> <button type="button" class="boton chico peligro" data-apagar="${l.id}">Apagar</button></p>`).join('')}</section>`;
}
function oportunidad(o) {
  const cots = D.cotizaciones.filter((q) => q.oportunidad_id === o.id);
  return `<section class="panel"><h2>${esc(o.pieza || 'Trato')} · ${esc(ETAPAS.find(([k]) => k === o.etapa)?.[1])}</h2>
    ${o.motivo_perdido ? `<p class="alerta">No compró: ${esc(o.motivo_perdido)}</p>` : ''}
    ${cots.map((q) => `<p class="chica">Cotización ${dinero(q.total)} · vigente hasta ${fecha(q.vigente_hasta)} · ${vencida(q) ? '<b>vencida</b>' : esc(q.estado)}${q.anticipo_pct ? ` · anticipo ${q.anticipo_pct}% (${dinero(q.total * q.anticipo_pct / 100)})` : ''}${q.servicios?.length ? ` · ${esc(q.servicios.join(', '))}` : ''}
      ${vende() && q.estado === 'enviada' && !vencida(q) ? `<button type="button" class="boton chico verde" data-acepta="${q.id}">El cliente aceptó</button> <button type="button" class="boton chico" data-rechaza="${q.id}">No aceptó</button>` : ''}</p>${accionesCotizacion(o, q)}`).join('')}
    ${bloqueAgenda(o, cots)}
    ${!cots.some((q) => q.estado === 'aceptada') ? '' : o.unidad_id && cobra() && saldoDe(o.unidad_id) > 0 ? `<p><button type="button" class="boton chico" data-liga-saldo="${o.unidad_id}">Crear liga de pago del saldo (${dinero(saldoDe(o.unidad_id))})</button></p>` : o.unidad_id ? '' : '<p class="tenue chica">La liga de pago se puede crear en cuanto se agende la pieza.</p>'}
    ${bloquePostventa(o)}
    <form data-f="paso" data-o="${o.id}">${camposPieza(o)}<label>Prioridad<select name="prioridad">${opciones([['normal', 'Normal'], ['alta', 'Alta']], o.prioridad)}</select></label><label>Etapa<select name="etapa">${ETAPAS.map(([k, t]) => `<option value="${k}" ${k === o.etapa ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label>Siguiente paso<input name="accion" value="${esc(o.siguiente_accion || '')}"></label><label>Para cuándo<input type="date" name="fecha" value="${esc(o.siguiente_fecha || '')}"></label>
      <label>Si no compró, motivo<input name="motivo" value="${esc(o.motivo_perdido || '')}"></label><button class="boton primario">Guardar</button></form>
    ${vende() && abierta(o) && !o.unidad_id ? `<form data-f="cotizar" data-o="${o.id}"><h3>Cotizar</h3>${camposPieza(o)}<label>Precio real<input name="total" inputmode="decimal" required></label><label>Qué incluye<input name="servicios" placeholder="Ej. Cambio de asas"></label>
      <label>Del catálogo<select name="catalogo"><option value="">—</option>${activos().map((s) => `<option value="${s.id}">${esc(s.nombre)} (desde ${dinero(s.desde)})</option>`).join('')}</select></label><p class="tenue chica desde-hint"></p><label>Anticipo que se pide<select name="anticipo"><option value="">${D.config.crm_anticipo_tipo === 'sin' ? 'Sin anticipo' : 'No se pide / sin decidir'}</option>${[30, 50, 100].map((n) => `<option value="${n}" ${conf('crm_anticipo_valor') === String(n) ? 'selected' : ''}>${n}%</option>`).join('')}</select></label>
      <label>Días de trabajo<input type="number" min="1" name="dias" value="${esc(D.config.crm_dias_trabajo || '')}"></label><label>Vigencia (días)<input type="number" min="1" name="vigencia" value="${vigenciaDias()}" required></label><button class="boton">Guardar cotización</button></form>` : ''}</section>`;
}
// Cotización aceptada + envío o recepción agendado = pieza «Por recibir» en el taller (la crea la base, una sola vez).
function bloqueAgenda(o, cots) {
  if (!cots.some((q) => q.estado === 'aceptada')) return '';
  const u = D.unidades.find((x) => x.id === o.unidad_id);
  const cuando = o.entrega_fecha ? `${o.entrega_tipo === 'envio' ? 'Envío' : 'La trae al local'}: ${fecha(o.entrega_fecha)}` : '';
  if (u && !porRecibir(u)) return `<p class="chica">${estatusDe(u)?.tipo === 'entregada' ? 'Pieza entregada' : 'En el taller con el'}${estatusDe(u)?.tipo === 'entregada' ? ', folio' : ' folio'} <span class="mono">${esc(u.folio)}</span>. ${esc(cuando)}</p>`;
  const nota = u ? `<p class="alerta">Folio <span class="mono">${esc(u.folio)}</span> por recibir. ${esc(cuando)}</p>` : '';
  if (!camino()) return nota + (u ? '' : '<p class="tenue chica">El paso del CRM al taller está apagado.</p>');
  if (!vende()) return nota;
  return `${nota}${o.entrega_fecha ? enlaceCalendario(`${cliente(o.cliente_id)?.nombre}: recepción`, o.entrega_fecha) : ''}<form data-f="agendar" data-o="${o.id}"><h3>${u ? 'Cambiar la fecha' : 'Agendar envío o recepción'}</h3>
    <label>Cómo llega<select name="tipo"><option value="local" ${o.entrega_tipo === 'local' ? 'selected' : ''}>La trae al local</option><option value="envio" ${o.entrega_tipo === 'envio' ? 'selected' : ''}>La envía</option></select></label>
    <label>Fecha<input type="date" name="fecha" min="${hoy()}" value="${esc(o.entrega_fecha || hoy(1))}" required></label><button class="boton primario">${u ? 'Guardar fecha' : 'Agendar y avisar al taller'}</button></form>`;
}
function bloquePostventa(o) {
  if (!CERRADAS.includes(o.etapa)) return '';
  const hecho = o.calificacion ? `<p class="chica">Calificación: <b>${o.calificacion} de 5</b>${o.resena_pedida_en ? ` · reseña pedida el ${fecha(o.resena_pedida_en)}` : ''}</p>` : '';
  if (!vende()) return hecho;
  return `${hecho}${D.config.crm_resena_url ? `<p class="chica"><button type="button" class="boton chico" data-copiar="${esc(D.config.crm_resena_url)}">Copiar enlace de reseña</button></p>` : ''}<form data-f="post" data-o="${o.id}"><h3>Postventa</h3><label>Calificación que dio (1 a 5)<select name="calificacion"><option value="">—</option>${[5, 4, 3, 2, 1].map((n) => `<option ${o.calificacion === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label class="check"><input type="checkbox" name="resena" ${o.resena_pedida_en ? 'checked' : ''}> Ya le pedí su reseña</label><button class="boton">Guardar postventa</button></form>`;
}
function ajustesCamino() {
  if (yo.rol !== 'admin') return '';
  return `<section class="panel separa" data-piezas><h2>Paso del CRM al taller</h2><form data-f="camino">
    <label class="check"><input type="checkbox" name="camino" ${camino() ? 'checked' : ''}> Encendido: al agendar se crea la pieza y los cambios del taller se reflejan aquí</label>
    <label>Entrega con saldo pendiente<select name="saldo"><option value="avisar" ${D.config.crm_entrega_con_saldo !== 'bloquear' ? 'selected' : ''}>Avisar y dejar entregar</option><option value="bloquear" ${D.config.crm_entrega_con_saldo === 'bloquear' ? 'selected' : ''}>No dejar entregar</option></select></label>
    <button class="boton">Guardar</button></form></section>`;
}

function ficha(id) {
  const c = cliente(id);
  if (!c) return '<div class="panel vacio">No existe. <a href="#/clientes">Ir a clientes</a></div>';
  const ops = D.oportunidades.filter((o) => o.cliente_id === id).slice().reverse(), dup = dups(c);
  const tareas = D.actividades.filter((a) => a.cliente_id === id && a.tipo !== 'aviso' && a.tipo !== 'mencion' && !a.hecha), avisos = porEnviar().filter((a) => a.cliente_id === id);
  return `<a href="#/clientes" class="tenue">← Clientes</a><h1 class="separa">${esc(c.nombre)}</h1>
    ${dup.length ? `<p class="alerta">Este teléfono también es de: ${dup.map((x) => `<a href="#/cliente/${x.id}">${esc(x.nombre)}</a>${yo.rol === 'admin' ? ` <button type="button" class="boton chico" data-fusiona="${x.id}" data-queda="${id}">Unir en esta ficha</button>` : ''}`).join(', ')}</p>` : ''}
    ${avisos.length ? `<section class="panel"><h2>Avisos por enviar (${avisos.length})</h2>${avisos.map((a) => renglonAviso(a, false)).join('')}</section>` : ''}
    <div class="columnas"><div>
      ${conversacion(c)}
      <section class="panel"><h2>Datos</h2><form data-f="datos" data-c="${id}"><label>Nombre<input name="nombre" value="${esc(c.nombre)}" required></label><label>Teléfono<input name="telefono" value="${esc(c.telefono || '')}" inputmode="tel"></label>
        <label>Etiquetas (con comas)<input name="etiquetas" value="${esc((c.etiquetas || []).join(', '))}"></label>
        <label>Campaña<input name="campana" value="${esc(c.campana || '')}" maxlength="60"></label><label>Quién atiende<select name="responsable">${opciones([['', 'Sin asignar'], ...D.equipo.map((p) => [p.id, p.nombre])], c.responsable)}</select></label>
        <p class="tenue chica">Origen: ${esc(c.origen || 'sin dato')}${c.permiso_en ? ` · permiso registrado el ${fecha(c.permiso_en)}` : ''}${c.baja_en ? ` · BAJA el ${fecha(c.baja_en)}` : ''}</p>
        <label class="check"><input type="checkbox" name="avisos" ${c.permiso_avisos ? 'checked' : ''}> Aceptó recibir avisos${sinPiezas ? '' : ' de su pieza'}</label>
        <label class="check"><input type="checkbox" name="promos" ${c.permiso_promos ? 'checked' : ''}> Aceptó recibir promociones</label>
        <label class="check"><input type="checkbox" name="baja" ${c.baja ? 'checked' : ''}> Pidió la BAJA (no escribirle)</label><button class="boton primario">Guardar datos</button></form></section>
      ${ops.map(oportunidad).join('')}
      <section class="panel" data-piezas><h2>Nuevo trato</h2><form data-f="trato" data-c="${id}">${camposPieza()}<label>Siguiente paso<input name="accion" value="Pedir fotos" required></label><label>Para cuándo<input type="date" name="fecha" value="${hoy(1)}" required></label><button class="boton">Crear trato</button></form></section>
      ${piezasDe(id).map(tarjetaPieza).join('')}</div>
    <div><section class="panel"><h2>Tareas</h2>${tareas.map((a) => `<div class="opcion"><span>${esc(a.texto)}<br><span class="tenue chica">${fecha(a.vence)}</span></span><button type="button" class="boton chico" data-hecha="${a.id}">Hecha</button></div>`).join('') || '<p class="tenue">Sin tareas.</p>'}
        <form data-f="tarea" data-c="${id}"><label>Tarea<input name="texto" required></label><label>Para cuándo<input type="date" name="fecha" value="${hoy()}"></label><button class="boton">Agregar tarea</button></form></section>
      <section class="panel"><h2>Notas internas</h2><p class="nota-interna" style="white-space:pre-wrap">${esc(c.notas || 'Sin notas.')}</p><form data-f="nota" data-c="${id}" class="escribir"><input name="texto" placeholder="Nota (el cliente no la ve)" required autocomplete="off"><button class="boton">Guardar</button></form></section></div></div>`;
}
function embudo() {
  return `<h1>Embudo de ventas</h1><p class="tenue">Cada trato tiene su siguiente paso; en rojo, los atrasados.</p><div class="tablero separa">${ETAPAS.map(([k, t]) => {
    const l = D.oportunidades.filter((o) => o.etapa === k && !o.motivo_perdido);
    return `<section class="columna ${l.length ? '' : 'sin-piezas'}"><header>${t}<span class="cuenta">${l.length}</span></header>${l.map((o) => `<a class="tarjeta-lead" href="#/cliente/${o.cliente_id}"><b>${esc(cliente(o.cliente_id)?.nombre)}</b><div class="chica">${esc(o.pieza || '')}${o.total ? ' · ' + dinero(o.total) : ''}</div>
      <div class="chica ${atrasada(o) ? 'atrasado' : 'tenue'}">${esc(o.siguiente_accion || '')} ${o.siguiente_fecha ? fecha(o.siguiente_fecha) : ''}</div></a>`).join('') || '<div class="vacia">—</div>'}</section>`;
  }).join('')}</div>`;
}

// ---------- rutas ----------
// Barra lateral: el logo del negocio si lo subió; si no, el de Atelier.
function logoBarra() {
  const img = $('.barra .marca img'), nombre = (D?.config?.nombre_taller || '').trim(), logo = /^data:image\/(png|jpeg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(D?.config?.logo || '') ? D.config.logo : '';
  if (img) {
    const src = logo || '../logo-atelier-crema.svg';
    if (img.getAttribute('src') !== src) img.src = src;
    img.classList.toggle('logo-empresa', !!logo); img.classList.toggle('logo-atelier', !logo);
  }
  const rotulo = logo ? '' : nombre; if ($('#negocio').textContent !== rotulo) $('#negocio').textContent = rotulo;
  document.title = nombre || 'CRM';
}
// Actualización automática (cada 20 s): si lo que se va a dibujar es idéntico a lo que ya está en pantalla, no se toca nada
// (antes se reemplazaba todo cada vez y se veía como parpadeo). Si cambió algo, se conserva el desplazamiento y el chat.
let modoSuave = false, htmlPintado = '', menuPintado = '', hashPintado = '';
function pintarSuave() { modoSuave = true; try { pintar(); } finally { modoSuave = false; } }
// Cotizar, mandar piezas, el catálogo de servicios y el diagrama de restauración no aplican en una tienda.
const SOLO_TALLER = ['embudo', 'envios', 'catalogo', 'reportes', 'auto'];
function pintar() {
  const [, ruta = '', id] = location.hash.slice(1).split('/');
  if (sinPiezas && SOLO_TALLER.includes(ruta)) { location.hash = '#/'; return; }
  if (!D) {
    app.innerHTML = crmApagado ? '<div class="panel vacio">El CRM no está activado para este taller. <a href="../nube/index.html">Ir al taller</a></div>' : '<div class="panel vacio">Abre primero el taller: si tu cuenta te pide el código de verificación, escríbelo. Si no, tu usuario no tiene acceso al CRM. <a href="../nube/index.html">Ir al taller</a></div>';
    $('#menu').innerHTML = ''; menuPintado = ''; htmlPintado = '';
    return;
  }
  logoBarra();
  const menu = [['#/', '', 'Hoy'], ['#/resumen', 'resumen', 'Resumen'], ['#/buscar', 'buscar', 'Buscar'], ['#/bandeja', 'bandeja', 'Bandeja'], ['#/clientes', 'clientes', 'Clientes'], ['#/embudo', 'embudo', 'Embudo'], ['#/vistas', 'vistas', 'Vistas'], ['#/agenda', 'agenda', 'Agenda'], ['#/plantillas', 'plantillas', 'Plantillas'], ...(yo.rol === 'admin' ? [['#/envios', 'envios', 'Envíos']] : []), ...(vende() ? [['#/importar', 'importar', 'Importar']] : []), ['#/catalogo', 'catalogo', 'Catálogo'], ['#/reportes', 'reportes', 'Reportes'], ['#/conocimiento', 'conocimiento', 'Conocimiento'], ['#/bitacora', 'bitacora', 'Bitácora'], ...(yo.rol === 'admin' ? [['#/auto', 'auto', 'Diagrama'], ['#/ajustes', 'ajustes', 'Configuración']] : [])].filter(([, r]) => !(sinPiezas && SOLO_TALLER.includes(r))).map(([h, r, t]) => `<a href="${h}" class="${r === ruta || (ruta === 'cliente' && r === 'clientes') ? 'activo' : ''}">${t}</a>`).join('');
  if (menu !== menuPintado) { menuPintado = menu; $('#menu').innerHTML = menu; }
  const html = ruta === 'clientes' ? clientesVista() : ruta === 'cliente' ? ficha(id) : ruta === 'embudo' ? embudo() : ruta === 'bandeja' ? bandeja() : ruta === 'catalogo' ? catalogoVista() : ruta === 'reportes' ? reportesPeriodo() : ruta === 'vistas' ? vistasVista(id) : ruta === 'agenda' ? agendaVista() : ruta === 'plantillas' ? plantillasVista() : ruta === 'envios' ? enviosVista() : ruta === 'importar' ? importarVista() : ruta === 'ajustes' ? ajustesVista() : ruta === 'auto' && yo.rol === 'admin' ? CRM.editor.vista() : ruta === 'resumen' ? resumenVista() : ruta === 'buscar' ? buscarVista() : ruta === 'bitacora' ? bitacoraVista() : ruta === 'conocimiento' ? conocimientoVista() : hoyVista();
  const mismoLugar = location.hash === hashPintado;
  if (modoSuave && mismoLugar && html === htmlPintado) return; // nada cambió: la pantalla no se toca
  const y = window.scrollY, chat0 = $('.chat-real');
  const pegado = !chat0 || chat0.scrollHeight - chat0.scrollTop - chat0.clientHeight < 40, chatY = chat0 ? chat0.scrollTop : 0;
  htmlPintado = html; hashPintado = location.hash;
  app.innerHTML = html;
  const chat = $('.chat-real');
  if (modoSuave && mismoLugar) { window.scrollTo(0, y); if (chat) chat.scrollTop = pegado ? chat.scrollHeight : chatY; }
  else if (chat) chat.scrollTop = chat.scrollHeight;
}
const sinSesion = () => { menuPintado = ''; htmlPintado = ''; $('#menu').innerHTML = ''; app.innerHTML = '<div class="panel vacio">Entra primero en la app del taller con tu usuario. <a href="../nube/index.html">Iniciar sesión</a></div>'; };
// Cierre por inactividad: el mismo reloj que el taller (Configuración → Seguridad). Al cumplirse se manda al taller, que es
// quien cierra la sesión y cuida lo que falte por subir. Antes, con solo el CRM abierto, la sesión no se cerraba nunca.
const CLAVE_ACTIVIDAD = CLAVE_SESION.replace(/-sesion$/, '-actividad');
const paginaPublica = () => location.hash.startsWith('#seg=') || !!rutaPublica();
let marcadaEn = 0;
function marcarActividad() {
  if (paginaPublica() || !leerSesion() || Date.now() - marcadaEn < 60e3 || cerroPorInactividad()) return;
  marcadaEn = Date.now();
  try { localStorage.setItem(CLAVE_ACTIVIDAD, String(marcadaEn)); } catch { /* sin espacio */ }
}
function cerroPorInactividad() {
  if (paginaPublica() || !leerSesion()) return false;
  const horas = Number(localStorage.getItem('cierre-horas')) || 8, ultima = Number(localStorage.getItem(CLAVE_ACTIVIDAD) || 0);
  if (!ultima || Date.now() - ultima < horas * 3600e3) return false;
  D = null; app.innerHTML = ''; $('#menu').innerHTML = '';
  location.replace('../nube/index.html');
  return true;
}
['pointerdown', 'keydown'].forEach((t) => document.addEventListener(t, marcarActividad, { passive: true }));
document.addEventListener('visibilitychange', () => { if (!document.hidden) cerroPorInactividad(); });
setInterval(cerroPorInactividad, 5 * 60e3);
async function refrescar() {
  if (cerroPorInactividad()) return;
  if (location.hash.startsWith('#seg=')) return location.replace('../estatus/#' + location.hash.slice(5)); // enlaces de antes de la v56
  if (rutaPublica()) return publica(rutaPublica()[1], rutaPublica()[2]);
  try { await cargar(); pintar(); } catch (e) { if (e.status === 401) sinSesion(); else avisar(e.message, true); }
}
// Cada acción: guarda en el servidor, vuelve a leer y redibuja. Si el servidor dice que no, se avisa y no cambia nada.
async function hacer(accion, listo, boton) {
  if (boton) boton.disabled = true;
  const fin = window.Carga?.ocupado('Guardando');
  try { await accion(); await cargar(); pintar(); if (listo) avisar(listo); } catch (e) { if (e.status === 401) sinSesion(); else avisar(e.message, true); }
  fin?.();
  if (boton) boton.disabled = false;
}
// Igual que leerNumero del taller (nube/local.js): «1,500.50», «1500,50» y «1.500,50»; lo que se presta a dudas no se acepta.
function numero(v) {
  let t = String(v ?? '').replace(/[$\s]|mxn/gi, '');
  if (t === '') return 0;
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, '');
  else if (/^-?\d{1,3}(\.\d{3})+,\d{1,2}$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d+,\d{1,2}$/.test(t)) t = t.replace(',', '.');
  else if (/^-?[1-9]\d{0,2}(\.\d{3})+$/.test(t)) return NaN;
  return /^-?(\d+(\.\d*)?|\.\d+)$/.test(t) ? Number(t) : NaN;
}

const abrirMenu = (si) => { $('#menu').classList.toggle('abierto', si); $('#abrir-menu').setAttribute('aria-expanded', String(si)); $('#abrir-menu').textContent = si ? 'Cerrar' : 'Menú'; };
$('#abrir-menu').addEventListener('click', () => abrirMenu(!$('#menu').classList.contains('abierto')));
window.addEventListener('hashchange', () => abrirMenu(false));
$('#menu').addEventListener('click', (ev) => { if (ev.target.closest('a')) abrirMenu(false); });

document.addEventListener('submit', (ev) => {
  ev.preventDefault();
  const f = ev.target, v = Object.fromEntries(new FormData(f)), b = f.querySelector('button'), { c, o, u } = f.dataset;
  const tipo = f.dataset.f;
  if (tipo === 'cliente') return hacer(async () => { const nuevo = await alta('clientes', { nombre: v.nombre.trim(), telefono: v.telefono.trim() || null, origen: v.origen, campana: v.campana.trim() || null }); location.hash = '#/cliente/' + nuevo.id; }, 'Cliente guardado.', b);
  if (tipo === 'datos') {
    const antes = cliente(c), permiso = (v.avisos && !antes.permiso_avisos) || (v.promos && !antes.permiso_promos);
    return hacer(() => cambia('clientes', `id=eq.${c}`, { nombre: v.nombre.trim(), telefono: v.telefono.trim() || null, etiquetas: v.etiquetas.split(',').map((x) => x.trim()).filter(Boolean), campana: v.campana.trim() || null, responsable: v.responsable || null, permiso_avisos: !!v.avisos && !v.baja, permiso_promos: !!v.promos && !v.baja, baja: !!v.baja,
      ...(permiso ? { permiso_en: new Date().toISOString(), permiso_texto: `Registrado por ${yo.nombre || ROLES[yo.rol]}` } : {}), ...(v.baja && !antes.baja ? { baja_en: new Date().toISOString() } : {}) }), 'Datos guardados.', b);
  }
  if (tipo === 'nota') return hacer(() => avisarMenciones(c, v.texto.trim()).then(() => cambia('clientes', `id=eq.${c}`, { notas: [cliente(c).notas, `${fecha(hoy())} ${yo.nombre || ''}: ${v.texto.trim()}`].filter(Boolean).join('\n') })), 'Nota guardada.', b);
  if (tipo === 'trato') {
    const pieza = [v.tipo, v.marca.trim(), v.modelo.trim()].filter(Boolean).join(' ');
    if (!pieza) return avisar('Indique al menos el tipo o la marca de la pieza.', true);
    return hacer(() => alta('oportunidades', { cliente_id: c, etapa: 'nuevo', pieza, tipo: v.tipo || null, marca: v.marca.trim() || null, modelo: v.modelo.trim() || null, siguiente_accion: v.accion.trim(), siguiente_fecha: v.fecha }), 'Trato creado.', b);
  }
  if (tipo === 'paso') {
    if (!CERRADAS.includes(v.etapa) && !v.motivo.trim() && !v.fecha) return avisar('Pon para cuándo es el siguiente paso.', true);
    if (['cotizado', 'aceptado', 'en_taller'].includes(v.etapa) && !(Number(D.oportunidades.find((x) => x.id === o)?.total) > 0)) return avisar('Primero guarda la cotización con su precio.', true);
    if (['calificado', 'por_cotizar', 'cotizado'].includes(v.etapa) && !v.tipo && !v.marca.trim() && !v.motivo.trim()) return avisar('Para esa etapa indique el tipo o la marca de la pieza.', true);
    return hacer(() => cambia('oportunidades', `id=eq.${o}`, { tipo: v.tipo || null, marca: v.marca.trim() || null, modelo: v.modelo.trim() || null, prioridad: v.prioridad, etapa: v.etapa, siguiente_accion: v.accion.trim() || null, siguiente_fecha: v.fecha || null, motivo_perdido: v.motivo.trim() || null }), 'Guardado.', b);
  }
  if (tipo === 'cotizar') {
    const total = numero(v.total);
    if (!(total > 0)) return avisar('Escribe el precio con números.', true);
    return hacer(async () => {
      await rest(`cotizaciones?oportunidad_id=eq.${o}&estado=eq.enviada`, { metodo: 'PATCH', cuerpo: { estado: 'reemplazada' } });
      await alta('cotizaciones', { oportunidad_id: o, total, servicios: v.servicios.trim() ? [v.servicios.trim()] : [], dias_trabajo: Number(v.dias) || null, anticipo_pct: Number(v.anticipo) || null, vigente_hasta: hoy(Number(v.vigencia) || 7) });
      await cambia('oportunidades', `id=eq.${o}`, { ...(v.tipo || v.marca.trim() ? { tipo: v.tipo || null, marca: v.marca.trim() || null, modelo: v.modelo.trim() || null, pieza: [v.tipo, v.marca.trim(), v.modelo.trim()].filter(Boolean).join(' ') } : {}), etapa: 'cotizado', total, siguiente_accion: 'Confirmar si acepta la cotización', siguiente_fecha: hoy(2) });
    }, 'Cotización guardada. Envíasela al cliente.', b);
  }
  if (tipo === 'pago') {
    const monto = numero(v.monto);
    if (!(monto > 0)) return avisar('Escribe la cantidad con números.', true);
    if (monto > saldoDe(u) + 0.001) return avisar(`Es más que el saldo (${dinero(saldoDe(u))}).`, true);
    if (!confirm(`¿Registrar un pago de ${dinero(monto)} (${v.forma})?`)) return;
    return hacer(() => alta('pagos', { unidad_id: u, monto, forma: v.forma, referencia: v.referencia.trim() || null }), 'Pago registrado.', b);
  }
  if (tipo === 'agendar') {
    return hacer(async () => {
      const r = await rest('rpc/crm_agendar', { metodo: 'POST', cuerpo: { p_oportunidad: o, p_tipo: v.tipo, p_fecha: v.fecha } });
      setTimeout(() => avisar(r.nueva ? `Listo: folio ${r.folio} «Por recibir» en el taller.` : `Fecha guardada (folio ${r.folio}).`), 0);
    }, null, b);
  }
  if (tipo === 'post') {
    if (!v.calificacion && !v.resena) return avisar('Pon la calificación o marca que pediste la reseña.', true);
    const op = D.oportunidades.find((x) => x.id === o);
    return hacer(() => cambia('oportunidades', `id=eq.${o}`, { etapa: 'postventa', calificacion: Number(v.calificacion) || null, resena_pedida_en: v.resena ? op.resena_pedida_en || new Date().toISOString() : null }), 'Postventa guardada.', b);
  }
  if (tipo === 'camino') {
    return hacer(async () => {
      await cambia('config', 'clave=eq.crm_camino', { valor: v.camino ? 'si' : 'no' });
      await cambia('config', 'clave=eq.crm_entrega_con_saldo', { valor: v.saldo });
    }, 'Guardado.', b);
  }
  if (tipo === 'tarea') return hacer(() => alta('actividades', { cliente_id: c, tipo: 'tarea', texto: v.texto.trim(), vence: v.fecha || null }), 'Tarea agregada.', b);
});
document.addEventListener('click', (ev) => {
  const t = ev.target.closest('button');
  if (!t) return;
  const { hecha, enlace, apagar, copiar, acepta, rechaza, enviado, descartar } = t.dataset;
  if (enviado) return confirm('¿Ya le enviaste este aviso al cliente?') && hacer(() => cambia('actividades', `id=eq.${enviado}`, { hecha: true }), 'Aviso marcado como enviado.', t);
  if (descartar) return hacer(() => cambia('actividades', `id=eq.${descartar}`, { borrado: true }), 'Aviso descartado.', t);
  const responder = (cot, si, motivo) => hacer(() => rest('rpc/crm_responder', { metodo: 'POST', cuerpo: { p_cotizacion: cot, p_acepta: si, p_motivo: motivo } }), si ? 'Aceptada. Ahora agenda el envío o la recepción.' : 'Registrada como no aceptada.', t);
  if (acepta) return confirm('¿El cliente aceptó esta cotización?') && responder(acepta, true, null);
  if (rechaza) { const motivo = prompt('¿Por qué no aceptó?')?.trim(); return motivo && responder(rechaza, false, motivo); }
  if (hecha) return hacer(() => cambia('actividades', `id=eq.${hecha}`, { hecha: true }), 'Tarea hecha.', t);
  if (enlace) return hacer(() => alta('enlaces_seguimiento', { unidad_id: enlace }), 'Enlace creado. Cópialo y envíaselo.', t);
  if (apagar) return hacer(() => cambia('enlaces_seguimiento', `id=eq.${apagar}`, { revocado: true }), 'Enlace apagado.', t);
  if (copiar) navigator.clipboard?.writeText(copiar).then(() => avisar('Copiado.'), () => prompt('Copia el texto:', copiar));
});
document.addEventListener('input', (ev) => { if (ev.target.id === 'buscar') { filtro = ev.target.value; $('#lista').innerHTML = listaClientes(); } });
window.addEventListener('hashchange', (ev) => { window.scrollTo(0, 0); if (location.hash.startsWith('#seg=') || rutaPublica() || !D || /#(seg|cot|pago)=/.test(ev.oldURL || '')) refrescar(); else pintar(); });
// Se pone al día solo (cada 20 s), sin interrumpir a quien está escribiendo.
const escribiendo = () => document.activeElement?.matches?.('input, textarea, select') || [...document.querySelectorAll('#app textarea')].some((e) => e.value !== e.defaultValue) || [...document.querySelectorAll('#app form')].some((f) => [...f.elements].some((e) => e.type === 'checkbox' ? e.checked !== e.defaultChecked : e.tagName === 'INPUT' && e.value !== e.defaultValue));
async function refrescarSuave() {
  const fin = window.Carga?.fondo?.();
  try { await cargar(); if (!escribiendo()) pintarSuave(); } catch (e) { if (e.status === 401) sinSesion(); else avisar(e.message, true); } finally { fin?.(); }
}
setInterval(() => { if (!document.hidden && D && !rutaPublica() && !location.hash.startsWith('#seg=') && !location.hash.startsWith('#/auto') && !escribiendo()) refrescarSuave(); }, 20_000);
window.addEventListener('DOMContentLoaded', refrescar); // cuando ya cargó diario.js

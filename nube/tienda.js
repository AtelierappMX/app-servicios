// Tienda: vender, ver el día y manejar productos desde el celular, con el inventario de la caja (programa Marchante).
// Aquí nada cambia el inventario directamente: se deja un pedido numerado y la caja lo aplica una sola vez (ver supabase/marchante.sql).
// Dinero en centavos y cantidades en milésimas, siempre enteros, con las mismas cuentas de la caja.
'use strict';
const zonaTienda = document.getElementById('app');
const T = { caja: null, hasta: null, productos: new Map(), estado: null, dia: null, fecha: null, carrito: [], filtro: '', cual: 'todos', reloj: 0, vista: '', error: '', cola: [], subiendo: false, leido: false };
const ROLES_TIENDA = ['admin', 'lector', 'supervisora'];
const conTienda = (p = yo) => !!p?.tienda && ROLES_TIENDA.includes(p.rol);
const vendeTienda = (p = yo) => conTienda(p) && ['admin', 'lector'].includes(p.rol);
const FORMA_PAGO = { 0: 'Efectivo', 1: 'Tarjeta', 2: 'Transferencia', 3: 'Crédito' };
const UNIDAD_TXT = { 0: 'pza', 1: 'paq.', 2: 'kg', 3: 'g' };
const pesos = (c) => fDinero((c || 0) / 100);
const cuanto = (m) => (m / 1000).toLocaleString('es-MX', { maximumFractionDigits: 3 });
const existenciaTxt = (p) => `${cuanto(p.e)} ${p.t === 1 ? 'kg' : Math.abs(p.e) === 1000 ? 'pieza' : 'piezas'}`;
const sinAcentos = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
// Lo que queda contando lo ya vendido desde el celular que la caja todavía no descuenta.
const usaMilesimas = (p, r) => (r.u === 1 ? r.c * (p.pp || 1) : r.c);
function quedan(p) {
  const enCamino = [...T.cola.map((v) => [v.id, v.datos.renglones]), ...(T.estado?.pedidos || []).filter((x) => x.tipo === 'venta' && x.estado === 'espera').map((x) => [x.id, x.datos.renglones])];
  let n = p.e;
  for (const [, l] of new Map(enCamino)) for (const r of l) if (r.id === p.id) n -= usaMilesimas(p, r);
  return n;
}
// Productos de la venta que no alcanzan: se avisa, pero no se detiene (puede haber más en el anaquel que en el sistema).
function noAlcanzan(lineas) {
  const usa = new Map();
  for (const r of lineas) usa.set(r.producto, (usa.get(r.producto) || 0) + usaMilesimas(r.producto, r));
  return [...usa].filter(([p, c]) => c > quedan(p)).map(([p, c]) => `${p.n}: llevas ${cuanto(c)} y ${quedan(p) > 0 ? 'quedan ' + cuanto(quedan(p)) : 'no queda en el sistema'}`);
}
const porAgotarse = (p) => p.e <= 0 || (p.m > 0 && p.e <= p.m);
const horaDe = (f) => new Date(f).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' });
const haceTxt = (s) => (s == null ? 'nunca' : s < 45 ? 'hace un momento' : s < 90 ? 'hace un minuto' : s < 5400 ? `hace ${Math.round(s / 60)} min` : s < 129600 ? `hace ${Math.round(s / 3600)} h` : `hace ${Math.round(s / 86400)} días`);

// Llamada al servidor. «negado»: contestó que no (no se guardó nada). Sin esa marca no se sabe si llegó y hay que repetir con el mismo número.
async function rpcTienda(nombre, datos = {}, ms = 20_000) {
  if (navigator.onLine === false) throw new Error('No hay internet en este teléfono.');
  const tk = await token();
  const r = await conTiempo(`${SB}/rest/v1/rpc/${nombre}`, { method: 'POST', headers: { apikey: LLAVE, Authorization: `Bearer ${tk}`, 'Content-Type': 'application/json' }, body: JSON.stringify(datos) }, ms)
    .catch(() => { throw new Error(MUY_LENTO); });
  const d = await r.json().catch(() => null);
  if (!r.ok) throw Object.assign(new Error(d?.message || `Error ${r.status}`), { negado: r.status >= 400 && r.status < 500 && r.status !== 408 && r.status !== 429, hint: d?.hint });
  return d;
}
// Lo que se guardó la última vez, para poder vender aunque la app se abra sin internet.
async function leerTiendaGuardada() {
  if (T.leido === yo.id) return;
  if (T.leido) Object.assign(T, { caja: null, hasta: null, productos: new Map(), estado: null, dia: null, carrito: [] }); // entró otra persona
  T.leido = yo.id;
  T.cola = (await ventasSinSubir().catch(() => [])).filter((v) => v.de === yo.id);
  const g = await metaLeer('tienda_productos').catch(() => null), e = await metaLeer('tienda_estado').catch(() => null);
  if (g?.de === yo.id && !T.caja) { T.caja = g.caja; T.hasta = g.hasta; T.productos = new Map(g.productos.map((p) => [p.id, p])); }
  if (e?.de === yo.id && e.caja === T.caja && !T.estado) T.estado = { ligada: true, caja: e.caja, nombre: e.nombre, version: e.version, promos: e.promos, hace: Math.round((Date.now() - e.visto) / 1000), conectada: false, pedidos: [], turno: null, hoy: hoyISO(), guardado: true };
}
// Para cuando no haya internet: las promociones y cuándo se supo de la caja por última vez.
let estadoGuardado = '';
function guardarEstado() {
  const e = T.estado, txt = JSON.stringify([yo.id, e.caja, e.nombre, e.version, e.promos]);
  if (txt === estadoGuardado) return;
  metaPoner('tienda_estado', { de: yo.id, caja: e.caja, nombre: e.nombre, version: e.version, promos: e.promos, visto: Date.now() - (e.hace || 0) * 1000 }).then(() => { estadoGuardado = txt; }).catch(() => {});
}
async function traerCatalogo() {
  let r = await rpcTienda('tienda_catalogo', { p_desde: T.hasta });
  if (r.caja !== T.caja && T.hasta) r = await rpcTienda('tienda_catalogo', { p_desde: null }); // es otra caja: se empieza de cero
  if (r.caja !== T.caja) { T.caja = r.caja; T.productos = new Map(); }
  for (const p of r.productos) if (p.b) T.productos.delete(p.id); else T.productos.set(p.id, p);
  T.hasta = r.hasta || null;
  if (r.productos.length) metaPoner('tienda_productos', { de: yo.id, caja: T.caja, hasta: T.hasta, productos: [...T.productos.values()] }).catch(() => {});
}
const EN_TIENDA = () => /^#\/(vender|productos|tienda)?$/.test(location.hash.split('?')[0] || '#/') && conTienda();
// Se actualiza sola mientras se está viendo: más seguido si hay algo esperando a la caja.
async function refrescarTienda() {
  clearTimeout(T.reloj);
  const vista = T.vista;
  if (!EN_TIENDA()) return;
  if (!document.hidden) {
    await leerTiendaGuardada();
    try {
      T.estado = await rpcTienda('tienda_estado');
      if (T.estado.ligada) {
        guardarEstado();
        await traerCatalogo();
        if (vista === 'inicio' && yo.rol !== 'supervisora') { const f = T.fecha || T.estado.hoy, d = await rpcTienda('tienda_dia', { p_dia: f }); if (f === (T.fecha || T.estado.hoy)) T.dia = d; }
      }
      T.error = '';
      subirVentas();
    } catch (e) { T.error = e.message; if (T.estado) T.estado.hoy = hoyISO(); }
    if (!EN_TIENDA() || vista !== T.vista) return;
    ({ inicio: pintarInicioTienda, vender: pintarVender, productos: pintarProductos })[vista]?.();
  }
  clearTimeout(T.reloj);
  T.reloj = setTimeout(refrescarTienda, T.estado?.pedidos?.some((p) => p.estado === 'espera') ? 3000 : 9000);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && yo && EN_TIENDA()) refrescarTienda(); });
function abrirTienda(vista, html) {
  T.vista = vista; app.innerHTML = html;
  if (T.estado?.ligada === false || (vista === 'inicio' && T.estado && (T.dia || yo.rol === 'supervisora'))) ({ inicio: pintarInicioTienda, vender: pintarVender, productos: pintarProductos })[vista]();
  refrescarTienda();
  return null; // no depende de la sincronización de piezas
}
const estadoCaja = () => {
  const e = T.estado;
  if (T.error || navigator.onLine === false) return `<span class="pastilla venc" title="${esc(T.error)}">Sin conexión</span>`;
  if (!e?.ligada) return '';
  return e.conectada ? '<span class="pastilla si">Caja conectada</span>' : `<span class="pastilla pend">${e.cerrada ? 'Caja cerrada' : 'Caja sin conexión'}</span>`;
};
const sinCajaTxt = (e) => (e.cerrada === 'dormida' ? `La computadora de la caja está suspendida desde ${haceTxt(e.hace)}.` : e.cerrada ? `Marchante está cerrado en la computadora; se cerró ${haceTxt(e.hace)}.` : `La caja no tiene conexión; se comunicó ${haceTxt(e.hace)}.`);
const sinCaja = () => `<section class="panel vacio separa"><p>Todavía no hay una caja conectada.</p><p class="separa">${yo.rol === 'admin' ? '<a class="boton primario" href="' + (sinPiezas() ? '#/' : '#/tienda') + '">Conectar la caja</a>' : 'Pide al administrador/a que la conecte.'}</p></section>`;

// ==================== Inicio ====================
const vistaTienda = () => { T.fecha = null; return abrirTienda('inicio', '<div id="ti-avisos"></div><div id="ti"><p class="tenue">Cargando tu tienda…</p></div>'); };
// Una tienda sin tablero de piezas activa aquí los avisos del teléfono; sin eso no llegaría el de la caja desconectada.
function ofrecerAvisos(otraVez = false) {
  const z = $('#ti-avisos');
  if (!z || yo.rol !== 'admin' || T.estado?.avisar === false || (z.dataset.listo && !otraVez)) return;
  z.dataset.listo = 'si';
  if (otraVez) localStorage.removeItem(CLAVE_OCULTAR_AVISOS());
  pintarPanelAvisos(z, 'si la caja se desconecta').catch(() => {});
}
function pintarInicioTienda() {
  const z = $('#ti'), e = T.estado;
  if (!z) return;
  if (!e) { z.innerHTML = `<h1>Tienda</h1><p class="alerta roja separa">${esc(T.error || 'No se pudo cargar.')}</p>`; return; }
  if (!e.ligada) { if (yo.rol === 'admin') return pintarConectar(z); z.innerHTML = `<h1>Tienda</h1>${sinCaja()}`; return; }
  ofrecerAvisos();
  const d = T.dia, admin = yo.rol === 'admin', dia = T.fecha || e.hoy, esHoy = dia === e.hoy, hay = [...T.productos.values()], faltan = hay.filter(porAgotarse).sort((a, b) => a.e - b.e || a.n.localeCompare(b.n));
  const propias = d && !admin ? d.ventas.filter((v) => !v.cancelada) : [];
  const cifras = admin ? [[pesos(d?.vendido), 'Vendido'], [d?.cuantas ?? 0, d?.cuantas === 1 ? 'Venta' : 'Ventas'], [pesos((d?.vendido || 0) - (d?.costo || 0)), 'Ganancia'], [faltan.length, 'Por agotarse']]
    : vendeTienda() ? [[pesos(propias.reduce((s, v) => s + v.total, 0)), 'Vendiste'], [propias.length, propias.length === 1 ? 'Venta tuya' : 'Ventas tuyas'], [faltan.length, 'Por agotarse']] : [[hay.length, 'Productos'], [faltan.length, 'Por agotarse']];
  const mal = e.pedidos.filter((p) => p.estado === 'rechazado'), espera = e.pedidos.filter((p) => p.estado === 'espera');
  const html = `<section class="portada ti-portada">
      <div class="portada-cab"><div class="portada-texto"><p class="portada-fecha">${esHoy ? 'Hoy' : new Date(dia + 'T12:00').toLocaleDateString('es-MX', { weekday: 'long' })}, ${fFecha(dia)}</p><h1>${admin ? 'Tu tienda' : 'Hola, ' + esc((yo.nombre || '').split(' ')[0])}</h1></div>
        ${vendeTienda() ? '<a class="boton portada-recibir" href="#/vender">Vender</a>' : ''}</div>
      <div class="portada-cifras" style="--n: ${cifras.length}">${cifras.map(([n, t]) => `<div><b>${n}</b><span>${t}</span></div>`).join('')}</div>
      <div class="entre ti-dia">${yo.rol === 'supervisora' ? '<span></span>' : `<span class="fila"><button class="boton chico" data-dia="-1" aria-label="Día anterior">‹</button><input type="date" id="ti-fecha" aria-label="Día" value="${dia}" max="${e.hoy}"><button class="boton chico" data-dia="1" aria-label="Día siguiente" ${esHoy ? 'disabled' : ''}>›</button></span>`}${estadoCaja()}</div></section>
    ${T.error ? `<p class="alerta separa">Este teléfono no tiene conexión. Lo que ves es lo último que bajó${e.guardado ? ' y las ventas del día aparecen al volver el internet' : ''}.</p>` : !e.conectada ? `<p class="alerta separa">${sinCajaTxt(e)} Lo que ves es lo último que subió.${e.cerrada ? '' : ' Revisa que la computadora esté prendida y con internet; ella puede seguir vendiendo.'}</p>` : ''}
    ${ventasGuardadasHtml()}
    ${mal.length ? `<section class="panel ti-mal"><h2>Por revisar</h2><p class="tenue chica">La caja no pudo aplicar esto. ${admin ? 'Corrige la causa y vuelve a intentar, o dalo por resuelto.' : 'Avisa al administrador/a.'}</p><ul class="ti-lista">${mal.map((p) => `<li><div><b>${tituloPedido(p)}</b><span class="tenue chica">${esc(p.nombre)}, ${horaDe(p.creado_en)}</span><span class="chica">${esc(p.error || '')}</span></div>${admin ? `<span class="fila"><button class="boton chico primario" data-reintentar="${p.id}">${p.datos.revisar ? 'Aceptar lo cobrado' : 'Reintentar'}</button><button class="boton chico" data-descartar="${p.id}">Resuelto</button></span>` : ''}</li>`).join('')}</ul></section>` : ''}
    ${espera.length ? `<section class="panel"><h2>Esperando a la caja</h2><ul class="ti-lista">${espera.map((p) => `<li><div><b>${tituloPedido(p)}</b><span class="tenue chica">${esc(p.nombre)}, ${horaDe(p.creado_en)}</span></div></li>`).join('')}</ul></section>` : ''}
    <div class="ti-dos"><div>
    ${d ? `<section class="panel"><h2>${admin ? 'Ventas' : 'Tus ventas'}</h2>${d.ventas.length ? `<ul class="ti-lista">${d.ventas.map((v) => `<li><button type="button" data-venta="${v.folio}" class="${v.cancelada ? 'ti-cancelada' : ''}"><span><b>${pesos(v.total)}</b><span class="tenue chica">Folio ${v.folio}${v.cajero ? ', ' + esc(v.cajero) : ''}${v.cancelada ? ', cancelada' : ''}, ${horaDe(v.fecha)}</span></span><span class="tenue chica">${v.pagos.map((g) => FORMA_PAGO[g.m]).join(' y ')}</span></button></li>`).join('')}</ul>` : `<p class="tenue">${esHoy ? 'Todavía no hay ventas hoy.' : 'No hubo ventas ese día.'}</p>`}</section>` : ''}
    </div><div>
    ${admin && d ? `<section class="panel"><h2>Cómo pagaron</h2>${Object.keys(d.formas).length ? `<dl class="ti-formas">${Object.entries(d.formas).map(([m, x]) => `<dt>${FORMA_PAGO[m]}</dt><dd>${pesos(x)}</dd>`).join('')}</dl>` : '<p class="tenue">Sin pagos.</p>'}
      ${d.antes ? `<p class="tenue chica">El mismo día de la semana pasada: ${pesos(d.antes)}.</p>` : ''}${d.sin_costo ? '<p class="tenue chica">Algún producto vendido no tiene costo: la ganancia real es menor.</p>' : ''}</section>` : ''}
    ${d ? `<section class="panel"><div class="entre"><h2>${admin ? 'Cortes de caja' : 'Tu corte'}</h2>${e.turno ? '<button class="boton chico primario" id="ti-corte">Hacer mi corte</button>' : ''}</div>${d.turnos.length ? `<ul class="ti-lista">${d.turnos.map((t) => { const dif = t.contado == null || t.esperado == null ? null : t.contado - t.esperado; return `<li><div><b>${esc(t.cajero)}</b><span class="tenue chica">${t.cierre ? `Cerró a las ${horaDe(t.cierre)} y contó ${pesos(t.contado)}` : `Abierto desde ${t.dia && t.dia !== dia ? fFecha(t.dia) + ', ' : ''}${horaDe(t.apertura)}`}${t.esperado != null ? `</span><span class="tenue chica">Debe haber ${pesos(t.esperado)}` : ''}</span></div>${dif == null ? '<span class="pastilla no">Abierto</span>' : `<span class="pastilla ${dif ? 'venc' : 'si'}">${dif ? (dif > 0 ? 'Sobran ' : 'Faltan ') + pesos(Math.abs(dif)) : 'Cuadra'}</span>`}</li>`; }).join('')}</ul>` : '<p class="tenue">Sin cortes ese día.</p>'}</section>` : ''}
    <section class="panel"><div class="entre"><h2>Por agotarse</h2>${faltan.length ? '<a href="#/productos?agotarse">Ver todos</a>' : ''}</div>${faltan.length ? `<ul class="ti-lista">${faltan.slice(0, 6).map((p) => `<li><div><b>${esc(p.n)}</b><span class="tenue chica">${p.m > 0 ? 'Mínimo ' + cuanto(p.m) : 'Sin mínimo'}</span></div><span class="pastilla ${p.e <= 0 ? 'venc' : 'pend'}">${existenciaTxt(p)}</span></li>`).join('')}</ul>` : '<p class="tenue">Todo tiene existencia suficiente.</p>'}</section>
    ${admin ? `<section class="panel"><h2>Caja conectada</h2><p class="tenue chica">${esc(e.nombre)}, Marchante ${esc(e.version || '')}. Se comunicó ${haceTxt(e.hace)}.</p>${'avisar' in e ? `<label class="fila ti-avisar"><input type="checkbox" id="ti-avisar" ${e.avisar ? 'checked' : ''}> Avisarme al teléfono si la caja se desconecta</label>` : ''}<div class="fila"><button class="boton chico" id="ti-otra">Conectar otra computadora</button><button class="boton chico peligro" id="ti-soltar">Desconectar</button></div></section>` : ''}
    </div></div>`;
  if (z.dataset.html === html) return; // sin cambios: no se mueve nada en pantalla
  z.dataset.html = html; z.innerHTML = html;
}
const tituloPedido = (p) => ({ venta: () => `Venta de ${pesos(p.total)}`, corte: () => 'Corte de caja', existencia: () => `${{ entrada: 'Entrada', salida: 'Salida', conteo: 'Conteo' }[p.datos.modo]}: ${esc(T.productos.get(p.datos.id)?.n || 'producto')}`, producto: () => `${p.datos.id ? 'Cambio en ' : 'Producto nuevo: '}${esc(p.datos.cambios.nombre || T.productos.get(p.datos.id)?.n || 'producto')}` })[p.tipo]();

// Conectar la caja: el código dura 15 minutos y sirve una vez.
function pintarConectar(z) {
  if (z.dataset.html === 'conectar') return;
  z.dataset.html = 'conectar';
  z.innerHTML = `<h1>Conecta tu tienda</h1><section class="panel separa ti-conectar"><p>Une tu caja de Marchante con Atelier para vender y ver tu tienda desde el celular. No se comparte ninguna contraseña.</p>
    <ol><li>En la computadora de la tienda abre Marchante y entra como administrador/a.</li><li>Ve a <b>Configuración</b> y luego a <b>Atelier</b>.</li><li>Genera aquí un código y escríbelo allá.</li></ol>
    <div id="ti-codigo"><button class="boton primario grande" data-codigo>Generar código</button></div></section>`;
}
async function generarCodigo(zona) {
  const r = await rpcTienda('tienda_codigo');
  zona.innerHTML = `<p class="ti-codigo">${esc(r.codigo)}</p><p class="tenue chica">Vence a las ${horaDe(r.vence)} y sirve una sola vez. No lo compartas. Esta pantalla cambia sola cuando la caja se conecte.</p><button class="boton chico" data-codigo>Generar otro</button>`;
  clearTimeout(T.reloj); T.reloj = setTimeout(refrescarTienda, 4000);
}
function moverDia(n) {
  const d = new Date((T.fecha || T.estado.hoy) + 'T12:00'); d.setDate(d.getDate() + n);
  ponerDia(d.toLocaleDateString('sv-SE'));
}
function ponerDia(f) { if (!f || f > T.estado.hoy) return; T.fecha = f === T.estado.hoy ? null : f; refrescarTienda(); }

// ---------- Ventas: detalle y comprobante ----------
const renglonesHtml = (l) => `<ul class="ti-lista ti-renglones">${l.map((r) => `<li><div><b>${esc(r.n)}</b><span class="tenue chica">${cuanto(r.c)} ${UNIDAD_TXT[r.u] || ''} × ${pesos(r.p)}${r.d ? `. ${esc(r.promo || 'Promoción')}: −${pesos(r.d)}` : ''}</span></div><span>${pesos(r.i)}</span></li>`).join('')}</ul>`;
function comprobante(v) {
  return [cfg('nombre_taller') || 'Tu tienda', v.folio ? `Folio ${v.folio}` : '', new Date(v.fecha).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' }), '',
    ...v.renglones.flatMap((r) => [`${cuanto(r.c)} ${UNIDAD_TXT[r.u] || ''} ${r.n}: ${pesos(r.i)}`, ...(r.d ? [`   (${r.promo || 'Promoción'}, ahorras ${pesos(r.d)})`] : [])]),
    '', `Total: ${pesos(v.total)}`, `Pago: ${v.pagos.map((g) => FORMA_PAGO[g.m]).join(' y ')}`, ...(v.cambio ? [`Cambio: ${pesos(v.cambio)}`] : []), '', 'Gracias por tu compra.'].filter((x, i, a) => x !== '' || a[i - 1] !== '').join('\n');
}
async function compartirVenta(v) {
  const texto = comprobante(v);
  if (navigator.share) { try { await navigator.share({ text: texto }); } catch { /* lo cerró */ } return; }
  try { await navigator.clipboard.writeText(texto); aviso('Comprobante copiado. Pégalo donde quieras enviarlo.', 'ok'); } catch { aviso('No se pudo copiar.', 'roja'); }
}
function verVentaTienda(folio) {
  const v = T.dia?.ventas.find((x) => x.folio === folio);
  if (!v) return;
  const m = abrirModal(`<h2>Venta ${v.folio}</h2><p class="tenue chica">${new Date(v.fecha).toLocaleString('es-MX', { dateStyle: 'long', timeStyle: 'short' })}${v.cajero ? '. ' + esc(v.cajero) : ''}</p>${v.cancelada ? '<p class="alerta roja">Esta venta se canceló en la caja.</p>' : ''}${renglonesHtml(v.renglones)}
    <div class="entre ti-total"><span>Total</span><b>${pesos(v.total)}</b></div><p class="tenue chica">${v.pagos.map((g) => `${FORMA_PAGO[g.m]} ${pesos(g.x)}`).join(', ')}</p><div class="fila fin separa"><button class="boton" id="ti-comp">Compartir comprobante</button></div>`);
  $('#ti-comp', m).onclick = () => compartirVenta(v);
}

// ==================== Pedidos a la caja ====================
// Espera a que la caja conteste. Regresa el pedido resuelto, o null si tarda (sigue su camino solo).
async function esperarPedido(id, segundos = 25) {
  const fin = Date.now() + segundos * 1000;
  while (Date.now() < fin) {
    await new Promise((r) => setTimeout(r, 1200));
    try { const p = await rpcTienda('tienda_pedido', { p_id: id }); if (p && p.estado !== 'espera') return p; } catch { /* se intenta otra vez */ }
  }
  return null;
}
// Cambios de producto y existencias: se manda, se espera y se dice cómo quedó.
async function pedirCambio(tipo, datos, boton, bien) {
  const id = boton.dataset.pedido || (boton.dataset.pedido = crypto.randomUUID()); // si se corta el internet, volver a tocar repite el mismo
  const antes = boton.textContent;
  boton.disabled = true; boton.textContent = 'Guardando…';
  try {
    await rpcTienda('tienda_pedir', { p_id: id, p_tipo: tipo, p_datos: datos });
    const p = await esperarPedido(id);
    delete boton.dataset.pedido;
    if (!p) { cerrarModal(); aviso('La caja está tardando. El cambio ya quedó anotado y se aplicará solo.', ''); } else if (p.estado === 'hecho') { cerrarModal(); aviso(bien, 'ok'); } else {
      if (yo.rol === 'admin') await rpcTienda('tienda_revisar', { p_id: id, p_accion: 'descartar' }).catch(() => {}); // ya lo está viendo aquí: se corrige y se manda uno nuevo
      throw new Error(p.error || 'La caja no pudo guardar el cambio.');
    }
    refrescarTienda();
  } catch (e) { if (e.negado) delete boton.dataset.pedido; aviso(e.message, 'roja'); } finally { boton.disabled = false; boton.textContent = antes; }
}

// ==================== Vender ====================
function precioRenglon(p, c, u) {
  const precio = u === 1 ? p.xp : p.p, bruto = Math.floor((c * precio + 500) / 1000), hoy = T.estado?.hoy || hoyISO();
  let d = 0, promo = '';
  for (const x of T.estado?.promos || []) {
    if (x.p !== p.id || (x.d && x.d > hoy) || (x.h && x.h < hoy)) continue;
    const pz = Math.floor(c / 1000), a = Math.floor(x.a / 100);
    const v = x.t === 0 ? Math.floor((bruto * x.a + 5000) / 10000) : u !== 0 ? 0 : x.t === 1 ? Math.floor(pz / a) * Math.floor((x.a - x.b) / 100) * precio : Math.max(0, Math.floor(pz / a) * (a * precio - x.b));
    if (v > d) { d = v; promo = x.n; }
  }
  return { p: precio, d, promo, i: bruto - d };
}
const lineasCarrito = () => T.carrito.map((r) => { const p = T.productos.get(r.id); return p && !(r.u === 1 && !p.xp) ? { ...r, producto: p, n: p.n, ...precioRenglon(p, r.c, r.u) } : null; }).filter(Boolean);
const totalCarrito = () => lineasCarrito().reduce((s, r) => s + r.i, 0);
const guardarCarrito = () => metaPoner('tienda_carrito', { de: yo.id, lineas: T.carrito }).catch(() => {});
function buscarProductos(texto, lista = [...T.productos.values()]) {
  const b = sinAcentos(texto).trim().split(/\s+/).filter(Boolean);
  return lista.filter((p) => { const t = sinAcentos(`${p.n} ${p.c} ${p.cp || ''}`); return b.every((x) => t.includes(x)); }).sort((a, c) => a.n.localeCompare(c.n, 'es'));
}
function porCodigo(codigo) {
  const c = codigo.trim().toLowerCase(), otros = [c, c.length === 13 && c[0] === '0' ? c.slice(1) : '', c.length === 12 ? '0' + c : '']; // UPC-A y EAN-13 son el mismo código con un cero
  for (const p of T.productos.values()) { if (otros.includes((p.c || '').toLowerCase()) && p.c) return { p, u: p.t === 1 ? 2 : 0 }; if (p.cp && otros.includes(p.cp.toLowerCase())) return { p, u: 1 }; }
  return null;
}
const volverVender = () => `<a href="#/${sinPiezas() ? '' : 'tienda'}" class="tenue volver solo-cel">← ${sinPiezas() ? 'Inicio' : 'Tienda'}</a>`; // en el celular, Vender no lleva el menú de abajo
function vistaVender() {
  T.filtro = '';
  const r = abrirTienda('vender', `${volverVender()}<div class="entre"><h1>Vender</h1><span id="ti-caja"></span></div><div id="ti-cola"></div><div class="ti-vender"><section><div class="ti-buscar"><input type="search" id="ti-q" placeholder="Nombre o código" autocomplete="off" enterkeyhint="search" aria-label="Buscar producto"><button type="button" class="boton" id="ti-camara" aria-label="Leer código con la cámara">${ICO_CODIGO}<span>Código</span></button></div><div id="ti-res"><p class="tenue">Cargando productos…</p></div></section><section class="panel ti-carrito" id="ti-car"></section></div><div class="ti-barra" id="ti-barra" hidden></div>`);
  metaLeer('tienda_carrito').then((g) => { if (g?.de === yo.id && !T.carrito.length) { T.carrito = g.lineas; pintarVender(); } }).catch(() => {});
  subirVentas();
  if (matchMedia('(pointer: fine)').matches) $('#ti-q')?.focus();
  return r;
}
const ICO_CODIGO = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M8 8.5v7M11 8.5v7M13.5 8.5v7M16 8.5v7"/></svg>';
function pintarVender() {
  if (!$('#ti-res')) return;
  if (T.estado?.ligada === false) { app.innerHTML = `${volverVender()}<h1>Vender</h1>${sinCaja()}`; return; }
  $('#ti-caja').innerHTML = estadoCaja();
  const g = $('#ti-cola'), h = franjaGuardadas(); if (g.dataset.html !== h) { g.dataset.html = h; g.innerHTML = h; }
  pintarResultados(); pintarCarrito();
}
function pintarResultados() {
  const hay = buscarProductos(T.filtro), z = $('#ti-res');
  const html = !T.productos.size ? `<p class="tenue">${T.estado ? 'La caja todavía no sube productos.' : esc(T.error || 'Cargando productos…')}</p>` : hay.length ? `<div class="ti-productos">${hay.slice(0, 60).map((p) => { const lleva = T.carrito.filter((r) => r.id === p.id).reduce((s, r) => s + usaMilesimas(p, r), 0), hayE = quedan(p); return `<button type="button" data-agregar="${p.id}" class="${lleva ? 'lleva' : ''}"><b>${esc(p.n)}</b><span class="ti-precio">${pesos(p.p)}${p.t === 1 ? ' <small>kg</small>' : ''}</span><span class="chica ${hayE <= 0 || lleva > hayE ? 'ti-cero' : 'tenue'}">${hayE <= 0 ? 'Sin existencia' : 'Hay ' + cuanto(hayE)}${lleva ? `. Llevas ${cuanto(lleva)}` : ''}</span></button>`; }).join('')}</div>${hay.length > 60 ? '<p class="tenue chica separa">Escribe el nombre para ver más.</p>' : ''}` : `<p class="tenue">No hay productos con «${esc(T.filtro)}».</p>`;
  if (z.dataset.html !== html) { z.dataset.html = html; z.innerHTML = html; }
}
function pintarCarrito() {
  const l = lineasCarrito(), total = totalCarrito(), z = $('#ti-car'), b = $('#ti-barra'), piezas = l.reduce((s, r) => s + (r.producto.t === 1 ? 1 : r.c / 1000), 0);
  if (!z) return;
  const html = `<div class="entre"><h2>Venta</h2>${l.length ? '<button class="boton chico" data-vaciar>Vaciar</button>' : ''}</div>${l.length ? `<ul class="ti-lista">${l.map((r) => { const usa = usaMilesimas(r.producto, r), hayE = quedan(r.producto); return `<li><div><b>${esc(r.n)}</b><span class="tenue chica">${pesos(r.p)} ${r.u === 1 ? `paquete de ${r.producto.pp}` : r.u === 2 ? 'por kg' : 'c/u'}${r.d ? `. ${esc(r.promo)}: −${pesos(r.d)}` : ''}</span>${usa > hayE ? `<span class="chica ti-cero">${hayE > 0 ? 'Solo quedan ' + cuanto(hayE) : 'Ya no queda en el sistema'}</span>` : ''}${r.producto.xp && r.u === 0 ? `<button class="ti-enlace" data-paquete="${r.id}">Cambiar a paquete (${pesos(r.producto.xp)})</button>` : r.u === 1 ? `<button class="ti-enlace" data-suelto="${r.id}">Cambiar a piezas</button>` : ''}</div>
      <span class="ti-pasos">${r.u === 2 ? `<button class="boton chico" data-kilos="${r.id}">${cuanto(r.c)} kg</button>` : `<button class="boton chico" data-menos="${r.id}:${r.u}" aria-label="Quitar uno">−</button><span>${cuanto(r.c)}</span><button class="boton chico" data-mas="${r.id}:${r.u}" aria-label="Agregar uno">+</button>`}<b>${pesos(r.i)}</b></span></li>`; }).join('')}</ul><div class="entre ti-total"><span>Total</span><b>${pesos(total)}</b></div><button class="boton primario grande ti-cobrar" data-cobrar>Cobrar</button>` : '<p class="tenue">Toca un producto o lee su código para agregarlo.</p>'}`;
  if (z.dataset.html !== html) { z.dataset.html = html; z.innerHTML = html; }
  b.hidden = !l.length;
  b.innerHTML = l.length ? `<button type="button" class="ti-ver" data-ver><b>${pesos(total)}</b><span>${cuanto(piezas * 1000)} ${piezas === 1 ? 'artículo' : 'artículos'}, ver venta</span></button><button class="boton grande" data-cobrar>Cobrar</button>` : '';
}
function agregar(p, u = p.t === 1 ? 2 : 0) {
  if (u === 2) return pedirKilos(p);
  const r = T.carrito.find((x) => x.id === p.id && x.u === u);
  if (r) r.c += 1000; else T.carrito.push({ id: p.id, u, c: 1000 });
  guardarCarrito(); pintarVender();
}
function cambiarCantidad(id, u, c) {
  T.carrito = T.carrito.map((r) => (r.id === id && r.u === u ? { ...r, c } : r)).filter((r) => r.c > 0);
  guardarCarrito(); pintarVender();
}
function pedirKilos(p) {
  const ya = T.carrito.find((x) => x.id === p.id);
  const m = abrirModal(`<h2>${esc(p.n)}</h2><p class="tenue">${pesos(p.p)} por kilo. Hay ${cuanto(Math.max(0, quedan(p)))} kg.</p><form class="rejilla"><label>Kilos<input name="kilos" inputmode="decimal" autocomplete="off" value="${ya ? ya.c / 1000 : ''}" placeholder="0.250"></label><label>O cuánto dinero<input name="dinero" inputmode="decimal" autocomplete="off" placeholder="$20"></label><div class="fila fin ancho">${ya ? '<button type="button" class="boton peligro" data-quitar>Quitar</button>' : ''}<button class="boton primario">Agregar</button></div></form>`);
  const f = $('form', m);
  f.kilos.oninput = () => { f.dinero.value = ''; }; f.dinero.oninput = () => { const n = leerNumero(f.dinero.value); f.kilos.value = n > 0 ? Math.round((n * 100 * 1000) / p.p) / 1000 : ''; };
  f.onsubmit = (e) => {
    e.preventDefault();
    const c = Math.round((leerNumero(f.kilos.value) || 0) * 1000);
    if (!(c > 0) || c > 1e6) return aviso('Escribe cuántos kilos lleva.', 'roja');
    T.carrito = T.carrito.filter((x) => x.id !== p.id).concat({ id: p.id, u: 2, c });
    guardarCarrito(); cerrarModal(); pintarVender();
  };
  const q = $('[data-quitar]', m); if (q) q.onclick = () => { cerrarModal(); cambiarCantidad(p.id, 2, 0); };
  f.kilos.focus();
}

function abrirCobro() {
  const l = lineasCarrito(), total = totalCarrito(), faltan = noAlcanzan(l);
  if (!l.length) return;
  if (total <= 0) return aviso('El total no puede ser cero.', 'roja');
  const billetes = [2000, 5000, 10000, 20000, 50000, 100000].filter((x) => x > total).slice(0, 3);
  const m = abrirModal(`<div class="ti-cobro"><p class="tenue">Total</p><p class="ti-grande">${pesos(total)}</p>${T.error || navigator.onLine === false ? '<p class="alerta">Este teléfono no tiene conexión. La venta queda guardada aquí y se sube sola cuando vuelva.</p>' : T.estado && !T.estado.conectada ? `<p class="alerta">${sinCajaTxt(T.estado)} La venta queda guardada y entra sola cuando vuelva.</p>` : ''}${faltan.length ? `<p class="alerta roja">${faltan.map(esc).join('. ')}. Revisa que sí lo tengas antes de cobrar.</p>` : ''}
    <fieldset class="ti-metodos"><legend>Cómo paga</legend>${[0, 1, 2].map((x) => `<label><input type="radio" name="m" value="${x}" ${x ? '' : 'checked'}><span>${FORMA_PAGO[x]}</span></label>`).join('')}</fieldset>
    <div data-efectivo><label>Con cuánto paga<input id="ti-recibe" inputmode="decimal" autocomplete="off" placeholder="Exacto"></label><div class="fila">${`<button type="button" class="chip" data-billete="${total}">Exacto</button>`}${billetes.map((b) => `<button type="button" class="chip" data-billete="${b}">${pesos(b).replace('.00', '')}</button>`).join('')}</div><p class="ti-cambio" aria-live="polite"></p></div>
    <p class="tenue chica" data-otro hidden>Cobra ${pesos(total)} en tu terminal o confirma la transferencia antes de terminar.</p>
    <button class="boton primario grande ti-cobrar" id="ti-fin">Terminar venta</button></div>`);
  const met = () => Number($('input[name=m]:checked', m).value), campo = $('#ti-recibe', m), recibe = () => { const n = leerNumero(campo.value); return campo.value.trim() === '' ? total : Number.isNaN(n) ? NaN : Math.round(n * 100); };
  const pinta = () => { const ef = met() === 0, r = recibe(); $('[data-efectivo]', m).hidden = !ef; $('[data-otro]', m).hidden = ef; $('.ti-cambio', m).innerHTML = !ef ? '' : Number.isNaN(r) ? 'Escribe solo números.' : r < total ? `Faltan ${pesos(total - r)}` : r > total ? `Cambio <b>${pesos(r - total)}</b>` : ''; };
  m.oninput = pinta;
  m.querySelectorAll('[data-billete]').forEach((b) => { b.onclick = () => { campo.value = Number(b.dataset.billete) / 100; pinta(); }; });
  $('#ti-fin', m).onclick = async (ev) => {
    const ef = met() === 0, r = ef ? recibe() : total;
    if (!(r >= total)) return aviso(ef ? 'El efectivo no alcanza.' : 'Revisa el pago.', 'roja');
    if (r > 1e9) return aviso('Revisa con cuánto paga.', 'roja');
    ev.target.disabled = true;
    try { await cobrarVenta({ id: crypto.randomUUID(), de: yo.id, cobrada: Date.now(), cambio: r - total, datos: { total, renglones: l.map(({ id, c, u, n, p, d, promo, i }) => ({ id, c, u, n, p, d, promo, i })), pagos: [{ m: met(), x: r }] } }); } catch (e) {
      ev.target.disabled = false; aviso(`No se pudo guardar la venta en este teléfono: ${e.message}`, 'roja');
    }
  };
  pinta();
}
// Primero queda en el teléfono y después se manda: si se corta el internet nada se pierde, y repetir el mismo número nunca cobra dos veces.
async function anotarVentas(fn) {
  await cambiarVentas(fn);
  T.cola = (await ventasSinSubir()).filter((v) => v.de === yo.id);
  estadoSync.pendientes = await contarPendientes().catch(() => estadoSync.pendientes);
  avisarSync();
}
// «cobrada»: el cliente ya se fue. El servidor la guarda aunque el precio haya cambiado (la deja por revisar) y con la hora en que se cobró.
const mandarVenta = (v, cobrada, ms) => rpcTienda('tienda_pedir', { p_id: v.id, p_tipo: 'venta', p_datos: { ...v.datos, ...(cobrada ? { cobrada: true, atraso_s: Math.max(0, Math.round((Date.now() - (v.cobrada || Date.now())) / 1000)) } : {}) } }, ms);
const textoAgotados = (l) => (l?.length ? `<p class="alerta">Revisa que sí lo tengas. ${l.map((x) => `De ${esc(x.n)} ${x.queda < 0 ? `faltan ${cuanto(-x.queda)}` : 'ya no queda'}`).join('. ')}.</p>` : '');
async function cobrarVenta(v) {
  let mio = null;
  const pantalla = (h) => { const m = abrirModal(`<div class="ti-cobro ti-fin">${h}</div>`); mio = m.firstElementChild; const c = $('[data-cerrar]', m); if (c) c.onclick = cerrarModal; return m; };
  const aLaVista = () => modal().open && modal().firstElementChild === mio;
  await anotarVentas((l) => [...l, v]); // si el teléfono no pudo guardarla, aquí se detiene y no se dice que quedó
  const carrito = T.carrito, { total, renglones, pagos } = v.datos;
  T.carrito = []; guardarCarrito(); pintarVender();
  const cambio = v.cambio ? `<p class="ti-grande"><small>Cambio</small> ${pesos(v.cambio)}</p>` : '';
  const recibo = { fecha: v.cobrada, total, renglones, pagos, cambio: v.cambio };
  const nueva = '<button class="boton primario grande ti-cobrar" data-cerrar>Nueva venta</button><button class="boton grande ti-cobrar" data-compartir>Compartir comprobante</button>';
  const conRecibo = (m, folio) => { $('[data-compartir]', m).onclick = () => compartirVenta({ ...recibo, folio }); };
  pantalla('<div class="carga-giro" aria-hidden="true"></div><p>Guardando la venta…</p>');
  let p;
  try { p = await mandarVenta(v, false, 9_000); } catch (e) {
    if (e.negado && aLaVista() && !T.carrito.length) { // contestó que no y el cliente sigue ahí: se corrige y se cobra de nuevo
      await anotarVentas((l) => l.filter((x) => x.id !== v.id));
      T.carrito = carrito; guardarCarrito(); cerrarModal(); aviso(e.message, 'roja'); refrescarTienda();
      return;
    }
    await anotarVentas((l) => l.map((x) => (x.id === v.id ? { ...x, suelta: true } : x)));
    pintarVender();
    if (!aLaVista()) return aviso(`La venta de ${pesos(total)} quedó guardada en este teléfono. Se sube sola.`);
    conRecibo(pantalla(`<h2>Venta guardada en este teléfono</h2>${cambio}<p>No hay conexión. Se sube sola cuando vuelva el internet: no la cobres otra vez.</p>${nueva}`));
    return;
  }
  await anotarVentas((l) => l.filter((x) => x.id !== v.id));
  if (T.estado?.pedidos && !T.estado.pedidos.some((x) => x.id === p.id)) T.estado.pedidos.push(p);
  pintarVender();
  const ojo = textoAgotados(p.agotados);
  if (aLaVista()) pantalla(`<h2>Venta guardada</h2>${cambio}${ojo}<p class="tenue">Avisando a la caja…</p><button class="boton grande ti-cobrar" data-cerrar>Nueva venta</button>`);
  const listo = p.estado === 'espera' ? await esperarPedido(v.id) : p;
  refrescarTienda();
  if (!aLaVista()) { if (listo?.estado === 'rechazado') aviso(`La caja no aceptó la venta de ${pesos(total)}: ${listo.error}. Está en Inicio, por revisar.`, 'roja'); return; }
  if (listo?.estado === 'rechazado') { pantalla(`<h2>La caja no la aceptó</h2><p class="alerta roja">${esc(listo.error || '')}</p><p>La venta de ${pesos(total)} quedó en Inicio, en «Por revisar». No la vuelvas a cobrar.</p><button class="boton primario grande ti-cobrar" data-cerrar>Entendido</button>`); return; }
  conRecibo(pantalla(`<h2>${listo ? `Venta lista, folio ${listo.resultado.folio}` : 'Venta guardada'}</h2>${cambio}${ojo}<p class="tenue">${listo ? 'El inventario de la caja ya se actualizó.' : 'La caja está tardando en contestar. La venta entrará sola; no la repitas.'}</p>${nueva}`), listo?.resultado?.folio);
}
// Sube en orden las ventas que quedaron en el teléfono. Una que el servidor no acepta se queda aquí con su motivo, sin detener a las demás.
const ultimoIntento = new Map();
async function subirVentas(ya = false) {
  if (T.subiendo || !yo || !vendeTienda()) return;
  T.subiendo = true;
  let subidas = 0, revisar = 0, faltan = [];
  try {
    await leerTiendaGuardada();
    for (const v of T.cola) {
      if (!v.suelta && v.cobrada && Date.now() - v.cobrada < 20_000) continue; // se está mandando en este momento
      if (!ya && v.error && Date.now() - (ultimoIntento.get(v.id) || 0) < 60_000) continue;
      ultimoIntento.set(v.id, Date.now());
      let p;
      try { p = await mandarVenta(v, true); } catch (e) {
        if (!e.negado) break; // sigue sin internet
        if (v.error !== e.message) await anotarVentas((l) => l.map((x) => (x.id === v.id ? { ...x, suelta: true, error: e.message } : x)));
        continue;
      }
      await anotarVentas((l) => l.filter((x) => x.id !== v.id));
      if (T.estado?.pedidos && !T.estado.pedidos.some((x) => x.id === p.id)) T.estado.pedidos.push(p);
      subidas++; if (p.estado === 'rechazado') revisar++; faltan = faltan.concat(p.agotados || []);
    }
  } catch (e) { console.error(e); } finally { T.subiendo = false; }
  if (!subidas) return;
  aviso(`${subidas === 1 ? 'Se subió 1 venta que estaba' : `Se subieron ${subidas} ventas que estaban`} en este teléfono.${revisar ? ` ${revisar === 1 ? 'Una quedó' : `${revisar} quedaron`} por revisar en Inicio.` : ''}${faltan.length ? ` No alcanzó el inventario de ${[...new Set(faltan.map((x) => x.n))].join(', ')}.` : ''}`, revisar || faltan.length ? 'roja' : 'ok');
  refrescarTienda();
}
window.addEventListener('online', () => setTimeout(subirVentas, 1500));
setInterval(() => { if (T.cola.length && !document.hidden) subirVentas(); }, 20_000);
// Lo que falta por subir, a la vista en Inicio y en Vender.
// En Vender solo una franja: la lista completa estorbaría para encontrar los productos.
function franjaGuardadas() {
  const n = T.cola.length, mal = T.cola.some((v) => v.error);
  return n ? `<div class="alerta ti-franja"><span><b>${n === 1 ? '1 venta guardada' : `${n} ventas guardadas`} en este teléfono</b> (${pesos(T.cola.reduce((s, v) => s + v.datos.total, 0))}). ${mal ? 'Alguna no se pudo subir: <a href="#/tienda">revisa el motivo</a>.' : 'Ya están cobradas y se suben solas.'}</span><button class="boton chico" data-subir>Subir ahora</button></div>` : '';
}
function ventasGuardadasHtml() {
  if (!T.cola.length) return '';
  const n = T.cola.length;
  return `<section class="panel ti-guardadas"><div class="entre"><h2>${n === 1 ? '1 venta guardada' : `${n} ventas guardadas`} en este teléfono</h2><button class="boton chico" data-subir>Subir ahora</button></div><p class="tenue chica">Ya están cobradas y se suben solas cuando haya internet. No las cobres otra vez ni cierres sesión.</p>
    <ul class="ti-lista">${T.cola.map((v) => `<li><div><b>${pesos(v.datos.total)}</b>${v.cobrada ? `<span class="tenue chica">${fFecha(new Date(v.cobrada).toLocaleDateString('sv-SE'))}, ${horaDe(v.cobrada)}</span>` : ''}${v.error ? `<span class="chica ti-cero">${esc(v.error)}</span>` : ''}</div>${v.error ? `<button class="boton chico" data-olvidar="${v.id}">Quitar</button>` : ''}</li>`).join('')}</ul></section>`;
}
function quitarVenta(id) {
  const v = T.cola.find((x) => x.id === id);
  if (!v) return;
  const m = abrirModal(`<h2>Quitar esta venta</h2><p>La venta de ${pesos(v.datos.total)} no se guardará en la caja ni bajará del inventario. Hazlo solo si ya la registraste de otra forma.</p>${renglonesHtml(v.datos.renglones.map((r) => ({ n: T.productos.get(r.id)?.n || 'Producto', p: 0, i: 0, ...r })))}<div class="fila fin separa"><button class="boton" data-no>Conservar</button><button class="boton peligro" data-si>Quitar</button></div>`);
  $('[data-no]', m).onclick = cerrarModal;
  $('[data-si]', m).onclick = async () => { await anotarVentas((l) => l.filter((x) => x.id !== id)); cerrarModal(); refrescarTienda(); };
}

// ---------- Mi corte ----------
function abrirCorte() {
  if (T.cola.length) return aviso('Primero deben subir las ventas guardadas en este teléfono. Conéctate a internet y luego haz el corte.', 'roja');
  const t = T.estado.turno;
  const m = abrirModal(`<h2>Hacer mi corte</h2><p class="tenue">Cuenta el efectivo de tus ventas con el celular desde las ${horaDe(t.apertura)} del ${fFecha(t.dia)}. La diferencia se ve al terminar.</p><form><label>Efectivo que tienes<input name="contado" inputmode="decimal" autocomplete="off" required placeholder="$0.00"></label><div class="fila fin separa"><button class="boton primario">Cerrar corte</button></div></form>`);
  $('form', m).onsubmit = async (e) => {
    e.preventDefault();
    const n = leerNumero(e.target.contado.value), b = $('.primario', m);
    if (n == null || Number.isNaN(n) || n < 0) return aviso('Escribe cuánto efectivo tienes (puede ser 0).', 'roja');
    const id = b.dataset.pedido || (b.dataset.pedido = crypto.randomUUID());
    b.disabled = true; b.textContent = 'Cerrando…';
    try {
      await rpcTienda('tienda_pedir', { p_id: id, p_tipo: 'corte', p_datos: { contado: Math.round(n * 100), turno: t.id } });
      const p = await esperarPedido(id);
      if (p?.estado === 'rechazado') throw Object.assign(new Error(p.error), { negado: true });
      refrescarTienda();
      if (!p) { cerrarModal(); return aviso('La caja está tardando. Tu corte ya quedó anotado y se cerrará solo.'); }
      const d = p.resultado.contado - p.resultado.esperado;
      abrirModal(`<div class="ti-cobro ti-fin"><h2>${d ? (d > 0 ? 'Sobran' : 'Faltan') + ' ' + pesos(Math.abs(d)) : 'Tu corte cuadra'}</h2><p>Contaste ${pesos(p.resultado.contado)}. Debía haber ${pesos(p.resultado.esperado)}.</p></div>`);
    } catch (x) { if (x.negado) delete b.dataset.pedido; b.disabled = false; b.textContent = 'Cerrar corte'; aviso(x.message, 'roja'); }
  };
}

// ==================== Productos ====================
function vistaProductos() {
  T.filtro = ''; T.cual = /agotarse/.test(location.hash) ? 'agotarse' : 'todos';
  return abrirTienda('productos', `<div class="entre"><h1>Productos</h1><span id="ti-caja"></span></div>
    <div class="ti-buscar separa"><input type="search" id="ti-q" placeholder="Nombre o código" autocomplete="off" aria-label="Buscar producto"><button type="button" class="boton" id="ti-camara" aria-label="Leer código con la cámara">${ICO_CODIGO}<span>Código</span></button></div><div class="entre ti-filtros"><div class="fila" id="ti-filtros"></div>${yo.rol === 'admin' ? '<button class="boton primario" data-nuevo aria-label="Nuevo producto">Nuevo</button>' : ''}</div><div id="ti-lista"><p class="tenue">Cargando productos…</p></div>`);
}
function pintarProductos() {
  const z = $('#ti-lista');
  if (!z) return;
  if (T.estado?.ligada === false) { app.innerHTML = `<h1>Productos</h1>${sinCaja()}`; return; }
  $('#ti-caja').innerHTML = estadoCaja();
  const todos = [...T.productos.values()], faltan = todos.filter(porAgotarse);
  $('#ti-filtros').innerHTML = [['todos', 'Todos', todos.length], ['agotarse', 'Por agotarse', faltan.length]].map(([k, t, n]) => `<button class="chip ${T.cual === k ? 'activo' : ''}" data-cual="${k}" aria-pressed="${T.cual === k}">${t} (${n})</button>`).join('');
  const hay = buscarProductos(T.filtro, T.cual === 'agotarse' ? faltan : todos);
  const html = hay.length ? `<ul class="ti-lista panel">${hay.slice(0, 150).map((p) => `<li><button type="button" data-ficha="${p.id}"><span><b>${esc(p.n)}</b><span class="tenue chica">${esc(p.c)}${p.xp ? `. Paquete de ${p.pp}: ${pesos(p.xp)}` : ''}</span></span><span class="ti-der"><b>${pesos(p.p)}</b><span class="chica ${porAgotarse(p) ? 'ti-cero' : 'tenue'}">${existenciaTxt(p)}</span></span></button></li>`).join('')}</ul>${hay.length > 150 ? '<p class="tenue chica">Se muestran 150. Escribe para buscar los demás.</p>' : ''}` : `<p class="panel vacio">${T.filtro ? `No hay productos con «${esc(T.filtro)}».` : T.cual === 'agotarse' ? 'Todo tiene existencia suficiente.' : 'La caja todavía no tiene productos.'}</p>`;
  if (z.dataset.html !== html) { z.dataset.html = html; z.innerHTML = html; }
}
function verProducto(p) {
  const mueve = ['admin', 'supervisora'].includes(yo.rol), admin = yo.rol === 'admin';
  const m = abrirModal(`<h2>${esc(p.n)}</h2><dl class="ti-formas"><dt>Código</dt><dd>${esc(p.c)}</dd><dt>Precio</dt><dd>${pesos(p.p)}${p.t === 1 ? ' por kg' : ''}</dd>${p.xp ? `<dt>Paquete de ${p.pp}</dt><dd>${pesos(p.xp)}</dd>` : ''}${admin ? `<dt>Costo</dt><dd>${p.k ? pesos(p.k) : 'Sin capturar'}</dd>` : ''}<dt>Existencia</dt><dd>${existenciaTxt(p)}</dd><dt>Mínimo</dt><dd>${cuanto(p.m)}</dd></dl>
    ${mueve ? `<form class="ti-mover"><h2>Mover existencia</h2><fieldset class="ti-metodos"><legend>Qué pasó</legend>${[['entrada', 'Llegó'], ['salida', 'Salió'], ['conteo', 'Conté']].map(([k, t], i) => `<label><input type="radio" name="modo" value="${k}" ${i ? '' : 'checked'}><span>${t}</span></label>`).join('')}</fieldset><div class="rejilla"><label><span data-et>Cuánto llegó</span><input name="c" inputmode="decimal" autocomplete="off" required></label><label data-motivo>Motivo (opcional)<input name="motivo" maxlength="80" placeholder="Compra, merma, uso propio"></label></div><div class="fila fin separa">${admin ? '<button type="button" class="boton" data-editar>Editar producto</button>' : ''}<button class="boton primario">Guardar movimiento</button></div></form>` : ''}`);
  if (!mueve) return;
  const f = $('.ti-mover', m);
  f.onchange = () => { $('[data-et]', f).textContent = { entrada: 'Cuánto llegó', salida: 'Cuánto salió', conteo: 'Cuánto hay en total' }[f.modo.value]; $('[data-motivo]', f).hidden = f.modo.value === 'conteo'; };
  f.onsubmit = (e) => {
    e.preventDefault();
    const n = leerNumero(f.c.value), c = Math.round((n || 0) * 1000);
    if (n == null || Number.isNaN(n) || n < 0 || (!c && f.modo.value !== 'conteo')) return aviso('Escribe la cantidad.', 'roja');
    if (p.t === 0 && c % 1000) return aviso('Este producto se maneja por piezas completas.', 'roja');
    pedirCambio('existencia', { id: p.id, modo: f.modo.value, c, motivo: f.motivo.value }, $('.primario', f), 'Listo. La caja ya tiene la existencia nueva.');
  };
  const b = $('[data-editar]', m); if (b) b.onclick = () => editarProducto(p);
}
function editarProducto(p, codigo = '') {
  const nuevo = !p, d = p || { t: 0, c: codigo };
  const din = (v) => (v == null || v === '' ? '' : (v / 100).toFixed(2));
  const m = abrirModal(`<h2>${nuevo ? 'Nuevo producto' : 'Editar producto'}</h2><form class="rejilla" novalidate>
    <label class="ancho">Nombre<input name="nombre" maxlength="120" value="${esc(d.n || '')}"></label>
    <label class="ancho">Código<span class="ti-buscar"><input name="codigo" maxlength="60" autocomplete="off" value="${esc(d.c || '')}"><button type="button" class="boton" data-leer aria-label="Leer código con la cámara">${ICO_CODIGO}</button></span></label>
    ${nuevo ? '<label class="ancho">Se vende por<select name="tipo"><option value="0">Pieza</option><option value="1">Kilo (a granel)</option></select></label>' : ''}
    <label>Precio de venta<input name="precio" inputmode="decimal" value="${din(d.p)}"></label><label>Costo<input name="costo" inputmode="decimal" value="${din(d.k)}"></label>
    ${nuevo ? '<label>Existencia que hay<input name="existencia" inputmode="decimal" placeholder="0"></label>' : ''}<label>Avisar cuando queden<input name="minimo" inputmode="decimal" value="${d.m ? d.m / 1000 : ''}" placeholder="0"></label>
    <details class="ancho" data-paq ${d.xp ? 'open' : ''}><summary>También se vende por paquete</summary><div class="rejilla"><label>Piezas por paquete<input name="piezas" inputmode="numeric" value="${d.pp || ''}"></label><label>Precio del paquete<input name="precio_paquete" inputmode="decimal" value="${din(d.xp)}"></label><label class="ancho">Código del paquete (opcional)<input name="codigo_paquete" maxlength="60" autocomplete="off" value="${esc(d.cp || '')}"></label></div></details>
    <div class="fila fin ancho"><button class="boton primario">Guardar</button></div></form>`);
  const f = $('form', m);
  if (nuevo) f.tipo.onchange = () => { $('[data-paq]', f).hidden = f.tipo.value === '1'; };
  $('[data-leer]', m).onclick = async () => { const t = await escanearCodigo(); if (t) f.codigo.value = t; };
  f.onsubmit = (e) => {
    e.preventDefault();
    const num = (k, por) => { const n = leerNumero(f[k].value); return n == null ? null : Number.isNaN(n) || n < 0 ? NaN : Math.round(n * por); };
    const granel = (nuevo ? Number(f.tipo.value) : p.t) === 1;
    const v = { nombre: f.nombre.value.trim(), codigo: f.codigo.value.trim(), precio: num('precio', 100), costo: num('costo', 100) ?? 0, minimo: num('minimo', 1000) ?? 0, piezas_paquete: granel ? null : num('piezas', 1), precio_paquete: granel ? null : num('precio_paquete', 100), codigo_paquete: granel ? null : f.codigo_paquete.value.trim() || null };
    if (nuevo) { v.tipo = Number(f.tipo.value); v.existencia = num('existencia', 1000) ?? 0; }
    if (!v.nombre || !v.codigo) return aviso('Faltan el nombre o el código.', 'roja');
    if (Object.values(v).some((x) => Number.isNaN(x))) return aviso('Revisa los números.', 'roja');
    if (!v.precio) return aviso('Escribe el precio de venta.', 'roja');
    if (!!v.piezas_paquete !== !!v.precio_paquete) return aviso('Para el paquete escribe cuántas piezas trae y su precio.', 'roja');
    if (!v.piezas_paquete) v.piezas_paquete = v.precio_paquete = v.codigo_paquete = null;
    if (!granel && (v.minimo % 1000 || (v.existencia || 0) % 1000)) return aviso('Se vende por pieza: usa cantidades completas.', 'roja');
    const antes = p && { nombre: p.n, codigo: p.c, precio: p.p, costo: p.k ?? 0, minimo: p.m, piezas_paquete: p.pp ?? null, precio_paquete: p.xp ?? null, codigo_paquete: p.cp ?? null };
    const cambios = antes ? Object.fromEntries(Object.entries(v).filter(([k, x]) => x !== antes[k])) : v;
    if (!Object.keys(cambios).length) return cerrarModal();
    pedirCambio('producto', { id: p?.id || 0, cambios }, $('.primario', f), nuevo ? 'Producto guardado en la caja.' : 'Cambios guardados en la caja.');
  };
  if (nuevo) f.nombre.focus();
}

// ==================== Botones (un solo lugar: las pantallas se repintan) ====================
zonaTienda.addEventListener('click', async (e) => {
  if (!conTienda() || !EN_TIENDA()) return;
  const b = e.target.closest('button, [data-ver]');
  if (!b) return;
  const x = b.dataset, prod = (id) => T.productos.get(Number(id));
  try {
    if (x.agregar) agregar(prod(x.agregar));
    else if (x.mas || x.menos) { const [id, u] = (x.mas || x.menos).split(':').map(Number), r = T.carrito.find((k) => k.id === id && k.u === u); if (r) cambiarCantidad(id, u, r.c + (x.mas ? 1000 : -1000)); }
    else if (x.kilos) pedirKilos(prod(x.kilos));
    else if (x.paquete || x.suelto) { const id = Number(x.paquete || x.suelto); T.carrito = T.carrito.filter((r) => r.id !== id).concat({ id, u: x.paquete ? 1 : 0, c: 1000 }); guardarCarrito(); pintarVender(); }
    else if ('vaciar' in x) { T.carrito = []; guardarCarrito(); pintarVender(); }
    else if ('cobrar' in x) abrirCobro();
    else if ('ver' in x) $('#ti-car').scrollIntoView({ behavior: 'smooth', block: 'start' });
    else if (x.venta) verVentaTienda(Number(x.venta));
    else if (x.dia) moverDia(Number(x.dia));
    else if (x.ficha) verProducto(prod(x.ficha));
    else if (x.cual) { T.cual = x.cual; pintarProductos(); }
    else if ('subir' in x) { b.disabled = true; await subirVentas(true); b.disabled = false; if (T.cola.length) aviso(T.cola.some((v) => v.error) ? 'El servidor no aceptó alguna venta. Sigue guardada; revisa el motivo.' : 'Todavía no hay conexión. Las ventas siguen guardadas aquí.', 'roja'); T.vista === 'vender' ? pintarVender() : pintarInicioTienda(); }
    else if (x.olvidar) quitarVenta(x.olvidar);
    else if ('nuevo' in x) editarProducto();
    else if ('codigo' in x) { b.disabled = true; await generarCodigo($('#ti-codigo')); }
    else if (x.reintentar || x.descartar) { b.disabled = true; await rpcTienda('tienda_revisar', { p_id: x.reintentar || x.descartar, p_accion: x.reintentar ? 'reintentar' : 'descartar' }); aviso(x.reintentar ? 'Se mandó otra vez a la caja.' : 'Marcado como resuelto.', 'ok'); refrescarTienda(); }
    else if (b.id === 'ti-corte') abrirCorte();
    else if (b.id === 'ti-camara') { const t = await escanearCodigo(); if (t) codigoLeido(t); }
    else if (b.id === 'ti-otra') { const m = abrirModal('<h2>Conectar otra computadora</h2><p>La computadora nueva toma el lugar de la actual, que dejará de comunicarse con Atelier. Úsalo si cambiaste de equipo.</p><div id="ti-codigo"><button class="boton primario" data-gen>Generar código</button></div>'); $('[data-gen]', m).onclick = async (ev) => { ev.target.disabled = true; try { await generarCodigo($('#ti-codigo', m)); $('[data-codigo]', m)?.remove(); } catch (y) { ev.target.disabled = false; aviso(y.message, 'roja'); } }; }
    else if (b.id === 'ti-soltar') { const m = abrirModal('<h2>Desconectar la caja</h2><p>El celular dejará de vender y de ver esta tienda. En la computadora no se borra nada y puedes volver a conectarla.</p><div class="fila fin"><button class="boton peligro" data-si>Desconectar</button></div>'); $('[data-si]', m).onclick = async () => { try { await rpcTienda('tienda_desligar'); cerrarModal(); T.estado = null; T.dia = null; T.caja = T.hasta = null; T.productos = new Map(); await metaQuitar('tienda_productos'); refrescarTienda(); } catch (y) { aviso(y.message, 'roja'); } }; }
  } catch (y) { b.disabled = false; aviso(y.message, 'roja'); }
});
function codigoLeido(t) {
  const h = porCodigo(t);
  if (T.vista === 'vender') { if (h) { agregar(h.p, h.u); aviso(h.p.n, 'ok'); } else aviso(`No hay un producto con el código ${t}.`, 'roja'); } else if (h) verProducto(h.p); else if (yo.rol === 'admin') editarProducto(null, t); else aviso(`No hay un producto con el código ${t}.`, 'roja');
}
zonaTienda.addEventListener('input', (e) => {
  if (e.target.id !== 'ti-q') return;
  T.filtro = e.target.value;
  if (T.vista === 'vender') pintarResultados(); else pintarProductos();
});
// Un lector de mano escribe el código y manda «Enter».
zonaTienda.addEventListener('keydown', (e) => {
  if (e.target.id !== 'ti-q' || e.key !== 'Enter' || !e.target.value.trim()) return;
  e.preventDefault();
  const h = porCodigo(e.target.value), uno = h ? null : buscarProductos(e.target.value);
  if (!h && uno.length !== 1) return;
  e.target.value = T.filtro = '';
  if (T.vista === 'vender') { if (h) agregar(h.p, h.u); else agregar(uno[0]); pintarResultados(); } else { pintarProductos(); verProducto(h?.p || uno[0]); }
});
zonaTienda.addEventListener('change', async (e) => {
  if (e.target.id === 'ti-fecha') return ponerDia(e.target.value);
  if (e.target.id !== 'ti-avisar') return;
  const si = e.target.checked;
  try { await rpcTienda('tienda_avisar', { p_si: si }); if (T.estado) T.estado.avisar = si; if (si) ofrecerAvisos(true); else $('#ti-avisos').innerHTML = ''; aviso(si ? 'Te avisaremos si la caja se desconecta.' : 'Ya no se avisará.', 'ok'); } catch (x) { e.target.checked = !si; aviso(x.message, 'roja'); }
});

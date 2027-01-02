// Cotizaciones y órdenes de servicio de clientes particulares (función «agencias», supabase/particulares.sql).
// Una cotización todavía no tiene vehículo; al recibirlo pasa a ser la orden de esa unidad. Las ven Administrador y Recepción: traen precios.
// El precio de la unidad siempre es la suma de sus conceptos; el servidor lo vuelve a calcular y lo exige igual.
'use strict';

const conOrdenes = (p = yo) => conAgencias(p) && ['admin', 'lector'].includes(p?.rol);
const ordenDe = (u) => (u && !deAgencia(u) ? vivos('ordenes').find((o) => o.unidad_id === u.id) : null) || null;
const conceptosDe = (o) => (Array.isArray(o?.conceptos) ? o.conceptos : []);
const marcasDe = (o) => (Array.isArray(o?.marcas) ? o.marcas : []);
const cotVencida = (o) => !o.unidad_id && !!o.vigencia && o.vigencia < hoyISO();
const vehiculoCot = (o) => [o.tipo_vehiculo, o.marca, o.modelo, o.anio, o.color].filter(Boolean).join(' ');
const DIAS_COTIZACION = 15, MAX_MARCAS = 60;
const GASOLINA = ['Vacío', '1/8', '1/4', '3/8', '1/2', '5/8', '3/4', '7/8', 'Lleno'];
// Igual que revisar_orden en el servidor: se suma en centavos y el IVA se redondea una vez.
function totalesOrden(conceptos, conIva, tasa = 0.16) {
  const sub = conceptos.reduce((s, c) => s + Math.round(Number(c.importe || 0) * 100), 0), iva = conIva ? Math.round(sub * Number(tasa)) : 0;
  return { subtotal: sub / 100, iva: iva / 100, total: (sub + iva) / 100 };
}

// ---------- dibujo del vehículo ----------
// Dibujo propio (no es una imagen). Las mismas líneas se pintan en pantalla (SVG) y en el PDF (Path2D). Una marca es {x, y} de 0 a 1.
const AUTO = { w: 300, h: 196 };
const LADO_AUTO = ['M4 33C3 27 5 24 10 22L38 18C46 10 54 5 64 4L96 4C108 5 118 11 126 18L142 21C147 23 147 28 146 33L136 33A11 11 0 0 0 114 33L44 33A11 11 0 0 0 22 33Z',
  'M24 34a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M116 34a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M29 34a4 4 0 1 0 8 0a4 4 0 1 0 -8 0M121 34a4 4 0 1 0 8 0a4 4 0 1 0 -8 0',
  'M47 18C53 11 59 8 67 8L78 8L78 18ZM82 8L96 8C105 9 112 13 118 18L82 18Z', 'M80 18L80 33M46 19L48 33M70 22L75 22M104 22L109 22', 'M6 25L14 23.5L13 27L6 28ZM145.500 24L140 23.500L140 28L146 28'];
const FRENTE_AUTO = ['M4 42L4 28C4 24 7 22 10 21L15 8C16 5 18 4 21 4L33 4C36 4 38 5 39 8L44 21C47 22 50 24 50 28L50 42Z', 'M13 20L17 9C18 8 19 7.500 20 7.500L34 7.500C35 7.500 36 8 37 9L41 20Z', 'M6 42L6 47L14 47L14 42M40 42L40 47L48 47L48 42M9 18L4 17L4 14L8 14M45 18L50 17L50 14L46 14'];
const PARTES_AUTO = [
  // Visto desde arriba con el frente a la izquierda, el lado derecho del vehículo queda arriba y el izquierdo abajo.
  { t: [75, 10], d: LADO_AUTO, espejo: 150 }, { t: [75, 144], d: LADO_AUTO },
  { t: [75, 66], d: ['M14 8C30 4 120 4 138 8C146 12 148 20 148 33C148 46 146 54 138 58C120 62 30 62 14 58C5 54 3 46 3 33C3 20 5 12 14 8Z', 'M44 12C40 22 40 44 44 54L58 49C56 40 56 26 58 17Z', 'M58 17L104 17C106 26 106 40 104 49L58 49M104 17L116 13C120 24 120 42 116 53L104 49',
    'M50 11L110 11L102 15L60 15ZM50 55L110 55L102 51L60 51Z', 'M12 20C22 17 32 16 41 16M12 46C22 49 32 50 41 50M121 17L140 19M121 49L140 47M50 6L47 1L53 1L55 6M50 60L47 65L53 65L55 60'] },
  { t: [8, 73], d: [...FRENTE_AUTO, 'M7 26L15 28L14 32L7 31ZM47 26L39 28L40 32L47 31Z', 'M18 28L36 28L34 33L20 33ZM21 36L33 36L33 40L21 40Z'] },
  { t: [238, 73], d: [...FRENTE_AUTO, 'M5 25L14 25L14 32L5 32ZM40 25L49 25L49 32L40 32Z', 'M20 26L34 26L34 31L20 31ZM4 36L50 36'] },
];
const LETREROS_AUTO = [[150, 7, 'Lado derecho'], [150, 141, 'Lado izquierdo'], [35, 69, 'Frente'], [265, 69, 'Atrás']];
const moverParte = (p) => `translate(${p.t[0] + (p.espejo || 0)} ${p.t[1]})${p.espejo ? ' scale(-1 1)' : ''}`;
function autoSvg(marcas) {
  return `<svg viewBox="0 0 ${AUTO.w} ${AUTO.h}" role="img" aria-label="Dibujo del vehículo con ${marcas.length} ${marcas.length === 1 ? 'daño marcado' : 'daños marcados'}">
    ${PARTES_AUTO.map((p) => `<g transform="${moverParte(p)}">${p.d.map((d) => `<path d="${d}"/>`).join('')}</g>`).join('')}
    ${LETREROS_AUTO.map(([x, y, t]) => `<text x="${x}" y="${y}">${t}</text>`).join('')}
    ${marcas.map((m) => { const x = m.x * AUTO.w, y = m.y * AUTO.h; return `<path class="dano" d="M${x - 4} ${y - 4}L${x + 4} ${y + 4}M${x + 4} ${y - 4}L${x - 4} ${y + 4}"/>`; }).join('')}</svg>`;
}
function autoCanvas(g, x, y, ancho, marcas) {
  const k = ancho / AUTO.w;
  g.save(); g.translate(x, y); g.scale(k, k);
  g.lineWidth = 0.9; g.strokeStyle = '#444'; g.lineJoin = 'round';
  for (const p of PARTES_AUTO) { g.save(); g.translate(p.t[0] + (p.espejo || 0), p.t[1]); if (p.espejo) g.scale(-1, 1); for (const d of p.d) g.stroke(new Path2D(d)); g.restore(); }
  g.fillStyle = '#555'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.font = '8px Jost, Arial, sans-serif';
  for (const [a, b, t] of LETREROS_AUTO) g.fillText(t, a, b);
  g.strokeStyle = '#c1121f'; g.lineWidth = 2.2; g.lineCap = 'round';
  for (const m of marcas) { const a = m.x * AUTO.w, b = m.y * AUTO.h; g.beginPath(); g.moveTo(a - 4, b - 4); g.lineTo(a + 4, b + 4); g.moveTo(a + 4, b - 4); g.lineTo(a - 4, b + 4); g.stroke(); }
  g.restore();
  return AUTO.h * k;
}

// ---------- pedazos de formulario: daños y conceptos ----------
// Cada uno se pinta en su caja y regresa una función que lee lo capturado.
function montarDanos(caja, o = {}) {
  let marcas = marcasDe(o).map((m) => ({ x: Number(m.x), y: Number(m.y) }));
  caja.innerHTML = `<p class="tenue chica">Toca el dibujo donde ya trae golpes o rayones. Toca una marca para quitarla.</p>
    <div class="auto-danos"></div>
    <div class="fila separa"><span class="tenue chica" role="status" data-cuantas></span><button type="button" class="boton chico" data-deshacer>Quitar la última</button></div>
    <div class="rejilla separa"><label>Gasolina<select name="gasolina"><option value="">Sin anotar</option>${GASOLINA.map((t, i) => `<option value="${i}"${o.gasolina === i ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
      <label>Kilometraje<input name="kilometraje" inputmode="numeric" maxlength="12" autocomplete="off" value="${esc(o.kilometraje ?? '')}"></label></div>`;
  const dibujo = $('.auto-danos', caja);
  const pintar = () => {
    dibujo.innerHTML = autoSvg(marcas);
    $('[data-cuantas]', caja).textContent = marcas.length ? `${marcas.length} ${marcas.length === 1 ? 'daño marcado' : 'daños marcados'}` : 'Sin daños marcados';
    $('[data-deshacer]', caja).hidden = !marcas.length;
  };
  dibujo.addEventListener('click', (e) => {
    const r = dibujo.firstElementChild.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1)) return;
    const cerca = marcas.findIndex((m) => Math.hypot((m.x - x) * r.width, (m.y - y) * r.height) < 13);
    if (cerca >= 0) marcas.splice(cerca, 1);
    else if (marcas.length >= MAX_MARCAS) return aviso(`Caben hasta ${MAX_MARCAS} marcas. Lo demás descríbelo en «Cómo llega».`, 'roja');
    else marcas.push({ x: Number(x.toFixed(4)), y: Number(y.toFixed(4)) });
    pintar();
  });
  $('[data-deshacer]', caja).addEventListener('click', () => { marcas.pop(); pintar(); });
  pintar();
  return () => {
    const gas = $('[name="gasolina"]', caja).value, km = $('[name="kilometraje"]', caja).value.trim();
    return { marcas, gasolina: gas === '' ? null : Number(gas), kilometraje: km || null };
  };
}
function montarConceptos(caja, o = {}, alCambiar = () => {}) {
  const tasa = Number(o.iva_tasa ?? 0.16);
  const renglon = (c = {}) => `<div class="concepto"><label>Concepto<input data-c="descripcion" maxlength="300" autocomplete="off" value="${esc(c.descripcion ?? '')}"></label>
    <label>Cantidad<input data-c="cantidad" maxlength="12" inputmode="decimal" autocomplete="off" value="${esc(c.cantidad ?? '1')}"></label>
    <label>Importe<input data-c="importe" inputmode="decimal" autocomplete="off" placeholder="0.00" value="${esc(c.importe ?? '')}"></label>
    <button type="button" class="boton chico" data-quitar-concepto aria-label="Quitar este concepto">×</button></div>`;
  const l = conceptosDe(o);
  caja.innerHTML = `<div class="conceptos">${(l.length ? l : [{}]).map(renglon).join('')}</div>
    <p class="tenue chica">El importe es lo que se cobra por todo el renglón.</p>
    <div class="fila separa"><button type="button" class="boton chico" data-mas-concepto>+ Agregar concepto</button>
      <label class="check"><input type="checkbox" data-iva${o.con_iva ? ' checked' : ''}> Sumar IVA (${Number((tasa * 100).toFixed(2))} %)</label></div>
    <p class="totales-orden separa" role="status"></p>`;
  const filas = $('.conceptos', caja);
  const leer = () => {
    const conceptos = []; let error = '', campo = null;
    for (const r of filas.children) {
      const v = (k) => $(`[data-c="${k}"]`, r).value.trim(), n = leerNumero(v('importe'));
      if (!v('descripcion') && v('importe') === '') continue;
      if (!error && n != null && !(n >= 0 && n < 1e9)) { error = 'Revisa los importes: van en números, por ejemplo 1500.50.'; campo = $('[data-c="importe"]', r); }
      if (!error && !v('descripcion')) { error = 'Escribe qué es cada concepto.'; campo = $('[data-c="descripcion"]', r); }
      conceptos.push({ cantidad: v('cantidad'), descripcion: v('descripcion'), importe: n == null || !(n >= 0) ? null : centavos(n) });
    }
    const con_iva = $('[data-iva]', caja).checked;
    return { conceptos, con_iva, ...totalesOrden(conceptos, con_iva, tasa), error, campo };
  };
  const sumar = () => {
    const t = leer();
    $('.totales-orden', caja).innerHTML = t.con_iva ? `<span class="tenue">Subtotal ${fDinero(t.subtotal)}, IVA ${fDinero(t.iva)}</span><br>Total <b>${fDinero(t.total)}</b>` : `Total <b>${fDinero(t.total)}</b>`;
    alCambiar(t);
  };
  caja.addEventListener('input', sumar); caja.addEventListener('change', sumar);
  caja.addEventListener('click', (e) => {
    const q = e.target.closest('[data-quitar-concepto]');
    if (q) { q.closest('.concepto').remove(); if (!filas.children.length) filas.insertAdjacentHTML('beforeend', renglon()); sumar(); }
    if (e.target.closest('[data-mas-concepto]')) {
      if (filas.children.length >= 60) return aviso('Caben hasta 60 conceptos.', 'roja');
      filas.insertAdjacentHTML('beforeend', renglon()); filas.lastElementChild.querySelector('input').focus();
    }
  });
  // Enter en un concepto no manda el formulario a medias.
  caja.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('[data-c]')) e.preventDefault(); });
  sumar();
  return leer;
}

// ---------- recibir un vehículo particular (piezas.js) ----------
const bloqueDanos = () => '<section class="panel separa" data-de="particular"><h2>Estado en que llega</h2><div id="np-danos"></div></section>';
// Qué se guarda como orden de la unidad. Nada anotado = sin orden. «cot» = la cotización que aceptó el cliente.
function ordenNueva(unidadId, cot, danos, cobro) {
  const { conceptos, con_iva, subtotal, iva, total } = cobro;
  if (!cot && !conceptos.length && !danos.marcas.length && danos.gasolina == null && !danos.kilometraje) return null;
  return ['ordenes', { id: cot?.id || crypto.randomUUID(), tipo: 'registro', unidad_id: unidadId, ...(cot ? {} : { fecha: hoyISO(), borrado: false }), ...danos, conceptos, con_iva, subtotal, iva, total }, cot ? 'cambio' : 'nuevo'];
}
// Pasa los datos de la cotización al formulario de recibir.
function llenarDeCotizacion(f, o) {
  const r = f.querySelector('[name="viene"][value="particular"]'); r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true }));
  const tipo = f.tipo, t = o.tipo_vehiculo;
  if (t) { if (tipo.tagName === 'SELECT' && ![...tipo.options].some((x) => x.value === t)) tipo.add(new Option(t, t), 1); tipo.value = t; }
  const d = { cliente: o.cliente, telefono: o.telefono, correo: o.correo, placa: o.placas, marca: o.marca, modelo: o.modelo, anio: o.anio, color: o.color, notas: o.notas };
  for (const [k, v] of Object.entries(d)) if (v && f[k]) f[k].value = v;
}

// ---------- ficha: orden de servicio ----------
function panelOrden(u) {
  if (!conOrdenes() || deAgencia(u) || porRecibir(u)) return '';
  const o = ordenDe(u), l = conceptosDe(o), m = marcasDe(o), dato = (t, v) => (v ? `<div><dt>${t}</dt><dd>${v}</dd></div>` : ''), admin = puede('editar');
  if (!o && !admin) return '';
  return `<section class="panel" id="p-orden"><div class="entre"><h2>Orden de servicio</h2>${admin ? `<button type="button" class="boton chico" id="b-orden">${o ? 'Corregir' : 'Agregar'}</button>` : ''}</div>
    ${!o ? '<p class="tenue">Sin conceptos, daños ni gasolina anotados.</p>' : `${pendiente(o)}${l.length ? `<ul class="lista-conceptos">${l.map((c) => `<li><span>${c.cantidad && c.cantidad !== '1' ? `<span class="tenue">${esc(c.cantidad)} ×</span> ` : ''}${esc(c.descripcion)}</span><b>${c.importe == null ? '' : fDinero(c.importe)}</b></li>`).join('')}
        ${o.con_iva ? `<li class="tenue"><span>Subtotal</span><span>${fDinero(o.subtotal)}</span></li><li class="tenue"><span>IVA</span><span>${fDinero(o.iva)}</span></li>` : ''}<li><b>Total</b><b>${fDinero(o.total)}</b></li></ul>` : ''}
      <dl class="datos separa">${dato('Gasolina', o.gasolina == null ? '' : GASOLINA[o.gasolina])}${dato('Kilometraje', esc(o.kilometraje))}${dato('Cotización', o.folio && `<span class="mono">${o.folio}</span>`)}${dato('Daños al llegar', m.length ? String(m.length) : '')}</dl>
      ${m.length ? `<div class="auto-danos fijo">${autoSvg(m)}</div>` : ''}`}</section>`;
}
function corregirOrden(u, alTerminar) {
  const o = ordenDe(u) || {};
  const m = abrirModal(`<h2>Orden de servicio</h2><p class="tenue"><span class="mono">${esc(u.folio || '')}</span> · ${vehiculo(u)}</p>
    <form id="f-orden"><h3 class="separa">Conceptos</h3><div id="or-conceptos"></div><h3 class="separa">Estado en que llegó</h3><div id="or-danos"></div>
      <p class="tenue chica">El precio del vehículo cambia junto con la suma de los conceptos. La corrección queda en el historial.</p>
      <div class="fila fin separa"><button type="button" class="boton" data-cancelar>Cancelar</button><button class="boton primario">Guardar</button></div></form>`);
  const conceptos = montarConceptos($('#or-conceptos', m), o), danos = montarDanos($('#or-danos', m), o);
  $('[data-cancelar]', m).onclick = cerrarModal;
  $('#f-orden', m).addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const c = conceptos(), b = $('button.primario', m);
    if (c.error) { c.campo.focus(); return aviso(c.error, 'roja'); }
    if (conceptosDe(o).length && !c.conceptos.length) return aviso('Deja al menos un concepto: de ahí sale el precio.', 'roja');
    if (!navigator.onLine) return aviso('Para corregir la orden se necesita internet.', 'roja');
    b.disabled = true;
    try {
      await sincronizarTodo(true); // el vehículo y su orden deben haber subido antes
      await rest('/rpc/orden_corregir', { method: 'POST', body: JSON.stringify({ p_unidad: u.id, p_datos: { conceptos: c.conceptos, con_iva: c.con_iva, ...danos() } }) });
      await sincronizarTodo();
      cerrarModal(); aviso('Orden guardada.', 'ok'); alTerminar?.();
    } catch (e) { aviso(e.message, 'roja'); b.disabled = false; }
  });
}

// ---------- lista de cotizaciones ----------
let filtroCot = { ver: 'abiertas', q: '' };
function vistaCotizaciones() {
  const todas = vivos('ordenes').filter((o) => o.tipo === 'cotizacion' || o.folio).sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')) || (b.folio || 1e9) - (a.folio || 1e9));
  const abiertas = todas.filter((o) => !o.unidad_id), recibidas = todas.filter((o) => o.unidad_id && D.unidades.has(o.unidad_id));
  app.innerHTML = `<div class="entre"><h1>Cotizaciones</h1><a class="boton primario" href="#/cotizar">+ Cotizar</a></div>
    <div class="barra-filtros separa"><span class="fila" role="group" aria-label="Ver">${[['abiertas', 'Por aceptar', abiertas.length], ['recibidas', 'Recibidas', recibidas.length]].map(([v, t, n]) => `<button type="button" class="chip${filtroCot.ver === v ? ' activo' : ''}" data-ver-cot="${v}" aria-pressed="${filtroCot.ver === v}">${t} <b>${n}</b></button>`).join('')}</span>
      <input type="search" id="q-cot" placeholder="Cliente, placa, vehículo o folio" aria-label="Buscar cotización" value="${esc(filtroCot.q)}"></div>
    <div id="cot-lista"></div>`;
  const pintar = () => {
    const q = filtroCot.q.trim().toLowerCase(), placa = normalizarPlaca(q);
    const l = (filtroCot.ver === 'abiertas' ? abiertas : recibidas).filter((o) => !q || [o.cliente, o.telefono, vehiculoCot(o), o.folio].join(' ').toLowerCase().includes(q) || (placa.length > 2 && normalizarPlaca(o.placas).includes(placa)));
    $('#cot-lista').innerHTML = l.length ? `<ul class="lista-cot">${l.map((o) => `<li><a href="${o.unidad_id ? `#/pieza/${o.unidad_id}` : `#/cotizar/${o.id}`}"><span><b>${esc(o.cliente || 'Sin nombre')}</b> <span class="mono tenue">${o.folio || ''}</span>${pendiente(o)}
      <span class="bloque">${esc(vehiculoCot(o)) || 'Vehículo sin datos'} ${o.placas ? placaHtml({ placa: o.placas }) : ''}</span>
      <span class="bloque tenue chica">${fFecha(o.fecha)}${o.unidad_id ? ` · recibida con folio ${esc(D.unidades.get(o.unidad_id)?.folio || '')}` : o.vigencia ? (cotVencida(o) ? ` · <b class="texto-rojo">venció el ${fFecha(o.vigencia)}</b>` : ` · vale hasta el ${fFecha(o.vigencia)}`) : ''}</span></span><b>${fDinero(o.total)}</b></a></li>`).join('')}</ul>`
      : `<div class="panel vacio">${q ? 'Ninguna coincide con tu búsqueda.' : filtroCot.ver === 'abiertas' ? 'No hay cotizaciones por aceptar.' : 'Todavía no se recibe ningún vehículo cotizado.'}</div>`;
  };
  app.querySelectorAll('[data-ver-cot]').forEach((b) => b.addEventListener('click', () => { filtroCot.ver = b.dataset.verCot; vistaCotizaciones(); }));
  $('#q-cot').addEventListener('input', (e) => { filtroCot.q = e.target.value; pintar(); });
  pintar();
  return () => { if (document.activeElement?.id !== 'q-cot') vistaCotizaciones(); };
}

// ---------- hacer o corregir una cotización ----------
function vistaCotizar(id) {
  const o = id ? D.ordenes.get(id) : null;
  if (id && (!o || o.borrado)) { app.innerHTML = '<div class="panel vacio">Esa cotización no está en este aparato. <a href="#/cotizaciones">Regresar</a></div>'; return () => vistaCotizar(id); }
  if (o?.unidad_id) { location.hash = `#/pieza/${o.unidad_id}`; return; }
  const v = (k) => esc(o?.[k] ?? ''), marcas = marcasDe(o);
  app.innerHTML = `<a href="#/cotizaciones" class="tenue volver">← Cotizaciones</a>
    <div class="entre separa"><h1 id="cot-titulo"></h1>${o ? `<div class="fila"><button type="button" class="boton" id="cot-pdf">PDF para el cliente</button><button type="button" class="boton verde" id="cot-recibir">Aceptó: recibir vehículo</button></div>` : ''}</div>
    ${o && cotVencida(o) ? `<p class="alerta separa">Esta cotización venció el ${fFecha(o.vigencia)}. Revisa los precios y cambia la fecha si todavía la respetas.</p>` : ''}
    <form id="f-cot" novalidate>
      <section class="panel rejilla separa"><h2 class="ancho">Cliente</h2>
        <label>Nombre *<input name="cliente" maxlength="120" autocomplete="off" value="${v('cliente')}"></label>
        <label>Teléfono (WhatsApp)<input name="telefono" inputmode="tel" maxlength="30" autocomplete="off" value="${v('telefono')}"></label>
        <label>Correo<input name="correo" type="email" maxlength="120" autocomplete="off" value="${v('correo')}"></label></section>
      <section class="panel rejilla separa"><h2 class="ancho">Vehículo</h2>${camposDePieza({ placa: o?.placas, tipo: o?.tipo_vehiculo, marca: o?.marca, modelo: o?.modelo, anio: o?.anio, color: o?.color }, ['material', 'vin'])}</section>
      <section class="panel separa"><h2>Conceptos</h2><div id="cot-conceptos"></div></section>
      <section class="panel separa"><details${marcas.length || o?.gasolina != null || o?.kilometraje ? ' open' : ''}><summary>Daños, gasolina y kilometraje (opcional)</summary><div id="cot-danos"></div></details></section>
      <section class="panel rejilla separa"><label>Fecha<input type="date" name="fecha" value="${v('fecha') || hoyISO()}"></label>
        <label>Vale hasta<input type="date" name="vigencia" value="${v('vigencia') || (o ? '' : sumarDias(hoyISO(), DIAS_COTIZACION))}"></label>
        <label class="ancho">Notas para el cliente<textarea name="notas" maxlength="2000">${v('notas')}</textarea></label></section>
      <div class="fila fin separa">${o && puede('editar') ? '<button type="button" class="boton peligro" id="cot-borrar">Eliminar</button>' : ''}<button class="boton primario grande">Guardar cotización</button></div></form>`;
  const f = $('#f-cot'), conceptos = montarConceptos($('#cot-conceptos'), o || {}), danos = montarDanos($('#cot-danos'), o || {});
  const titulo = () => { const t = $('#cot-titulo'); if (t) t.textContent = !o ? 'Nueva cotización' : `Cotización ${D.ordenes.get(id)?.folio || 'por numerar'}`; };
  titulo();
  activarOtroTipo(f);
  f.addEventListener('input', (e) => e.target.classList.remove('falta'));
  // Guarda si algo cambió. Regresa el identificador, o null si falta algo.
  const guarda = async () => {
    const d = leerPieza(datosForm(f)), c = conceptos(), mal = (campo, t) => { campo.classList.add('falta'); campo.focus(); aviso(t, 'roja'); return null; };
    if (!d.cliente) return mal(f.cliente, 'Falta el nombre del cliente.');
    const anio = leerVehiculo(d);
    if (anio) return mal(f.anio, anio);
    if (c.error) return mal(c.campo, c.error);
    if (!c.conceptos.length) return mal($('[data-c="descripcion"]', f), 'Agrega al menos un concepto.');
    if (d.vigencia && d.vigencia < (d.fecha || hoyISO())) return mal(f.vigencia, 'La cotización no puede vencer antes de su fecha.');
    const nuevo = { cliente: d.cliente, telefono: d.telefono || null, correo: d.correo || null, placas: d.placa || null, tipo_vehiculo: d.tipo || null, marca: d.marca || null, modelo: d.modelo || null, anio: d.anio || null, color: d.color || null,
      fecha: d.fecha || hoyISO(), vigencia: d.vigencia || null, notas: d.notas || null, ...danos(), conceptos: c.conceptos, con_iva: c.con_iva, subtotal: c.subtotal, iva: c.iva, total: c.total };
    if (!o) { const x = crypto.randomUUID(); await guardar('ordenes', { id: x, tipo: 'cotizacion', borrado: false, ...nuevo }, 'nuevo'); return x; }
    const igual = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null), num = ['subtotal', 'iva', 'total'];
    const antes = { ...o, conceptos: conceptosDe(o).map((x) => ({ cantidad: x.cantidad, descripcion: x.descripcion, importe: x.importe })), marcas: marcas.map((x) => ({ x: Number(x.x), y: Number(x.y) })) };
    const cambio = Object.fromEntries(Object.entries(nuevo).filter(([k, x]) => (num.includes(k) ? Number(x) !== Number(o[k]) : !igual(x, antes[k]))));
    if (Object.keys(cambio).length) await guardar('ordenes', { id, ...cambio });
    return id;
  };
  const con = (fn) => async () => { try { const x = await guarda(); if (x) await fn(x); } catch (e) { aviso(e.message, 'roja'); } };
  f.addEventListener('submit', (ev) => {
    ev.preventDefault();
    if (f.dataset.guardando) return;
    f.dataset.guardando = '1';
    con(async (x) => {
      aviso('Cotización guardada.', 'ok');
      if (o) return vistaCotizar(id);
      window.addEventListener('hashchange', () => cotizacionPdf(x), { once: true }); // recién hecha: lo que sigue es mandarla
      location.hash = `#/cotizar/${x}`;
    })().finally(() => delete f.dataset.guardando);
  });
  $('#cot-pdf')?.addEventListener('click', con(cotizacionPdf));
  $('#cot-recibir')?.addEventListener('click', con((x) => { location.hash = `#/recibir/${x}`; }));
  $('#cot-borrar')?.addEventListener('click', () => {
    const m = abrirModal(`<h2>Eliminar cotización</h2><p>¿Eliminar la cotización de <b>${esc(o.cliente)}</b> por <b>${fDinero(o.total)}</b>?</p>
      <div class="fila fin separa"><button type="button" class="boton" data-cancelar>No, dejarla</button><button type="button" class="boton peligro" id="cot-si">Sí, eliminar</button></div>`);
    $('[data-cancelar]', m).onclick = cerrarModal;
    $('#cot-si', m).onclick = async () => { try { await guardar('ordenes', { id, borrado: true }); cerrarModal(); aviso('Cotización eliminada.', 'ok'); location.hash = '#/cotizaciones'; } catch (e) { aviso(e.message, 'roja'); } };
  });
  return titulo; // al sincronizar solo llega el folio: no se borra lo que se está escribiendo
}

// ---------- PDF: lo que se agrega a la nota (piezas.js, dibujarNota) ----------
function dibujarDanos(h, y, n, fotos) {
  const { g, texto, X, ANCHO } = h, w = 84, xd = X + w + 8, wd = ANCHO - w - 8, lado = (wd - 6) / 4;
  const alto = autoCanvas(g, X, y, w, n.marcas);
  texto('Gasolina', xd, y + 2, { s: 9, color: '#555' });
  for (let i = 0; i < 8; i++) { g.fillStyle = i < n.gasolina ? '#3a3a3a' : '#fff'; g.fillRect(xd + i * 6.4, y + 5, 5.6, 5); g.strokeStyle = '#333'; g.lineWidth = 0.25; g.strokeRect(xd + i * 6.4, y + 5, 5.6, 5); }
  texto(n.gasolina == null ? 'Sin anotar' : GASOLINA[n.gasolina], xd, y + 14, { s: 11, b: true });
  texto('Kilometraje', xd + 60, y + 2, { s: 9, color: '#555' }); texto(n.km || '—', xd + 60, y + 7.5, { s: 12, b: true });
  texto(n.marcas.length ? `${n.marcas.length} ${n.marcas.length === 1 ? 'daño marcado' : 'daños marcados'} con ×` : 'Sin daños marcados', xd + 60, y + 14, { s: 9.5, color: n.marcas.length ? '#c1121f' : '#555' });
  fotos.slice(0, 4).forEach((f, i) => {
    const k = Math.max(lado / f.width, lado / f.height), sw = lado / k, sh = lado / k, x = xd + i * (lado + 2);
    g.drawImage(f, (f.width - sw) / 2, (f.height - sh) / 2, sw, sh, x, y + 22, lado, lado); g.strokeStyle = '#999'; g.lineWidth = 0.2; g.strokeRect(x, y + 22, lado, lado);
  });
  return y + alto + 4;
}
function dibujarConceptos(h, y, n) {
  const { g, texto, parrafo, X, ANCHO } = h, xc = X + 2, xd = X + 20, xi = X + ANCHO - 2;
  texto('Cant.', xc, y, { s: 9, color: '#555' }); texto('Descripción', xd, y, { s: 9, color: '#555' }); texto('Importe', xi, y, { s: 9, color: '#555', al: 'right' });
  y += 5;
  for (const c of n.conceptos) {
    texto(c.cantidad, xc, y, { s: 10.5 }); texto(c.importe == null ? '' : fDinero(c.importe), xi, y, { s: 10.5, al: 'right' });
    y = parrafo(c.descripcion, xd, y, ANCHO - 55, 10.5, 4.6);
    g.strokeStyle = '#ccc'; g.lineWidth = 0.2; g.beginPath(); g.moveTo(X, y - 0.8); g.lineTo(X + ANCHO, y - 0.8); g.stroke();
    y += 2.4;
  }
  const t = n.totales;
  for (const [et, v, b] of [...(t.con_iva ? [['Subtotal', t.subtotal], ['IVA', t.iva]] : []), ['Total', t.total, true]]) { texto(et, xi - 34, y + 1, { s: b ? 12 : 10, b, al: 'right' }); texto(fDinero(v), xi, y + 1, { s: b ? 13 : 10, b, al: 'right' }); y += b ? 6 : 5; }
  return y + 2;
}
// Lo que la orden le agrega a la nota de recepción de su unidad.
function notaDeOrden(o, u) {
  if (!o) return {};
  const l = conceptosDe(o), igual = l.length && l.map((c) => c.descripcion).join('\n') === (u.trabajo || '');
  return { documento: 'ORDEN DE SERVICIO', danos: true, marcas: marcasDe(o), gasolina: o.gasolina, km: o.kilometraje, conceptos: l, totales: o, ...(igual ? { trabajo: null } : {}) };
}
async function cotizacionPdf(id) {
  let o = D.ordenes.get(id);
  if (!o) return;
  if (!o.folio && navigator.onLine) { aviso('Asignando número…'); for (let i = 0; i < 2 && !D.ordenes.get(id)?.folio; i++) await sincronizarTodo(); o = D.ordenes.get(id) || o; quitarAviso(); }
  if (!o.folio) return aviso('Guardada en este aparato. El PDF sale cuando haya internet y el servidor le dé número.', 'roja');
  const m = marcasDe(o);
  await entregarPdf({
    titulo: `Cotización ${o.folio}`, sub: esc([o.cliente, vehiculoCot(o)].filter(Boolean).join(' · ')), nombre: `Cotización ${o.folio} ${o.cliente || ''}`, texto: `Cotización ${o.folio} — ${cfg('nombre_taller') || ''}`,
    hacer: () => pdfDeNota({
      documento: 'COTIZACIÓN', folio: o.folio, fecha: fFecha(o.fecha), cliente: o.cliente, tel: o.telefono, correo: o.correo, titulo: tituloPieza(), pieza: vehiculoCot(o), nMaterial: 'Placa', material: o.placas,
      danos: m.length > 0 || o.gasolina != null || !!o.kilometraje, marcas: m, gasolina: o.gasolina, km: o.kilometraje, conceptos: conceptosDe(o), totales: o, cotizacion: true, notas: o.notas,
      aviso: `${o.vigencia ? `Precios válidos hasta el ${fFecha(o.vigencia)}. ` : ''}No incluye daños ocultos que aparezcan al desarmar: si los hay, se avisa antes de repararlos.${o.con_iva ? '' : ' Precios sin IVA.'}`,
    }),
  });
}

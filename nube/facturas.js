// Facturas y cobranza de agencias (supabase/facturas.sql). Aquí solo se anota la factura que se hizo en otro sistema: no se timbra.
// Administrador: todo. Recepción: ve y registra pagos. Los demás no reciben estos datos del servidor.
// Los datos de la factura se guardan también sin internet; los pagos necesitan internet, porque los suma el servidor.
'use strict';

const conFacturas = (p = yo) => conAgencias(p) && ['admin', 'lector'].includes(p?.rol);
const FORMAS_FACTURA = ['Transferencia', 'Cheque', 'Efectivo', 'Tarjeta'];
const centavos = (n) => Math.round(Number(n || 0) * 100) / 100;
const facturaDe = (u) => { const f = D.facturas.get(u?.id); return f && !f.borrado ? f : null; };
const abonosFactura = (f) => (Array.isArray(f?.abonos) ? f.abonos : []);
const saldoFactura = (f) => (f?.facturada ? Math.max(0, centavos(Number(f.total || 0) - abonosFactura(f).reduce((s, a) => s + Number(a.monto), 0))) : 0);
const pagadoFactura = (f) => centavos(abonosFactura(f).filter((a) => !a.ajuste).reduce((s, a) => s + Number(a.monto), 0)); // la diferencia perdonada no es dinero
const diasCredito = (u, f) => f?.dias_credito ?? agenciaDe(u)?.dias_credito ?? 30;
const venceFactura = (u, f) => (f?.facturada ? sumarDias(f.fecha_portal || f.fecha_factura, diasCredito(u, f)) : null);
const facturaVencida = (u, f) => saldoFactura(f) > 0 && venceFactura(u, f) < hoyISO();

function estadoFactura(u) {
  const f = facturaDe(u), s = saldoFactura(f);
  if (!f?.facturada) return f?.no_se_factura ? '<span class="pastilla no">No se factura</span>' : `<span class="pastilla no">Sin facturar${f?.oc_recibida ? ' · con orden de compra' : ''}</span>`;
  if (!s) return `<span class="pastilla si">Pagada${f.fecha_pago ? ' ' + fFecha(f.fecha_pago) : ''}</span>`;
  const v = venceFactura(u, f);
  return facturaVencida(u, f) ? `<span class="pastilla venc">Venció ${fFecha(v)}</span>` : `<span class="pastilla pend">Vence ${fFecha(v)}</span>`;
}

// ---------- listas ----------
const conSuUnidad = (l) => l.map((f) => ({ f, u: D.unidades.get(f.unidad_id) })).filter((x) => x.u && !x.u.borrado);
const facturadas = () => conSuUnidad(vivos('facturas').filter((f) => f.facturada));
const facturasPorCobrar = () => facturadas().filter((x) => saldoFactura(x.f) > 0).sort((a, b) => String(venceFactura(a.u, a.f)).localeCompare(String(venceFactura(b.u, b.f))));
// Trabajo ya terminado (aunque esté archivado) que nadie ha facturado. Lo que lleva precio directo se cobra en «Por cobrar».
const porFacturar = () => vivos('unidades').filter((u) => deAgencia(u) && !porRecibir(u) && (u.fecha_entrega || ['bunker', 'lista', 'entregada'].includes(estatusDe(u)?.tipo)) && sinCobroAqui(u, D.cobros.get(u.id)))
  .map((u) => ({ u, f: facturaDe(u) })).filter((x) => !x.f?.facturada && !x.f?.no_se_factura).sort((a, b) => String(a.u.fecha_terminacion || a.u.fecha_entrega || '').localeCompare(String(b.u.fecha_terminacion || b.u.fecha_entrega || '')));
// Lo que vale y lo que debe una unidad, sea de cobro directo o por factura (para los reportes del mes).
const valorDe = (u, cb) => Number(cb?.precio) || (facturaDe(u)?.facturada ? Number(facturaDe(u).total || 0) : 0);
const debeDe = (u, cb) => saldoDe(cb) + saldoFactura(facturaDe(u));
// Pagos de facturas con la misma forma que los de cobro directo.
const pagosFacturas = () => facturadas().flatMap(({ u, f }) => abonosFactura(f).filter((a) => !a.ajuste).map((a) => ({ fecha: a.fecha, monto: Number(a.monto), forma: a.forma || '', concepto: `Factura ${f.folio_factura || ''}`.trim(), factura: true, u, c: { unidad_id: u.id, cliente: agenciaDe(u)?.nombre || 'Agencia' } })));

// ---------- pantalla ----------
const filtroFac = { ver: 'cobrar', ag: '', q: '' };
function vistaFacturas() {
  const mes = hoyISO().slice(0, 7), suma = (l, fn) => centavos(l.reduce((s, x) => s + fn(x), 0));
  app.innerHTML = `<div id="fac"><div class="entre"><h1>Facturas</h1><div class="fila">${yo.rol === 'admin' ? '<button type="button" class="boton chico primario" id="fac-xml">Subir XML</button>' : ''}<button class="boton chico" data-excel>Descargar Excel</button></div></div>
    <div class="tarjetas separa" id="fac-cifras"></div><div id="fac-agencias"></div>
    <div class="barra-filtros separa"><input type="search" id="fac-q" aria-label="Buscar factura" placeholder="Buscar factura, folio, placa…" value="${esc(filtroFac.q)}">
      <select id="fac-ag" aria-label="Agencia"><option value="">Todas las agencias</option>${opcionesAgencias(filtroFac.ag)}</select></div>
    <div class="fila" id="fac-ver"></div>
    <div class="tabla-caja separa"><table class="responsiva tabla-lista"><thead id="fac-cab"></thead><tbody id="fac-filas"></tbody></table></div>
    <p class="tenue chica separa">Aquí anotas las facturas que haces en tu sistema de facturación, para saber quién te debe. Atelier no las timbra ante el SAT.</p></div>`;
  const caja = $('#fac');
  const pintar = () => {
    const cobrar = facturasPorCobrar(), vencidas = cobrar.filter((x) => facturaVencida(x.u, x.f)), sin = porFacturar(), saldo = (x) => saldoFactura(x.f);
    const cifra = (v, t) => `<div class="tarjeta"><div class="cifra${/\$/.test(v) ? ' dinero' : ''}">${v}</div><div class="etiqueta">${t}</div></div>`;
    $('#fac-cifras').innerHTML = cifra(fDinero(suma(cobrar, saldo)), `Por cobrar (${cobrar.length})`) + cifra(fDinero(suma(vencidas, saldo)), `Vencido (${vencidas.length})`)
      + cifra(String(sin.length), 'Terminadas sin facturar') + cifra(fDinero(suma(pagosFacturas().filter((p) => mesDe(p.fecha) === mes), (p) => p.monto)), 'Cobrado este mes');
    const por = new Map();
    for (const x of cobrar) { const r = por.get(x.u.agencia_id) || { id: x.u.agencia_id, n: agenciaDe(x.u)?.nombre || 'Agencia', total: 0, venc: 0, k: 0 }; r.total += saldo(x); r.k++; if (facturaVencida(x.u, x.f)) r.venc += saldo(x); por.set(r.id, r); }
    $('#fac-agencias').innerHTML = por.size > 1 ? `<div class="tabla-caja separa"><table class="responsiva"><thead><tr><th>Agencia</th><th class="derecha">Facturas</th><th class="derecha">Vencido</th><th class="derecha">Debe</th></tr></thead><tbody>
      ${[...por.values()].sort((a, b) => b.total - a.total).map((r) => `<tr class="clic" data-ag="${esc(r.id)}"><td class="principal" data-t="Agencia">${esc(r.n)}</td><td class="derecha" data-t="Facturas">${r.k}</td><td class="derecha" data-t="Vencido">${r.venc ? `<b class="texto-rojo">${fDinero(centavos(r.venc))}</b>` : '—'}</td><td class="derecha" data-t="Debe"><b>${fDinero(centavos(r.total))}</b></td></tr>`).join('')}</tbody></table></div>` : '';
    const pagadas = facturadas().filter((x) => !saldo(x)).sort((a, b) => String(b.f.fecha_pago || '').localeCompare(String(a.f.fecha_pago || '')));
    const listas = { cobrar: ['Por cobrar', cobrar], facturar: ['Por facturar', sin], pagadas: ['Pagadas', pagadas] };
    const q = filtroFac.q.trim().toLowerCase(), pasa = (x) => (!filtroFac.ag || x.u.agencia_id === filtroFac.ag) && (!q || coincide(x.u, q));
    $('#fac-ver').innerHTML = Object.entries(listas).map(([k, [t, l]]) => `<button type="button" class="chip ${filtroFac.ver === k ? 'activo' : ''}" data-ver-fac="${k}" aria-pressed="${filtroFac.ver === k}">${t} (${l.filter(pasa).length})</button>`).join('');
    const l = listas[filtroFac.ver][1].filter(pasa), ver = filtroFac.ver, edita = yo.rol === 'admin';
    $('#fac-cab').innerHTML = `<tr><th>Unidad</th><th>Agencia</th>${ver === 'facturar' ? '<th>Estatus</th><th>Terminada</th><th>Orden de compra</th><th></th>'
      : `<th>Factura</th><th class="derecha">Total</th>${ver === 'cobrar' ? '<th class="derecha">Falta</th><th>Vence</th><th></th>' : '<th class="derecha">Cobrado</th><th>Pagada</th><th>Complemento</th>'}`}</tr>`;
    const fila = ({ u, f }) => `<tr class="clic" data-id="${u.id}"><td class="principal" data-t="Unidad"><div><span class="mono">${esc(u.folio || '—')}</span> ${vehiculo(u)}${u.archivada ? ' <span class="pastilla no">archivada</span>' : ''}</div></td><td data-t="Agencia">${esc(agenciaDe(u)?.nombre || '')}</td>${ver === 'facturar'
      ? `<td data-t="Estatus">${etiquetaEstatus(estatusDe(u))}</td><td data-t="Terminada">${fFecha(u.fecha_terminacion || u.fecha_entrega)}</td><td data-t="Orden de compra">${f?.oc_recibida ? 'Recibida' : '<span class="tenue">Falta</span>'}</td><td>${edita ? `<button type="button" class="boton chico" data-facturar>Anotar factura</button>` : ''}</td>`
      : `<td data-t="Factura"><div><span class="mono">${esc(f.folio_factura || '')}</span>${pendiente(f)} <span class="tenue chica">${fFecha(f.fecha_factura)}</span></div></td><td class="derecha" data-t="Total">${fDinero(f.total)}</td>${ver === 'cobrar'
        ? `<td class="derecha" data-t="Falta"><b>${fDinero(saldoFactura(f))}</b></td><td data-t="Vence">${estadoFactura(u)}</td><td><button type="button" class="boton chico" data-pagar>Registrar pago</button></td>`
        : `<td class="derecha" data-t="Cobrado">${fDinero(pagadoFactura(f))}</td><td data-t="Pagada">${fFecha(f.fecha_pago)}</td><td data-t="Complemento">${f.complemento_folio ? esc(f.complemento_folio) : '<span class="tenue">—</span>'}</td>`}`}</tr>`;
    $('#fac-filas').innerHTML = l.slice(0, 300).map(fila).join('') || `<tr><td colspan="7" class="tenue">${q || filtroFac.ag ? 'Nada con esos filtros.' : { cobrar: 'Ninguna agencia te debe.', facturar: 'No hay unidades terminadas sin facturar.', pagadas: 'Todavía no hay facturas pagadas.' }[ver]}</td></tr>`;
  };
  $('#fac-xml')?.addEventListener('click', () => subirXmlFacturas(pintar));
  $('#fac-q').addEventListener('input', (e) => { filtroFac.q = e.target.value; pintar(); });
  $('#fac-ag').addEventListener('change', (e) => { filtroFac.ag = e.target.value; pintar(); });
  caja.addEventListener('click', (e) => {
    const v = e.target.closest('[data-ver-fac]'); if (v) { filtroFac.ver = v.dataset.verFac; return pintar(); }
    const g = e.target.closest('tr[data-ag]'); if (g) { filtroFac.ag = $('#fac-ag').value = g.dataset.ag; filtroFac.ver = 'cobrar'; return pintar(); }
    const tr = e.target.closest('tr[data-id]'); if (!tr) return;
    const u = D.unidades.get(tr.dataset.id);
    if (e.target.closest('[data-pagar]')) return pagarFactura(u, pintar);
    if (e.target.closest('[data-facturar]')) return editarFactura(u, pintar);
    location.hash = `#/pieza/${u.id}`;
  });
  pintar();
  return pintar;
}

// ---------- ficha de la unidad ----------
function panelFactura(u, cb) {
  const f = facturaDe(u), activa = conFacturas(), edita = activa && yo.rol === 'admin';
  if (!deAgencia(u) || !puede('dinero') || (!activa && !f)) return '';
  if (!f && !sinCobroAqui(u, cb)) return `<section class="panel"><h2>Factura</h2><p class="tenue">Esta unidad lleva un precio de cobro directo.${edita ? ' Si se va a facturar a la agencia, primero bórrale el precio en «Editar cliente».' : ''}</p></section>`;
  const dato = (t, v) => (v ? `<div><dt>${t}</dt><dd>${v}</dd></div>` : ''), falta = saldoFactura(f), l = abonosFactura(f);
  return `<section class="panel" id="p-factura"><div class="entre"><h2>Factura</h2>${edita ? `<div class="fila">${f?.facturada && f.uuid ? '' : '<button type="button" class="boton chico" id="b-factura-xml">Subir XML</button>'}<button type="button" class="boton chico" id="b-factura">${f?.facturada ? 'Editar' : 'Anotar factura'}</button></div>` : ''}</div>
    <p>${estadoFactura(u)}${pendiente(f)}</p>
    ${f ? `<dl class="datos">${dato('Orden de compra', f.oc_recibida ? 'Recibida' : f.facturada ? '<span class="tenue">No anotada</span>' : '')}
      ${f.facturada ? `${dato('Factura', `<span class="mono">${esc(f.folio_factura || '')}</span> <span class="tenue">${fFecha(f.fecha_factura)}</span>`)}${dato('Subtotal', fDinero(f.subtotal))}${dato('IVA', fDinero(f.iva))}${dato('Total', `<b>${fDinero(f.total)}</b>`)}
        ${dato('Folio fiscal', f.uuid && `<span class="mono chica folio-fiscal">${esc(f.uuid)}</span>`)}${dato('Subida al portal', fFecha(f.fecha_portal))}${dato('Crédito', `${diasCredito(u, f)} días`)}${dato('Falta por pagar', falta ? `<b>${fDinero(falta)}</b>` : '')}
        ${dato('Complemento de pago', f.complemento_folio && `<span class="mono">${esc(f.complemento_folio)}</span> <span class="tenue">${fFecha(f.fecha_complemento)}</span>`)}` : ''}${dato('Notas', esc(f.notas))}</dl>` : ''}
    ${l.length ? `<h3 class="separa">Pagos</h3><ul class="pagos-fac">${l.map((a) => `<li><div><b>${fDinero(a.monto)}</b> ${a.ajuste ? 'diferencia dada por pagada' : esc(a.forma || '')}<div class="tenue chica">${fFecha(a.fecha)}${nombrePersona(a.por) ? ` · lo anotó ${esc(nombrePersona(a.por))}` : ''}${a.motivo ? ` · ${esc(a.motivo)}` : ''}</div></div>${edita ? `<button type="button" class="boton chico" data-quitar-pago="${esc(a.id)}">Quitar</button>` : ''}</li>`).join('')}</ul>` : ''}
    ${activa && falta ? '<button type="button" class="boton verde separa" id="b-pago-fac">Registrar pago</button>' : ''}</section>`;
}
function activarFactura(u, repintar) {
  $('#b-factura')?.addEventListener('click', () => editarFactura(u, repintar));
  $('#b-factura-xml')?.addEventListener('click', () => subirXmlFacturas(repintar, u));
  $('#b-pago-fac')?.addEventListener('click', () => pagarFactura(u, repintar));
  $('#p-factura')?.addEventListener('click', (e) => { const b = e.target.closest('[data-quitar-pago]'); if (b) quitarPagoFactura(u, b.dataset.quitarPago, repintar); });
}

// ---------- anotar o corregir (administrador; también sin internet) ----------
function editarFactura(u, alTerminar) {
  const f = facturaDe(u) || {}, v = (k) => esc(f[k] ?? ''), a = agenciaDe(u), conPagos = abonosFactura(f).length > 0;
  const m = abrirModal(`<h2>${f.facturada ? 'Editar factura' : 'Anotar factura'}</h2><p class="tenue"><span class="mono">${esc(u.folio || '')}</span> · ${vehiculo(u)} · ${esc(a?.nombre || '')}</p>
    <form id="f-fac" class="rejilla separa">
      <label class="check ancho"><input type="checkbox" name="oc_recibida" ${f.oc_recibida ? 'checked' : ''}> Ya llegó la orden de compra</label>
      <label>Folio de la factura<input name="folio_factura" class="mono" maxlength="40" autocomplete="off" value="${v('folio_factura')}"></label>
      <label>Fecha de la factura<input type="date" name="fecha_factura" max="${hoyISO()}" value="${v('fecha_factura')}"></label>
      <label>Subtotal<input name="subtotal" inputmode="decimal" autocomplete="off" value="${v('subtotal')}"></label>
      <label>IVA<input name="iva" inputmode="decimal" autocomplete="off" value="${v('iva')}"></label>
      <label>Total<input name="total" inputmode="decimal" autocomplete="off" value="${v('total')}"></label>
      <label>Días de crédito<input name="dias_credito" inputmode="numeric" maxlength="3" value="${esc(diasCredito(u, f))}"></label>
      <label>Subida al portal<input type="date" name="fecha_portal" max="${hoyISO()}" value="${v('fecha_portal')}"></label>
      <p class="tenue chica ancho" id="fac-nota" role="status"></p>
      <label>Folio del complemento de pago<input name="complemento_folio" class="mono" maxlength="40" autocomplete="off" value="${v('complemento_folio')}"></label>
      <label>Fecha del complemento<input type="date" name="fecha_complemento" value="${v('fecha_complemento')}"></label>
      <label class="ancho">Notas<textarea name="notas">${v('notas')}</textarea></label>
      ${f.facturada ? '' : `<label class="check ancho"><input type="checkbox" name="no_se_factura" ${f.no_se_factura ? 'checked' : ''}> Esta unidad no se factura (garantía, cortesía…)</label>`}
      <div class="fila fin ancho">${f.facturada && !conPagos ? '<button type="button" class="boton peligro" id="fac-cancelar">Cancelar factura</button>' : ''}<button type="button" class="boton" data-cancelar>Cerrar</button><button class="boton primario">Guardar</button></div></form>`);
  const fm = $('#f-fac', m), nota = $('#fac-nota', m);
  $('[data-cancelar]', m).onclick = cerrarModal;
  // Con uno de los importes se sacan los otros (IVA del 16 %), solo si están vacíos o los puso este mismo cálculo.
  let puesto = new Set();
  const pon = (k, n) => { if (!fm[k].value || puesto.has(k)) { fm[k].value = n.toFixed(2); puesto.add(k); } };
  const revisar = () => {
    const s = leerNumero(fm.subtotal.value), i = leerNumero(fm.iva.value), t = leerNumero(fm.total.value), base = fm.fecha_portal.value || fm.fecha_factura.value, dc = parseInt(fm.dias_credito.value, 10), l = [];
    if (s != null && i != null && t != null && Math.abs(s + i - t) > 0.05) l.push(`Subtotal más IVA da ${fDinero(s + i)}, no ${fDinero(t)}. Está bien si la factura lleva retenciones.`);
    if (base && dc >= 0) l.push(`Vence el ${fFecha(sumarDias(base, dc))}.`);
    const igual = fm.folio_factura.value.trim() && facturadas().find((x) => x.u.id !== u.id && String(x.f.folio_factura).toUpperCase() === fm.folio_factura.value.trim().toUpperCase());
    if (igual) l.push(`El folio ${fm.folio_factura.value.trim()} ya está anotado en la unidad ${igual.u.folio || ''}. Revisa que no sea la misma.`);
    nota.textContent = l.join(' ');
  };
  for (const k of ['subtotal', 'iva', 'total']) fm[k].addEventListener('change', () => {
    puesto.delete(k);
    const n = leerNumero(fm[k].value);
    if (n > 0 && k === 'subtotal') { pon('iva', n * 0.16); pon('total', n + (leerNumero(fm.iva.value) || 0)); }
    if (n > 0 && k === 'total' && (!fm.subtotal.value || puesto.has('subtotal'))) { pon('subtotal', n / 1.16); pon('iva', n - centavos(leerNumero(fm.subtotal.value) || 0)); }
    if (n >= 0 && k === 'iva' && leerNumero(fm.subtotal.value) > 0) pon('total', leerNumero(fm.subtotal.value) + n);
  });
  fm.addEventListener('change', revisar); revisar();
  $('#fac-cancelar', m)?.addEventListener('click', () => cancelarFactura(u, f, alTerminar));
  fm.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const d = datosForm(fm);
    for (const k of ['subtotal', 'iva', 'total']) d[k] = leerNumero(d[k]) ?? '';
    if (['subtotal', 'iva', 'total'].some((k) => d[k] !== '' && !(d[k] >= 0))) return aviso('Revisa los importes: van en números, por ejemplo 1500.50.', 'roja');
    const algo = d.folio_factura || d.fecha_factura || d.subtotal !== '' || d.iva !== '' || d.total !== '' || d.fecha_portal;
    if (algo || f.facturada) {
      const faltan = [['folio_factura', 'el folio'], ['fecha_factura', 'la fecha'], ['total', 'el total']].filter(([k]) => !d[k]);
      if (faltan.length) { fm[faltan[0][0]].focus(); return aviso(`A la factura le falta ${faltan.map(([, t]) => t).join(', ')}.`, 'roja'); }
      if (d.fecha_factura > hoyISO() || d.fecha_portal > hoyISO()) return aviso('La fecha no puede ser después de hoy.', 'roja');
      if (!/^\d{1,3}$/.test(d.dias_credito) || Number(d.dias_credito) > 365) return aviso('Los días de crédito van de 0 a 365.', 'roja');
      const abonado = centavos(Number(f.total || 0) - saldoFactura(f));
      if (conPagos && d.total < abonado) return aviso(`El total no puede ser menor a lo que ya se pagó (${fDinero(abonado)}).`, 'roja');
      if (d.no_se_factura) return aviso('Anotaste una factura y también que no se factura. Deja solo una de las dos.', 'roja');
      d.facturada = true; d.dias_credito = Number(d.dias_credito);
    } else delete d.dias_credito; // todavía sin factura: el crédito se fija al facturar
    const c = cambiosDe(f, d);
    if (f.uuid && c.folio_factura) c.uuid = null; // otro folio es otra factura: el folio fiscal ya no corresponde
    if (f.complemento_uuid && 'complemento_folio' in c) c.complemento_uuid = null;
    if (!Object.keys(c).length) return cerrarModal();
    try { await guardar('facturas', { unidad_id: u.id, ...c }, D.facturas.has(u.id) ? 'cambio' : 'nuevo'); } catch (e) { return aviso(e.message, 'roja'); }
    cerrarModal(); aviso(d.facturada ? 'Factura guardada.' : 'Guardado.', 'ok'); alTerminar?.();
  });
}
function cancelarFactura(u, f, alTerminar) {
  const m = abrirModal(`<h2>Cancelar factura</h2><p>La factura <b class="mono">${esc(f.folio_factura)}</b> por <b>${fDinero(f.total)}</b> deja de contar y la unidad regresa a «Por facturar».</p>
    <p class="tenue chica">Esto no la cancela ante el SAT: eso se hace en tu sistema de facturación.</p>
    <div class="fila fin separa"><button type="button" class="boton" data-cancelar>No, dejarla</button><button type="button" class="boton peligro" id="fac-si">Sí, cancelar factura</button></div>`);
  $('[data-cancelar]', m).onclick = cerrarModal;
  $('#fac-si', m).onclick = async () => {
    const vacio = Object.fromEntries(['folio_factura', 'uuid', 'fecha_factura', 'subtotal', 'iva', 'total', 'fecha_portal', 'dias_credito', 'complemento_folio', 'complemento_uuid', 'fecha_complemento'].map((k) => [k, null]));
    try { await guardar('facturas', { unidad_id: u.id, facturada: false, ...vacio, notas: [f.notas, `Se canceló la factura ${f.folio_factura} (${fDinero(f.total)}) el ${fFecha(hoyISO())}.`].filter(Boolean).join('\n') }); } catch (e) { return aviso(e.message, 'roja'); }
    cerrarModal(); aviso('Factura cancelada.', 'ok'); alTerminar?.();
  };
}

// ---------- pagos (con internet) ----------
function pagarFactura(u, alTerminar) {
  const f = facturaDe(u), falta = saldoFactura(f), admin = yo.rol === 'admin', idPago = crypto.randomUUID(); // mismo número si se reintenta: cuenta una vez
  const m = abrirModal(`<h2>Registrar pago</h2><p class="tenue">${esc(agenciaDe(u)?.nombre || '')} · factura <span class="mono">${esc(f.folio_factura || '')}</span> · <span class="mono">${esc(u.folio || '')}</span></p>
    <p class="grande-txt separa">Falta: <b>${fDinero(falta)}</b></p>
    <form id="f-pago-fac" class="rejilla separa">
      <label>Cuánto pagaron<input name="monto" inputmode="decimal" autocomplete="off" value="${falta}"></label>
      <label>Fecha<input type="date" name="fecha" max="${hoyISO()}" value="${hoyISO()}"></label>
      <label>Forma de pago<select name="forma">${FORMAS_FACTURA.map((x) => `<option>${x}</option>`).join('')}</select></label>
      <div class="ancho" id="pf-resta" hidden><p class="alerta" id="pf-txt" role="status"></p>${admin ? `<label class="check separa"><input type="checkbox" name="saldar"> Ya no van a pagar esa diferencia: darla por pagada</label>
        <label id="pf-motivo" hidden>¿Por qué?<input name="motivo" maxlength="300" placeholder="Ej. Retención, descuento acordado"></label>` : ''}</div>
      <div class="fila fin ancho"><button type="button" class="boton" data-cancelar>Cancelar</button><button class="boton verde">Registrar pago</button></div></form>`);
  const fm = $('#f-pago-fac', m), monto = () => leerNumero(fm.monto.value);
  const ver = () => {
    const resta = centavos(falta - (monto() ?? 0)), hay = monto() >= 0 && resta > 0;
    $('#pf-resta', m).hidden = !hay;
    if ($('#pf-motivo', m)) $('#pf-motivo', m).hidden = !fm.saldar.checked;
    $('#pf-txt', m).textContent = fm.saldar?.checked ? `Queda pagada. ${fDinero(resta)} no cuentan como dinero cobrado.` : `Quedará debiendo ${fDinero(resta)}.`;
  };
  fm.addEventListener('input', ver); fm.addEventListener('change', ver); ver();
  $('[data-cancelar]', m).onclick = cerrarModal;
  fm.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const n = monto(), saldar = !!fm.saldar?.checked && centavos(falta - n) > 0, motivo = fm.motivo?.value.trim() || '';
    if (!(n > 0) && !(n === 0 && saldar)) return aviso('Escribe cuánto pagaron, en números.', 'roja');
    if (centavos(n) > falta) return aviso(`Es más de lo que falta (${fDinero(falta)}).`, 'roja');
    if (!fm.fecha.value || fm.fecha.value > hoyISO()) return aviso('Revisa la fecha: no puede ser después de hoy.', 'roja');
    if (saldar && motivo.length < 5) return aviso('Escribe por qué se da por pagada (al menos 5 letras).', 'roja');
    if (!navigator.onLine) return aviso('Para registrar un pago se necesita internet.', 'roja');
    const b = $('button.verde', m); b.disabled = true;
    try {
      await sincronizarTodo(true); // la factura debe haber subido antes que su pago
      await rest('/rpc/factura_pagar', { method: 'POST', body: JSON.stringify({ p_unidad: u.id, p_id: idPago, p_monto: n, p_fecha: fm.fecha.value, p_forma: fm.forma.value, p_saldar: saldar, p_motivo: motivo || null }) });
      await sincronizarTodo();
      cerrarModal(); aviso(saldoFactura(facturaDe(u)) ? 'Pago registrado. Todavía falta una parte.' : 'Pago registrado. La factura quedó pagada.', 'ok'); alTerminar?.();
    } catch (e) { aviso(e.message, 'roja'); b.disabled = false; }
  });
}
function quitarPagoFactura(u, id, alTerminar) {
  const p = abonosFactura(facturaDe(u)).find((a) => a.id === id); if (!p) return;
  const m = abrirModal(`<h2>Quitar pago</h2><p>¿Quitar ${p.ajuste ? 'la diferencia dada por pagada' : 'el pago'} de <b>${fDinero(p.monto)}</b> del ${fFecha(p.fecha)}? La factura vuelve a deber esa cantidad.</p>
    <div class="fila fin separa"><button type="button" class="boton" data-cancelar>No, dejarlo</button><button type="button" class="boton peligro" id="pf-quitar">Sí, quitarlo</button></div>`);
  $('[data-cancelar]', m).onclick = cerrarModal;
  $('#pf-quitar', m).onclick = async (ev) => {
    if (!navigator.onLine) return aviso('Para quitar un pago se necesita internet.', 'roja');
    ev.target.disabled = true;
    try {
      await rest('/rpc/factura_quitar_pago', { method: 'POST', body: JSON.stringify({ p_unidad: u.id, p_id: id }) });
      await sincronizarTodo();
      cerrarModal(); aviso('Pago quitado.', 'ok'); alTerminar?.();
    } catch (e) { aviso(e.message, 'roja'); ev.target.disabled = false; }
  };
}

// ---------- avisos en otras pantallas ----------
const avisoVencidas = () => {
  if (!conFacturas()) return '';
  const l = facturasPorCobrar().filter((x) => facturaVencida(x.u, x.f));
  return l.length ? `<p class="alerta roja separa">${l.length === 1 ? 'Hay 1 factura vencida' : `Hay ${l.length} facturas vencidas`} por ${fDinero(centavos(l.reduce((s, x) => s + saldoFactura(x.f), 0)))}. <a href="#/facturas">Ver facturas</a></p>` : '';
};
const notaPorFactura = () => (conFacturas() ? `<p class="tenue separa">Aquí van los cobros directos. Las agencias deben ${fDinero(centavos(facturasPorCobrar().reduce((s, x) => s + saldoFactura(x.f), 0)))} por factura: <a href="#/facturas">ver Facturas</a>.</p>` : '');

// ---------- Excel ----------
function hojasFacturas() {
  const todas = facturadas().sort((a, b) => String(b.f.fecha_factura || '').localeCompare(String(a.f.fecha_factura || ''))), cobrar = facturasPorCobrar();
  if (!conFacturas() && !todas.length) return [];
  const ag = (u) => agenciaDe(u)?.nombre || '', neg = (v) => ({ v, s: 'negrita' }), dn = (v) => ({ v: centavos(v), s: 'dineroNegrita' });
  const tF = ['Factura', 'Fecha', 'Agencia', 'Folio', 'Vehículo', 'Placa', 'No. de orden', 'Orden de compra', 'Subtotal', 'IVA', 'Total', 'Subida al portal', 'Días de crédito', 'Vence', 'Cobrado', 'Diferencia dada por pagada', 'Falta', 'Pagada el', 'Complemento', 'Fecha del complemento', 'Folio fiscal', 'Notas'];
  const filasF = todas.map(({ u, f }) => [f.folio_factura, fecX(f.fecha_factura), ag(u), u.folio, vehiculoTxt(u), u.placa, u.num_orden, f.oc_recibida ? 'Sí' : '', dinX(f.subtotal), dinX(f.iva), dinX(f.total), fecX(f.fecha_portal), { v: diasCredito(u, f), s: 'entero' }, fecX(venceFactura(u, f)),
    dinX(pagadoFactura(f)), dinX(centavos(Number(f.total) - pagadoFactura(f) - saldoFactura(f)) || null), dinX(saldoFactura(f)), fecX(f.fecha_pago), f.complemento_folio, fecX(f.fecha_complemento), f.uuid, f.notas]);
  const tC = ['Agencia', 'Folio', 'Vehículo', 'Placa', 'Factura', 'Fecha', 'Total', 'Falta', 'Vence', 'Días vencida'];
  const filasC = cobrar.map(({ u, f }) => [ag(u), u.folio, vehiculoTxt(u), u.placa, f.folio_factura, fecX(f.fecha_factura), dinX(f.total), dinX(saldoFactura(f)), fecX(venceFactura(u, f)), facturaVencida(u, f) ? { v: dias(venceFactura(u, f)), s: 'entero' } : '']);
  const tS = ['Agencia', 'Folio', 'Vehículo', 'Placa', 'Terminada', 'Entregada', 'Orden de compra'], sin = porFacturar();
  return [
    { nombre: 'Facturas', anchos: [12, 11, 20, 12, 30, 11, 12, 10, 13, 12, 13, 11, 9, 11, 13, 13, 13, 11, 13, 12, 38, 30], filas: [encX(tF), ...filasF], congelar: 1, filtro: filtroX(tF.length, filasF.length + 1) },
    { nombre: 'Por cobrar agencias', anchos: [20, 12, 30, 11, 12, 11, 13, 13, 11, 9], filas: [encX(tC), ...filasC, [], ['', '', '', '', '', '', neg('Total'), dn(cobrar.reduce((s, x) => s + saldoFactura(x.f), 0))]], congelar: 1, filtro: filtroX(tC.length, filasC.length + 1) },
    { nombre: 'Por facturar', anchos: [20, 12, 30, 11, 11, 11, 12], filas: [encX(tS), ...sin.map(({ u, f }) => [ag(u), u.folio, vehiculoTxt(u), u.placa, fecX(u.fecha_terminacion), fecX(u.fecha_entrega), f?.oc_recibida ? 'Sí' : ''])], congelar: 1, filtro: filtroX(tS.length, sin.length + 1) },
  ];
}

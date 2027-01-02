// Vehículos y agencias (función «agencias», supabase/automotriz.sql). Solo cambia pantallas en la empresa que la tiene prendida.
// Una unidad de agencia trae su propio folio, no lleva precio aquí (se cobra por factura) y no entra al CRM.
// El técnico/a no ve de qué agencia es, igual que no ve al cliente; supervisión solo ve el nombre (vista agencias_nombres).
'use strict';

const conAgencias = (p = yo) => !!p?.agencias && !sinPiezas(p);
const deAgencia = (u) => !!u?.agencia_id;
const SERVICIOS = ['Siniestro', 'Garantía', 'Particular', 'Otro'];
// Una unidad de agencia sin precio se cobra por factura: no se le pide precio ni saldo.
const sinCobroAqui = (u, cb) => deAgencia(u) && !(Number(cb?.precio) > 0) && !(Number(cb?.anticipo) > 0);

// ---------- cómo se ve ----------
const placaHtml = (u) => (u.placa ? `<span class="placa">${esc(u.placa)}</span>` : '');
const vehiculoTxt = (u) => [u.tipo, u.marca, u.modelo, u.anio, u.color].filter(Boolean).join(' ');
// Quién la dejó, para las listas de la oficina: la agencia (y debajo el cliente del vehículo) o el cliente.
function quienDeja(u) {
  const c = D.cobros.get(u.id)?.cliente || '';
  return deAgencia(u) ? `<b>${esc(agenciaDe(u)?.nombre || 'Agencia')}</b>${c ? `<div class="tenue chica">${esc(c)}</div>` : ''}` : esc(c);
}
const quienDejaTxt = (u) => (deAgencia(u) ? agenciaDe(u)?.nombre || 'Agencia' : D.cobros.get(u.id)?.cliente || '');

// ---------- filtro del tablero y de Piezas ----------
const filtroAgencias = (id, sel = '') => (!conAgencias() || yo.rol === 'editor' ? ''
  : `<select id="${id}" aria-label="Agencia"><option value="">Agencias y particulares</option><option value="-"${sel === '-' ? ' selected' : ''}>Solo particulares</option>${opcionesAgencias(sel)}</select>`);
const pasaAgencia = (u, v) => !v || (v === '-' ? !u.agencia_id : u.agencia_id === v);
const pareceSuPlaca = (u, q) => { const p = normalizarPlaca(q); return p.length > 2 && normalizarPlaca(u.placa).includes(p); };

// ---------- datos del vehículo en los formularios ----------
const campoPlaca = (u) => `<label><span>Placa<span data-de="agencia"${u ? ' hidden' : ''}> *</span></span><input name="placa" class="mayus mono" maxlength="12" autocapitalize="characters" autocomplete="off" value="${esc(u?.placa ?? '')}"></label>`;
const campoAnio = (u) => `<label>Año<input name="anio" inputmode="numeric" maxlength="4" autocomplete="off" value="${esc(u?.anio ?? '')}"></label>`;
const campoOrden = (u) => `<label data-de="agencia">No. de orden<input name="num_orden" class="mono" maxlength="30" autocomplete="off" value="${esc(u?.num_orden ?? '')}"></label>`;
const campoServicio = (u) => `<label data-de="agencia">Servicio<select name="servicio"><option value=""></option>${[...new Set([...SERVICIOS, u?.servicio].filter(Boolean))].map((s) => `<option${s === u?.servicio ? ' selected' : ''}>${esc(s)}</option>`).join('')}</select></label>`;

// Deja la placa pegada y en mayúsculas y el año como número. Regresa el error, o ''.
function leerVehiculo(d) {
  if (d.placa != null) d.placa = normalizarPlaca(d.placa);
  if (!d.anio) return '';
  const n = Number(d.anio), tope = new Date().getFullYear() + 2;
  if (!/^\d{4}$/.test(d.anio) || n < 1900 || n > tope) return 'El año del vehículo va con cuatro números, por ejemplo 2021.';
  d.anio = n;
  return '';
}
const avisoVin = (v) => (v && v.length !== 17 ? `El VIN lleva 17 letras y números; este tiene ${v.length}. Revísalo.` : '');
const folioDeAgencia = (folio, a) => normalizarFolio(folio, a?.prefijo_folio, a?.digitos_folio);
const ejemploFolio = (a) => (a?.prefijo_folio ? a.prefijo_folio + '123'.padStart(a.digitos_folio || 0, '0') : '');
const folioRepetido = (agenciaId, folio, salvo) => (folio ? vivos('unidades').find((u) => u.id !== salvo && (u.agencia_id || null) === (agenciaId || null) && String(u.folio || '').toUpperCase() === folio) : null);

// ---------- recibir: primero de dónde viene ----------
function bloqueOrigen() {
  const l = vivos('agencias').filter((a) => a.activa !== false).sort((a, b) => a.nombre.localeCompare(b.nombre));
  return `<section class="panel"><fieldset class="origenes"><legend>¿De dónde viene?</legend>
    ${l.map((a) => `<label><input type="radio" name="viene" value="${a.id}"><span>${esc(a.nombre)}</span></label>`).join('')}
    <label><input type="radio" name="viene" value="particular"${l.length ? '' : ' checked'}><span>Particular</span></label></fieldset>
    ${l.length ? '' : `<p class="tenue chica separa">Todavía no hay agencias. ${yo.rol === 'admin' ? 'Agrégalas en <a href="#/config">Configuración</a>, en «Agencias».' : 'El administrador/a las agrega en Configuración.'}</p>`}</section>`;
}
const agenciaElegida = (f) => { const v = f.querySelector('[name="viene"]:checked')?.value; return v && v !== 'particular' ? D.agencias.get(v) || null : null; };
// Enseña solo lo que toca según de dónde viene, y revisa placa y folio al escribirlos.
function activarOrigen(f) {
  const pintar = () => {
    const elegido = !!f.querySelector('[name="viene"]:checked'), a = agenciaElegida(f);
    f.querySelectorAll('[data-despues]').forEach((x) => (x.hidden = !elegido));
    f.querySelectorAll('[data-de]').forEach((x) => (x.hidden = !elegido || x.dataset.de !== (a ? 'agencia' : 'particular')));
    f.folio.placeholder = ejemploFolio(a) ? `Ej. ${ejemploFolio(a)}` : '';
    revisarFolio();
  };
  const revisarFolio = () => {
    const a = agenciaElegida(f), caja = $('#folio-previo', f);
    if (a && f.folio.value) f.folio.value = folioDeAgencia(f.folio.value, a);
    const ya = a && folioRepetido(a.id, f.folio.value);
    caja.innerHTML = ya ? `<div class="alerta roja">El folio <b class="mono">${esc(f.folio.value)}</b> de ${esc(a.nombre)} ya está registrado: ${vehiculo(ya)}. <a href="#/pieza/${ya.id}" target="_blank" rel="noopener">Abrirla</a></div>` : '';
  };
  const revisarPlaca = () => {
    const p = (f.placa.value = normalizarPlaca(f.placa.value)), caja = $('#placa-previa', f);
    const previas = p.length < 4 ? [] : vivos('unidades').filter((u) => normalizarPlaca(u.placa) === p).sort((x, y) => String(y.fecha_ingreso || '').localeCompare(String(x.fecha_ingreso || '')));
    const dentro = previas.find(enTaller), u = dentro || previas[0];
    caja.innerHTML = !u ? '' : `<div class="alerta${dentro ? ' roja' : ''}">${dentro ? 'Este vehículo <b>ya está en el taller</b>' : `Este vehículo ya vino el ${fFecha(u.fecha_ingreso)}`}: <b class="mono">${esc(u.folio || 'sin folio')}</b> · ${esc(quienDejaTxt(u))} · ${esc(vehiculoTxt(u))}.
      <span class="fila separa"><button type="button" class="boton chico" data-copiar-vehiculo>Copiar sus datos</button><a class="boton chico" href="#/pieza/${u.id}" target="_blank" rel="noopener">Abrirla</a></span></div>`;
    $('[data-copiar-vehiculo]', caja)?.addEventListener('click', () => { copiarVehiculo(f, u); caja.innerHTML = ''; });
  };
  f.querySelectorAll('[name="viene"]').forEach((r) => r.addEventListener('change', pintar));
  f.folio.addEventListener('change', revisarFolio);
  f.placa.addEventListener('change', revisarPlaca);
  f.vin?.addEventListener('change', () => { $('#vin-previo', f).textContent = avisoVin(f.vin.value.trim()); });
  pintar();
}
// Solo llena lo que está vacío. El cliente se copia si viene de la misma parte que la vez pasada.
function copiarVehiculo(f, u) {
  const tipo = f.tipo;
  if (u.tipo && !tipo.value) { if (tipo.tagName === 'SELECT' && ![...tipo.options].some((o) => o.value === u.tipo)) tipo.add(new Option(u.tipo, u.tipo), 1); tipo.value = u.tipo; }
  for (const k of ['vin', 'marca', 'modelo', 'anio', 'color']) if (f[k] && u[k] && !f[k].value) f[k].value = u[k];
  const c = D.cobros.get(u.id);
  if (c && (agenciaElegida(f)?.id || null) === (u.agencia_id || null)) for (const k of ['cliente', 'telefono', 'correo']) if (c[k] && !f[k].value) f[k].value = c[k];
  aviso('Datos copiados. Revísalos antes de guardar.', 'ok');
}
// Lo que se agrega a la unidad al guardarla. Regresa { error, campo } si algo no está bien.
function datosDeOrigen(f, d) {
  const a = agenciaElegida(f), mal = leerVehiculo(d);
  if (mal) return { error: mal, campo: 'anio' };
  const extra = { placa: d.placa || null, anio: d.anio || null };
  if (!a) return { a: null, extra };
  const folio = folioDeAgencia(d.folio, a), ya = folioRepetido(a.id, folio);
  if (ya) return { error: `El folio ${folio} de ${a.nombre} ya está registrado.`, campo: 'folio' };
  return { a, extra: { ...extra, agencia_id: a.id, folio, num_orden: d.num_orden || null, servicio: d.servicio || null } };
}

// ---------- corregir ----------
const camposAgenciaEdicion = (u) => (!conAgencias() && !deAgencia(u) ? '' : `${puede('editar') ? `<label>Viene de<select name="agencia_id"><option value="">Particular</option>${opcionesAgencias(u.agencia_id)}</select></label>` : ''}${campoOrden(u)}${campoServicio(u)}`);
// Revisa lo corregido. d ya trae placa y vin en mayúsculas. Regresa el error, o ''.
function revisarCorreccion(u, d) {
  const mal = leerVehiculo(d);
  if (mal) return mal;
  if (d.folio == null) return ''; // supervisión no lo cambia
  const agencia = d.agencia_id === undefined ? u.agencia_id : d.agencia_id || null;
  if (!agencia) return d.folio && folioRepetido(null, d.folio.toUpperCase(), u.id) ? `El folio ${d.folio} ya está registrado.` : '';
  const a = D.agencias.get(agencia);
  if (d.folio !== u.folio || agencia !== u.agencia_id) d.folio = folioDeAgencia(d.folio, a);
  if (!d.folio) return 'Escribe el folio de la agencia.';
  return folioRepetido(agencia, d.folio, u.id) ? `El folio ${d.folio} de ${a?.nombre || 'esa agencia'} ya está registrado.` : '';
}

// ---------- ficha ----------
function panelAgencia(u, cb) {
  const a = agenciaDe(u), dato = (t, v) => (v ? `<div><dt>${t}</dt><dd>${v}</dd></div>` : '');
  return `<section class="panel"><div class="entre"><h2>Agencia</h2>${puede('editar') ? '<button class="boton chico" id="b-cobro">Editar cliente</button>' : ''}</div>
    <dl class="datos">${dato('Agencia', `<b>${esc(a?.nombre || 'Agencia')}</b>`)}${dato('WhatsApp', esc(a?.whatsapp))}${dato('Correo', esc(a?.correo))}
      ${puede('dinero') && a?.rfc ? dato('RFC', `<span class="mono">${esc(a.rfc)}</span>`) : ''}${dato('Cliente del vehículo', esc(cb?.cliente))}${dato('Teléfono', esc(cb?.telefono))}${dato('Correo del cliente', esc(cb?.correo))}</dl>${pendiente(cb)}</section>`;
}

// ---------- mensaje para la agencia ----------
function textoAgencia(u, historial, { todos, vin, alta }) {
  const avances = historial.filter((h) => h.estatus_id), ultimo = avances[0];
  const l = [`*${cfg('nombre_taller') || ''}* — ${alta ? 'Recibimos la unidad' : 'Avance de la unidad'}`, '', `Folio: ${u.folio || ''}`];
  if (u.num_orden) l.push(`Orden: ${u.num_orden}`);
  if (u.placa) l.push(`Placa: ${u.placa}`);
  if (vehiculoTxt(u)) l.push(`Vehículo: ${vehiculoTxt(u)}`);
  if (vin && u.vin) l.push(`VIN: ${u.vin}`);
  if (u.servicio) l.push(`Servicio: ${u.servicio}`);
  if (alta && u.trabajo) l.push(`Trabajo: ${u.trabajo}`);
  l.push(`Recibida: ${fFecha(u.fecha_ingreso)}`);
  if (u.fecha_promesa && !u.fecha_entrega) l.push(`Entrega estimada: ${fFecha(u.fecha_promesa)}`);
  if (!alta) {
    l.push('', `*Estatus: ${estatusDe(u)?.nombre || 'Recibida'}*${ultimo ? ` (desde ${fFecha(ultimo.fecha)})` : ''}`);
    const hist = todos ? avances : avances.slice(0, 3);
    if (hist.length) l.push('', todos ? 'Avances:' : 'Últimos avances:', ...[...hist].reverse().map((h) => `• ${fFecha(h.fecha)} — ${D.estatus.get(h.estatus_id)?.nombre || h.estatus_nombre || ''}`));
    if (u.fecha_entrega) l.push('', `Entregada el ${fFecha(u.fecha_entrega)}.`);
  }
  if (cfg('telefono_taller')) l.push('', `Dudas: ${cfg('telefono_taller')}`);
  return l.join('\n');
}

// ---------- Configuración → Agencias ----------
function bloqueAgencias() {
  if (!conAgencias()) return '';
  const l = vivos('agencias').sort((a, b) => a.nombre.localeCompare(b.nombre));
  return `<section class="panel" id="p-agencias"><div class="entre"><h2>Agencias</h2><button class="boton chico" id="b-agencia">+ Agregar agencia</button></div>
    <p class="tenue chica">Salen como botones al recibir un vehículo. Cada una lleva su propio folio.</p>
    ${l.length ? `<div class="tabla-caja"><table><thead><tr><th>Agencia</th><th>Folio</th><th>Crédito</th><th></th></tr></thead><tbody id="t-agencias">
    ${l.map((a) => `<tr class="clic" data-ag="${a.id}"><td><b>${esc(a.nombre)}</b>${a.activa === false ? ' <span class="pastilla no">inactiva</span>' : ''}${pendiente(a)}${a.rfc ? `<div class="tenue chica mono">${esc(a.rfc)}</div>` : ''}</td>
      <td class="mono">${ejemploFolio(a) ? esc(ejemploFolio(a)) : '<span class="tenue">libre</span>'}</td><td>${a.dias_credito ?? 30} días</td><td class="derecha"><button type="button" class="boton chico">Editar</button></td></tr>`).join('')}
    </tbody></table></div>` : '<p class="vacio">Todavía no hay agencias.</p>'}</section>`;
}
function activarAgencias() {
  $('#b-agencia')?.addEventListener('click', () => editarAgencia());
  $('#t-agencias')?.addEventListener('click', (e) => { const tr = e.target.closest('[data-ag]'); if (tr) editarAgencia(D.agencias.get(tr.dataset.ag)); });
}

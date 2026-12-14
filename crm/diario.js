// Trabajo diario del CRM real: bandeja con asistente, catálogo, ajustes y reportes. Usa lo de conectado.js y las
// reglas con candado de la demostración (reglas.js). El canal es simulado: nada sale a Meta. El asistente solo
// SUGIERE; una persona revisa y envía.
'use strict';

const R = CRM.reglas;
const conf = (k, porDefecto = '') => D.config[k] ?? porDefecto;
const especialista = () => conf('crm_especialista') || 'nuestra especialista';
const vigenciaDias = () => Number(conf('crm_vigencia_dias')) || 7;
const anticipoConf = () => ({ tipo: conf('crm_anticipo_tipo'), valor: conf('crm_anticipo_valor') });
const activos = () => D.catalogo.filter((s) => s.activo);
const mensajesDe = (id) => D.mensajes.filter((m) => m.cliente_id === id);
const cuando = (t) => new Date(t).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const servicioEn = (texto) => activos().find((s) => s.sinonimos.length && new RegExp(R.clavesDe(s.sinonimos), 'i').test(texto));

// Qué contestaría el asistente al último mensaje del cliente. Devuelve { texto, pasar, motivo }.
function sugerencia(c) {
  const todos = mensajesDe(c.id).filter((m) => m.de !== 'nota'), ultimo = todos.at(-1);
  if (!ultimo || ultimo.de !== 'cliente') return null;
  const t = ultimo.texto, E = (x) => R.conEspecialista(x, especialista()), negocio = conf('nombre_taller', 'el taller');
  if (R.esBaja(t)) return { texto: 'Listo, ya no te mandaremos recordatorios ni promociones. Si tienes una pieza con nosotros, solo te avisaremos de su avance.' };
  if (c.con_persona) return { pasar: true, motivo: 'La atiende una persona: el asistente no contesta' };
  if (R.preguntaSiEsBot(t)) return { texto: E(`Te responde el asistente automático del equipo de ${negocio}. Si prefieres, te atiende {especialista}.`) };
  const s = R.semaforo(t, { marcas_alto_valor: ['Hermès', 'Hermes', 'Birkin', 'Kelly'], fuera_de_catalogo: ['forro', 'zapato', 'chamarra', 'ropa', 'cinturón', 'grabado', 'iniciales', 'cambiar de color'] });
  if (s.pasar) return { pasar: true, motivo: s.motivo, texto: E(s.motivo.startsWith('Cliente molesto') ? 'Lamento el inconveniente. Te paso ahora mismo con {especialista}.' : 'Para eso te paso con {especialista}.') };
  const piezas = piezasDe(c.id), viva = piezas.filter((u) => estatusDe(u)?.tipo !== 'entregada').at(-1);
  let texto = null, importes = [];
  if (/\bsaldo\b|cu[aá]nto (debo|me falta|resta)/i.test(t) && piezas.length) {
    const u = viva || piezas.at(-1), saldo = saldoDe(u.id);
    importes = [saldo]; texto = saldo ? `Tu saldo pendiente del folio ${u.folio} es de ${R.pesos(saldo)}.` : `No tienes saldo pendiente en el folio ${u.folio}.`;
  } else if (/c[oó]mo va|estatus|avance|ya (est[aá]|qued)|mi (bolsa|pieza)\?/i.test(t)) {
    if (!viva) return { pasar: true, motivo: 'Pregunta por una pieza que no está en el taller', texto: E('Déjame confirmarlo con {especialista}.') };
    texto = `Tu ${nombrePieza(viva)} (folio ${viva.folio}) está en «${estatusDe(viva)?.nombre}».`;
  } else {
    const servicio = servicioEn(t);
    if (servicio) texto = R.frasePrecio(servicio) + ' ¿Me mandas fotos de frente, atrás, del daño y de los herrajes?';
    else if (/precio|cu[aá]nto|costo|cotiz/i.test(t) && activos().length) texto = `Nuestros servicios van desde ${R.pesos(Math.min(...activos().map((x) => x.desde)))}. El precio real lo confirma {especialista} al revisar tu pieza.`;
    else if (/^\s*(hola|buen[oa]s)/i.test(t)) texto = `¡Hola! Te escribe el asistente automático de ${negocio}. ¿En qué podemos ayudarte?`;
    else if (/📷|foto/i.test(t)) texto = 'Gracias, se la paso a {especialista}.';
  }
  if (!texto) return { pasar: true, motivo: 'El asistente no sabe contestar esto', texto: E('Déjame confirmarlo con {especialista}.') };
  texto = E(texto);
  const v = R.revisarMensajeIA(texto, { desde: activos().map((x) => Number(x.desde)), importes });
  return v.ok ? { texto } : { pasar: true, motivo: 'Bloqueado por las reglas: ' + v.motivos.join('; ') };
}

function conversacion(c) {
  const ms = mensajesDe(c.id), s = sugerencia(c), ultimoCliente = ms.filter((m) => m.de === 'cliente').at(-1);
  const p = ultimoCliente ? R.politica({ canal: c.origen === 'instagram' ? 'Instagram' : c.origen === 'facebook' ? 'Facebook' : 'WhatsApp', ultimoClienteEn: Date.parse(ultimoCliente.creado_en), ahora: Date.now(), quien: 'persona', consentimiento: c.permiso_avisos, baja: c.baja }) : null;
  return `<section class="panel"><h2>Conversación <span class="tenue chica">(canal de prueba: no se manda a nadie)</span></h2>
    ${c.baja ? '<p class="alerta">Pidió la BAJA: no le mandes recordatorios ni promociones.</p>' : ''}
    <div class="chat-real">${ms.slice(-40).map((m) => `<div class="burbuja de-${m.de}"><span>${esc(m.texto)}</span><small class="tenue">${{ cliente: 'Cliente', persona: 'Equipo', ia: 'Asistente', nota: 'Nota interna' }[m.de]} · ${cuando(m.creado_en)}</small></div>`).join('') || '<p class="tenue">Sin mensajes.</p>'}</div>
    ${s?.pasar ? `<p class="alerta"><b>Atender en persona:</b> ${esc(s.motivo)}</p>` : ''}
    <p class="chica">Quién atiende: <b>${c.con_persona ? 'una persona' : 'asistente (sugiere)'}</b> <button type="button" class="boton chico" data-atiende="${c.id}">${c.con_persona ? 'Devolver al asistente' : 'La tomo yo'}</button>${p ? ` <span class="tenue">${esc(p.motivo)}</span>` : ''}</p>
    <form data-f="responder" data-c="${c.id}" data-toma="${s?.pasar ? 1 : ''}"><label>Respuesta${s?.texto ? ' (sugerida, revísala)' : ''}<textarea name="texto" rows="3" required>${esc(s?.texto || '')}</textarea></label><button class="boton primario">Enviar respuesta</button></form>
    <form data-f="nota-chat" data-c="${c.id}" class="escribir"><input name="texto" placeholder="Nota interna (el cliente no la ve)" required autocomplete="off"><button class="boton">Guardar nota</button></form>
    ${vende() ? `<form data-f="entrante" data-c="${c.id}" class="escribir"><input name="texto" placeholder="Probar: escribe como si fueras el cliente" required autocomplete="off"><button class="boton">Simular mensaje</button></form>` : ''}</section>`;
}

function bandeja() {
  const filas = D.clientes.map((c) => ({ c, u: mensajesDe(c.id).filter((m) => m.de !== 'nota').at(-1) })).filter((x) => x.u)
    .sort((a, b) => String(b.u.creado_en).localeCompare(String(a.u.creado_en)));
  const fila = ({ c, u }) => `<a class="opcion" href="#/cliente/${c.id}"><span><b>${esc(c.nombre)}</b><br><span class="tenue chica">${esc(u.texto.slice(0, 70))}</span></span><span class="chica">${u.de === 'cliente' ? '<b>Sin responder</b><br>' : ''}${c.con_persona ? 'Persona' : 'Asistente'} · ${cuando(u.creado_en)}</span></a>`;
  const sin = filas.filter((x) => x.u.de === 'cliente');
  return `<h1>Bandeja</h1><p class="tenue">Canal de prueba: todavía no está conectado WhatsApp, Instagram ni Facebook. Para probar, abre un cliente y usa «Simular mensaje».</p>
    <section class="panel"><h2>Sin responder (${sin.length})</h2>${sin.map(fila).join('') || '<p class="tenue">Nada pendiente.</p>'}</section>
    <section class="panel separa"><h2>Todas</h2>${filas.map(fila).join('') || '<p class="tenue">Todavía no hay conversaciones.</p>'}</section>`;
}

function catalogoVista() {
  const admin = yo.rol === 'admin';
  const fila = (s) => admin ? `<form data-f="servicio" data-id="${s.id}" class="panel separa"><label>Servicio<input name="nombre" value="${esc(s.nombre)}" required></label><label>Precio «desde»<input name="desde" inputmode="decimal" value="${Number(s.desde)}" required></label>
      <label>También se dice (con comas)<input name="sinonimos" value="${esc(s.sinonimos.join(', '))}"></label><label class="check"><input type="checkbox" name="activo" ${s.activo ? 'checked' : ''}> Activo</label><button class="boton">Guardar</button></form>`
    : `<div class="opcion"><span><b>${esc(s.nombre)}</b></span><span>desde ${dinero(s.desde)}</span></div>`;
  return `<h1>Catálogo</h1><p class="tenue">El asistente solo dice precios «desde» de esta lista. El precio real siempre lo pone una persona al cotizar.</p>
    ${admin ? D.catalogo.map(fila).join('') : `<section class="panel">${activos().map(fila).join('')}</section>`}
    ${admin ? '<form data-f="servicio" class="panel separa"><h2>Servicio nuevo</h2><label>Servicio<input name="nombre" required></label><label>Precio «desde»<input name="desde" inputmode="decimal" required></label><label>También se dice (con comas)<input name="sinonimos"></label><button class="boton primario">Agregar</button></form>' : ''}`;
}

function ajustesVista() {
  if (yo.rol !== 'admin') return '<div class="panel vacio">Los ajustes los cambia el administrador.</div>';
  const a = anticipoConf();
  return `<h1>Ajustes</h1><form data-f="ajustes" class="panel"><label>Cómo se le llama a quien atiende<input name="especialista" value="${esc(especialista())}" required></label>
    <label>Vigencia de las cotizaciones (días)<input type="number" min="1" max="90" name="vigencia" value="${vigenciaDias()}" required></label>
    <label>Anticipo<select name="tipo"><option value="" ${!a.tipo ? 'selected' : ''}>Sin decidir (no se menciona)</option><option value="porcentaje" ${a.tipo === 'porcentaje' ? 'selected' : ''}>Porcentaje del total</option><option value="fijo" ${a.tipo === 'fijo' ? 'selected' : ''}>Cantidad fija</option></select></label>
    <label>Cuánto<input name="valor" inputmode="decimal" value="${esc(a.valor)}"></label><button class="boton primario">Guardar ajustes</button></form>${ajustesCamino()}`;
}

let mesReporte = hoy().slice(0, 7);
function reportes() {
  const enMes = (t) => String(t || '').slice(0, 7) === mesReporte;
  const nuevos = D.clientes.filter((c) => enMes(c.creado_en)), cots = D.cotizaciones.filter((q) => enMes(q.creado_en));
  const aceptadas = cots.filter((q) => q.estado === 'aceptada').length, cobros = D.pagos.filter((p) => enMes(p.fecha));
  const suma = (l) => l.reduce((s, x) => s + Number(x.monto), 0);
  const vencidas = D.unidades.filter((u) => u.fecha_promesa && u.fecha_promesa < hoy() && !['entregada', 'por_recibir'].includes(estatusDe(u)?.tipo));
  const porGrupo = (l, f) => Object.entries(l.reduce((m, x) => ((m[f(x) || 'sin dato'] = [...(m[f(x) || 'sin dato'] || []), x]), m), {}));
  const fila = (a, b) => `<div class="opcion"><span>${esc(a)}</span><span><b>${esc(b)}</b></span></div>`;
  return `<h1>Reportes</h1><label>Mes<input type="month" id="mes" value="${mesReporte}"></label>
    <div class="rejilla-kpi">
      <section class="panel"><h2>Clientes nuevos: ${nuevos.length}</h2>${porGrupo(nuevos, (c) => c.origen).map(([k, v]) => fila(k, v.length)).join('') || '<p class="tenue">Ninguno.</p>'}</section>
      <section class="panel"><h2>Cotizaciones</h2>${fila('Enviadas', cots.length)}${fila('Aceptadas', aceptadas)}${fila('Conversión', cots.length ? Math.round(aceptadas * 100 / cots.length) + '%' : '—')}</section>
      <section class="panel"><h2>Cobrado: ${dinero(suma(cobros))}</h2>${porGrupo(cobros, (p) => p.forma).map(([k, v]) => fila(k, dinero(suma(v)))).join('') || '<p class="tenue">Sin pagos.</p>'}</section>
      <section class="panel"><h2>Por cobrar hoy</h2>${fila('Saldo pendiente', dinero(D.clientes.reduce((s, c) => s + saldoCliente(c.id), 0)))}</section>
      <section class="panel"><h2>Entregas vencidas: ${vencidas.length}</h2>${vencidas.map((u) => `<a class="opcion" href="#/cliente/${u.cliente_id}"><span>Folio ${esc(u.folio)} · ${esc(nombrePieza(u))}</span><span>${fecha(u.fecha_promesa)}</span></a>`).join('') || '<p class="tenue">Ninguna.</p>'}</section>
    </div>`;
}

document.addEventListener('submit', (ev) => {
  const f = ev.target, tipo = f.dataset.f, v = Object.fromEntries(new FormData(f)), b = f.querySelector('button'), c = f.dataset.c;
  if (tipo === 'responder') return hacer(async () => {
    await alta('mensajes', { cliente_id: c, de: 'persona', canal: 'simulado', texto: v.texto.trim() });
    if (f.dataset.toma) await cambia('clientes', `id=eq.${c}`, { con_persona: true });
    f.reset();
  }, 'Respuesta guardada (canal de prueba).', b);
  if (tipo === 'nota-chat') return hacer(() => alta('mensajes', { cliente_id: c, de: 'nota', canal: 'simulado', texto: v.texto.trim() }), 'Nota guardada.', b);
  if (tipo === 'entrante') return hacer(() => rest('rpc/crm_mensaje_entrante', { metodo: 'POST', cuerpo: { p_cliente: c, p_texto: v.texto } }), 'Mensaje de prueba recibido.', b);
  if (tipo === 'servicio') {
    const fila = { nombre: v.nombre.trim(), desde: numero(v.desde), sinonimos: v.sinonimos.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean) };
    if (!(fila.desde > 0)) return avisar('Escribe el precio con números.', true);
    return hacer(() => (f.dataset.id ? cambia('catalogo', `id=eq.${f.dataset.id}`, { ...fila, activo: !!v.activo }) : alta('catalogo', fila)), 'Catálogo guardado.', b);
  }
  if (tipo === 'ajustes') {
    if (v.tipo && !(numero(v.valor) > 0)) return avisar('Escribe cuánto es el anticipo, o déjalo sin decidir.', true);
    return hacer(async () => {
      for (const [clave, valor] of [['crm_especialista', v.especialista.trim()], ['crm_vigencia_dias', String(Number(v.vigencia) || 7)], ['crm_anticipo_tipo', v.tipo], ['crm_anticipo_valor', v.tipo ? String(numero(v.valor)) : '']]) await cambia('config', `clave=eq.${clave}`, { valor });
    }, 'Ajustes guardados.', b);
  }
});
document.addEventListener('click', (ev) => {
  const id = ev.target.closest('[data-atiende]')?.dataset.atiende;
  if (id) hacer(() => cambia('clientes', `id=eq.${id}`, { con_persona: !cliente(id).con_persona }), 'Listo.');
});
document.addEventListener('change', (ev) => {
  if (ev.target.id === 'mes') { mesReporte = ev.target.value || mesReporte; pintar(); }
  if (ev.target.name === 'catalogo') {
    const s = D.catalogo.find((x) => x.id === ev.target.value), f = ev.target.form;
    if (s) { f.servicios.value = s.nombre; f.querySelector('.desde-hint').textContent = `Referencia: desde ${dinero(s.desde)}. El precio real lo pones tú.`; }
  }
});

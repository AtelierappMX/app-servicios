// Trabajo diario del CRM real: bandeja con asistente, catálogo, ajustes y reportes. Usa lo de conectado.js y las
// reglas con candado de la demostración (reglas.js). El canal es simulado: nada sale a Meta. El asistente solo
// SUGIERE; una persona revisa y envía.
'use strict';

const R = CRM.reglas;
const conf = (k, porDefecto = '') => D.config[k] ?? porDefecto;
const especialista = () => conf('crm_especialista') || 'nuestra especialista en restauración';
const CATEGORIAS = [['bolsas', 'Bolsas'], ['calzado', 'Calzado'], ['alta_gama', 'Alta gama'], ['otra', 'Otra']];
const vigenciaDias = () => Number(conf('crm_vigencia_dias')) || 7;
const anticipoConf = () => ({ tipo: conf('crm_anticipo_tipo'), valor: conf('crm_anticipo_valor') });
const activos = () => D.catalogo.filter((s) => s.activo);
const mensajesDe = (id) => D.mensajes.filter((m) => m.cliente_id === id);
const cuando = (t) => new Date(t).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

const porWhatsApp = (c) => mensajesDe(c.id).filter((m) => m.de === 'cliente').at(-1)?.canal === 'whatsapp';
function conversacion(c) {
  const ms = mensajesDe(c.id), ultimoCliente = ms.filter((m) => m.de === 'cliente').at(-1);
  const p = ultimoCliente ? R.politica({ canal: c.origen === 'web' ? 'Página web' : c.origen === 'instagram' ? 'Instagram' : c.origen === 'facebook' ? 'Facebook' : 'WhatsApp', ultimoClienteEn: Date.parse(ultimoCliente.creado_en), ahora: Date.now(), quien: 'persona', consentimiento: c.permiso_avisos, baja: c.baja }) : null;
  return `<section class="panel"><h2>Conversación <span class="tenue chica">(${porWhatsApp(c) ? 'WhatsApp' : c.origen === 'web' ? 'Página web: la persona ve tu respuesta en la página' : 'canal de prueba: no se manda a nadie'})</span></h2>
    ${c.baja ? '<p class="alerta">Pidió la BAJA: no le mandes recordatorios ni promociones.</p>' : ''}
    <div class="chat-real">${ms.slice(-40).map((m) => `<div class="burbuja de-${m.de}">${m.foto_drive_id ? `<img data-foto-chat="${m.id}" alt="Foto">` : ''}<span>${esc(m.texto)}</span><small class="tenue">${{ cliente: 'Cliente', persona: 'Equipo', ia: 'Asistente', nota: 'Nota interna' }[m.de]} · ${cuando(m.creado_en)}${m.pendiente ? ' · <b>Borrador: no se ha enviado</b>' : ''}</small>${m.pendiente && (vende() || cobra()) ? `<form data-f="aprobar" data-c="${c.id}" data-m="${m.id}"><textarea name="texto" rows="3" required>${esc(m.texto)}</textarea><div class="fila"><button class="boton chico primario">Aprobar y enviar</button><button type="button" class="boton chico" data-descarta="${m.id}" data-c="${c.id}">Descartar</button></div></form>` : ''}</div>`).join('') || '<p class="tenue">Sin mensajes.</p>'}</div>
    ${c.con_persona ? '<p class="alerta"><b>Necesita a una persona:</b> el asistente dejó de contestar en esta conversación.</p>' : ''}
    <p class="chica">${D.iaUso.some((u) => u.cliente_id === c.id) ? `<span class="tenue">IA en esta conversación: ${D.iaUso.filter((u) => u.cliente_id === c.id).length} (${usd(gastoIA(c.id))}). </span>` : ''}Quién atiende: <b>${c.con_persona ? 'una persona' : 'el asistente (automático)'}</b> <button type="button" class="boton chico" data-atiende="${c.id}">${c.con_persona ? 'Devolver al asistente' : 'La tomo yo'}</button>${p ? ` <span class="tenue">${esc(p.motivo)}</span>` : ''}</p>
    <div class="fila">${D.plantillas.filter((p) => p.tipo === 'rapida' && p.activo).map((p) => `<button type="button" class="boton chico" data-rapida="${p.id}">${esc(p.nombre)}</button>`).join('')}</div>
    <form data-f="responder" data-c="${c.id}" data-toma="1"><label>Responder tú (tomas la conversación)<textarea name="texto" rows="3" required></textarea></label><button class="boton primario">Enviar respuesta</button></form>
    <label class="boton chico"><svg class="ico-linea" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 11.5 12.5 20a5 5 0 0 1-7-7L14 4.5a3.4 3.4 0 0 1 4.8 4.8L10.4 17.7a1.7 1.7 0 0 1-2.4-2.4L15.5 7.8"/></svg>Mandar una foto<input type="file" accept="image/*" data-foto-de="persona" data-c="${c.id}" hidden></label>
    <form data-f="nota-chat" data-c="${c.id}" class="escribir"><input name="texto" placeholder="Nota interna (el cliente no la ve)" required autocomplete="off"><button class="boton">Guardar nota</button></form>
    ${vende() ? `<form data-f="entrante" data-c="${c.id}" class="escribir"><input name="texto" placeholder="Probar: escribe como si fueras el cliente" required autocomplete="off"><select name="canal" aria-label="Canal de prueba"><option value="simulado">Prueba</option><option value="instagram">Instagram (prueba)</option><option value="facebook">Facebook (prueba)</option></select><button class="boton">Simular mensaje</button></form><label class="boton chico">Probar: el cliente manda una foto<input type="file" accept="image/*" data-foto-de="cliente" data-c="${c.id}" hidden></label>` : ''}</section>`;
}

function bandeja() {
  const filas = D.clientes.map((c) => ({ c, u: mensajesDe(c.id).filter((m) => m.de !== 'nota').at(-1) })).filter((x) => x.u)
    .sort((a, b) => String(b.u.creado_en).localeCompare(String(a.u.creado_en)));
  const fila = ({ c, u }) => `<a class="opcion" href="#/cliente/${c.id}"><span><b>${esc(c.nombre)}</b><br><span class="tenue chica">${esc(u.texto.slice(0, 70))}</span></span><span class="chica">${mensajesDe(c.id).some((m) => m.pendiente) ? '<b>Borrador por aprobar</b><br>' : ''}${u.de === 'cliente' ? '<b>Sin responder</b><br>' : ''}${c.con_persona ? 'Persona' : 'Asistente'} · ${cuando(u.creado_en)}</span></a>`;
  const sin = filas.filter((x) => x.u.de === 'cliente');
  return `<h1>Bandeja</h1><p class="tenue">Aquí llegan los mensajes de WhatsApp cuando el número está conectado (ver Configuración). Para probar sin número, abre un cliente y usa «Simular mensaje».</p>
    <section class="panel"><h2>Sin responder (${sin.length})</h2>${sin.map(fila).join('') || '<p class="tenue">Nada pendiente.</p>'}</section>
    <section class="panel separa"><h2>Todas</h2>${filas.map(fila).join('') || '<p class="tenue">Todavía no hay conversaciones.</p>'}</section>`;
}

// Primer toque arma el botón; el segundo confirma. No usa ventanas emergentes (hay navegadores que las cierran solas).
function confirmado(b, texto) {
  if (b.dataset.armado) return true;
  const antes = b.textContent;
  b.dataset.armado = '1'; b.textContent = texto;
  setTimeout(() => { delete b.dataset.armado; b.textContent = antes; }, 6000);
  return false;
}
function catalogoVista() {
  const admin = yo.rol === 'admin';
  const cat = (s) => D.config.crm_sin_piezas === 'si' ? `<input type="hidden" name="categoria" value="${esc(s?.categoria || 'otra')}">` : `<label>Categoría<select name="categoria">${CATEGORIAS.map(([k, n]) => `<option value="${k}" ${(s?.categoria || 'otra') === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`;
  const fila = (s) => admin ? `<form data-f="servicio" data-id="${s.id}" class="panel separa"><label>Servicio<input name="nombre" value="${esc(s.nombre)}" required></label>${cat(s)}<label>Precio «desde»<input name="desde" inputmode="decimal" value="${Number(s.desde)}" required></label>
      <label>También se dice (con comas)<input name="sinonimos" value="${esc(s.sinonimos.join(', '))}"></label><label class="check"><input type="checkbox" name="activo" ${s.activo ? 'checked' : ''}> Activo</label><div class="fila"><button class="boton">Guardar</button><button type="button" class="boton peligro" data-borrar-servicio="${s.id}">Eliminar</button></div></form>`
    : `<div class="opcion"><span><b>${esc(s.nombre)}</b></span><span>desde ${dinero(s.desde)}</span></div>`;
  const lista = admin ? D.catalogo : activos();
  const grupos = CATEGORIAS.map(([k, n]) => [n, lista.filter((s) => (s.categoria || 'otra') === k)]).filter(([, l]) => l.length);
  return `<h1>Catálogo</h1><p class="tenue">Escribe tus servicios y precios: con esto contesta el asistente, siempre como precio «desde». El precio real lo pone una persona al cotizar. «También se dice» son las palabras con las que el cliente lo pide. El catálogo vive aquí y sirve para todos los canales.</p>
    ${grupos.map(([n, l]) => `<h2 class="separa">${n} (${l.length})</h2>${admin ? l.map(fila).join('') : `<section class="panel">${l.map(fila).join('')}</section>`}`).join('') || '<p class="tenue">Todavía no hay servicios.</p>'}
    ${admin ? `<form data-f="servicio" class="panel separa"><h2>Servicio nuevo</h2><label>Servicio<input name="nombre" required></label>${cat()}<label>Precio «desde»<input name="desde" inputmode="decimal" required></label><label>También se dice (con comas)<input name="sinonimos"></label><button class="boton primario">Agregar</button></form>` : ''}`;
}

async function estadoWhatsApp() {
  const hueco = document.getElementById('wa-estado');
  if (!hueco) return;
  try {
    const e = await funcionAgente({ accion: 'estado' }), si = (x) => (x ? '<b>Guardado</b>' : '<span class="tenue">Falta</span>');
    hueco.innerHTML = `<p>Conexión por: <b>${esc(e.proveedor || 'Meta')}</b></p><p>Dirección para recibir mensajes (webhook):<br><b style="word-break:break-all">${esc(e.webhook)}</b></p><p>Token de acceso y número: ${si(e.envio)}<br>Secreto para comprobar los mensajes: ${si(e.firma)}${e.proveedor === 'YCloud' ? '' : `<br>Token de verificación: ${si(e.verificacion)}`}</p>
      <p class="chica">Estas llaves se guardan en Supabase (Secrets), nunca en esta pantalla.</p>`;
  } catch (x) { hueco.textContent = 'No se pudo revisar: ' + x.message; }
}
function ajustesVista() {
  if (yo.rol !== 'admin') return '<div class="panel vacio">La configuración la cambia el administrador.</div>';
  setTimeout(estadoWhatsApp);
  const dias = lista('crm_horario_dias'), env = conf('crm_envios'), ant = conf('crm_anticipo_valor');
  const hora = (nombre, valor) => `<select name="${nombre}"><option value="">—</option>${Array.from({ length: 25 }, (_, h) => `<option value="${h}" ${valor === String(h) ? 'selected' : ''}>${h}:00</option>`).join('')}</select>`;
  return `<h1>Configuración del negocio</h1><p class="tenue">Cada negocio escribe sus datos. Lo que quede vacío, el asistente no lo inventa: llama a una persona.</p>
    <form data-f="ajustes" class="panel"><label>Cómo se le llama a quien atiende<input name="especialista" value="${esc(especialista())}" required></label>
    <fieldset><legend>Días que se atiende</legend>${['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'].map((d, i) => `<label class="check"><input type="checkbox" name="dia${i}" ${dias.includes(String(i)) ? 'checked' : ''}> ${d}</label>`).join('')}</fieldset>
    <label>Abre a las ${hora('desde', conf('crm_horario_desde'))}</label><label>Cierra a las ${hora('hasta', conf('crm_horario_hasta'))}</label>
    <label data-piezas>¿Reciben por paquetería?<select name="envios"><option value="" ${!env ? 'selected' : ''}>Sin decidir</option><option value="si" ${env === 'si' ? 'selected' : ''}>Sí</option><option value="no" ${env === 'no' ? 'selected' : ''}>No, solo en el local</option></select></label>
    <label data-piezas>Anticipo habitual<select name="anticipo"><option value="">Sin decidir</option><option value="0" ${ant === '0' ? 'selected' : ''}>Sin anticipo</option>${[30, 50, 100].map((n) => `<option value="${n}" ${ant === String(n) ? 'selected' : ''}>${n}%</option>`).join('')}</select></label>
    <label data-piezas>Vigencia de las cotizaciones (días)<input type="number" min="1" max="90" name="vigencia" value="${vigenciaDias()}" required></label>
    <label data-piezas>Trabajos que NO hacen (con comas)<input name="fuera" value="${esc(conf('crm_fuera'))}"></label>
    <label data-piezas>Marcas o piezas que siempre ve una persona (con comas)<input name="alto" value="${esc(conf('crm_alto_valor'))}"></label>
    <h2>Recordatorios${sinPiezas ? '' : ' y reactivación'}</h2>
    <label class="check"><input type="checkbox" name="seguimientos" ${conf('crm_seguimientos') !== 'no' ? 'checked' : ''}> Mandar seguimientos automáticos</label>
    <label>Horas sin contestar para el primer recordatorio<input type="number" min="1" max="23" name="recordatorio" value="${esc(conf('crm_recordatorio_horas'))}" placeholder="16"></label>
    <label>Días para el segundo aviso<input type="number" min="1" max="7" name="plantilladias" value="${esc(conf('crm_plantilla_dias'))}" placeholder="3"></label>
    <label data-piezas>Reactivar a los … días de entregada la pieza (con comas; vacío = no reactivar)<input name="reactivar" value="${esc(conf('crm_reactivar_dias'))}" placeholder="30, 90"></label>
    <label data-piezas>Mensaje de reactivación (puedes usar {nombre}, {dias}, {pieza})<textarea name="textoreactiva" rows="3">${esc(conf('crm_txt_reactivacion') || D.ajustes.plantillas.reactivacion)}</textarea></label>
    <p class="tenue chica" data-piezas>La reactivación solo se manda a quien aceptó recibir promociones.</p>
    <h2>WhatsApp</h2>
    <label>Nombre de la plantilla aprobada para recordatorios<input name="waplantilla" value="${esc(conf('crm_wa_plantilla'))}"></label>
    <label data-piezas>Nombre de la plantilla aprobada para reactivación<input name="wapromo" value="${esc(conf('crm_wa_plantilla_promo'))}"></label>
    <label>Idioma de las plantillas<input name="waidioma" value="${esc(conf('crm_wa_idioma'))}" placeholder="es_MX"></label>
    <button class="boton primario">Guardar configuración</button></form>
    <section class="panel separa"><h2>Conexión con WhatsApp</h2><div id="wa-estado" class="tenue">Revisando…</div>
    <details><summary>Trámites de Meta para empezar</summary><ol class="chica"><li>Cuenta de Meta Business a nombre del negocio (business.facebook.com).</li><li>Tener a la mano: razón social o nombre, domicilio, teléfono, correo y página o red social del negocio.</li><li>Un número para WhatsApp que no esté usándose en la app de WhatsApp.</li><li>En developers.facebook.com: crear app de tipo negocio y agregar WhatsApp (da un número de prueba).</li><li>Verificación del negocio y método de pago en Meta.</li><li>Publicar un aviso de privacidad en una página web (Meta pide el enlace).</li><li>Crear las plantillas de recordatorio y reactivación y esperar su aprobación.</li><li>Guardar las 4 llaves en Supabase (Secrets), nunca en la app ni en un chat.</li></ol></details></section>${ajustesPlantilla()}${ajustesCamino()}`;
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
  if (tipo === 'aprobar') return hacer(() => funcionAgente({ accion: 'aprobar', cliente_id: c, mensaje_id: f.dataset.m, texto: v.texto.trim() }), 'Respuesta aprobada y enviada.', b);
  if (tipo === 'aprobar') return hacer(() => funcionAgente({ accion: 'aprobar', cliente_id: c, mensaje_id: f.dataset.m, texto: v.texto.trim() }), 'Respuesta aprobada y enviada.', b);
  if (tipo === 'responder') return hacer(() => funcionAgente({ accion: 'responder', cliente_id: c, texto: v.texto.trim() }).then(() => f.reset()), 'Respuesta enviada.', b);
  if (tipo === 'nota-chat') return hacer(() => alta('mensajes', { cliente_id: c, de: 'nota', canal: 'simulado', texto: v.texto.trim() }).then(() => avisarMenciones(c, v.texto.trim())), 'Nota guardada.', b);
  if (tipo === 'entrante') return hacer(() => funcionAgente({ accion: 'entrante', cliente_id: c, texto: v.texto.trim(), canal: v.canal }).then(() => f.reset()), 'Mensaje de prueba recibido.', b);
  if (tipo === 'servicio') {
    const fila = { nombre: v.nombre.trim(), desde: numero(v.desde), sinonimos: v.sinonimos.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean), categoria: v.categoria || 'otra' };
    if (!(fila.desde > 0)) return avisar('Escribe el precio con números.', true);
    return hacer(() => (f.dataset.id ? cambia('catalogo', `id=eq.${f.dataset.id}`, { ...fila, activo: !!v.activo }) : alta('catalogo', fila)), 'Catálogo guardado.', b);
  }
  if (tipo === 'ajustes') {
    const dias = [0, 1, 2, 3, 4, 5, 6].filter((i) => v['dia' + i]).join(',');
    if (dias && !(Number(v.hasta) > Number(v.desde))) return avisar('Pon a qué hora abre y cierra.', true);
    return hacer(async () => {
      for (const [clave, valor] of [['crm_especialista', v.especialista.trim()], ['crm_vigencia_dias', String(Number(v.vigencia) || 7)], ['crm_anticipo_tipo', v.anticipo === '0' ? 'sin' : v.anticipo ? 'porcentaje' : ''], ['crm_anticipo_valor', v.anticipo],
        ['crm_horario_dias', dias], ['crm_horario_desde', v.desde], ['crm_horario_hasta', v.hasta], ['crm_envios', v.envios], ['crm_fuera', v.fuera.trim()], ['crm_alto_valor', v.alto.trim()],
        ['crm_zona', Intl.DateTimeFormat().resolvedOptions().timeZone], ['crm_seguimientos', v.seguimientos ? 'si' : 'no'], ['crm_recordatorio_horas', v.recordatorio], ['crm_plantilla_dias', v.plantilladias], ['crm_reactivar_dias', v.reactivar.trim()],
        ['crm_txt_reactivacion', v.textoreactiva.trim()], ['crm_wa_plantilla', v.waplantilla.trim()], ['crm_wa_plantilla_promo', v.wapromo.trim()], ['crm_wa_idioma', v.waidioma.trim()]]) await cambia('config', `clave=eq.${clave}`, { valor });
    }, 'Configuración guardada.', b);
  }
});
document.addEventListener('click', (ev) => {
  const descarta = ev.target.closest('[data-descarta]');
  if (descarta) return confirmado(descarta, '¿Descartar? Tocar otra vez') && hacer(() => funcionAgente({ accion: 'aprobar', cliente_id: descarta.dataset.c, mensaje_id: descarta.dataset.descarta, descartar: true }), 'Borrador descartado.', descarta);
  const aviso = ev.target.closest('[data-aviso-wa]');
  if (aviso) return confirmado(aviso, 'Tocar otra vez para enviar') && hacer(() => funcionAgente({ accion: 'aprobar', cliente_id: aviso.dataset.c, aviso_id: aviso.dataset.avisoWa }), 'Aviso enviado por WhatsApp.', aviso);
  const borra = ev.target.closest('[data-borrar-servicio]');
  if (borra) {
    if (yo.rol !== 'admin' || !confirmado(borra, '¿Seguro? Tocar otra vez para eliminar')) return;
    return hacer(() => cambia('catalogo', `id=eq.${borra.dataset.borrarServicio}`, { borrado: true, activo: false }), 'Servicio eliminado.', borra);
  }
  const env = ev.target.closest('[data-enviada]');
  if (env) {
    const op = D.oportunidades.filter((o) => o.unidad_id === env.dataset.enviada).at(-1);
    if (!op) return avisar('Esta pieza no viene del CRM: no hay a quién avisar desde aquí.', true);
    const quitar = !!env.dataset.quitar;
    if (!confirmado(env, quitar ? '¿Quitar? Tocar otra vez' : '¿Avisar que va de regreso? Tocar otra vez')) return;
    return hacer(() => cambia('oportunidades', `id=eq.${op.id}`, { enviada_en: quitar ? null : new Date().toISOString() }), quitar ? 'Listo.' : 'Marcada como enviada. El aviso ya está en la cola.');
  }
  const id = ev.target.closest('[data-atiende]')?.dataset.atiende;
  if (id) hacer(() => cambia('clientes', `id=eq.${id}`, { con_persona: !cliente(id).con_persona }), 'Listo.');
});
document.addEventListener('change', (ev) => {
  const de = ev.target.dataset.fotoDe, archivo = de && ev.target.files[0];
  if (archivo) return hacer(() => subirFoto(ev.target.dataset.c, de, archivo), 'Foto enviada.');
  if (ev.target.id === 'mes') { mesReporte = ev.target.value || mesReporte; pintar(); }
  if (ev.target.name === 'catalogo') {
    const s = D.catalogo.find((x) => x.id === ev.target.value), f = ev.target.form;
    if (s) { f.servicios.value = s.nombre; f.querySelector('.desde-hint').textContent = `Referencia: desde ${dinero(s.desde)}. El precio real lo pones tú.`; }
  }
});

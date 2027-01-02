// Pantalla «Talleres»: solo para quien administra Atelier (el servidor lo comprueba en cada petición y pide el código de
// dos pasos). Suscripción, meses gratis, accesos y usuarios de cada taller. No muestra clientes ni piezas de nadie.
// Aquí no se guarda copia en el teléfono: cada vez se pide al servidor.
'use strict';
const MODULO_TXT = {
  piezas: ['Piezas', 'Recibir, trabajar, cobrar y entregar lo que dejan los clientes'],
  agencias: ['Agencias y vehículos', 'Recibir vehículos con placa y VIN por agencia, con el folio de cada una, sus facturas y lo que deben'],
  crm: ['CRM', 'Clientes, cotizaciones, agenda y conversaciones'],
  marchante: ['Punto de venta', 'Vender desde el celular con el inventario de la caja (Marchante)'],
  web: ['Chat de su página', 'El asistente que contesta en su página web'],
  whatsapp: ['WhatsApp', 'Mandar y recibir por WhatsApp'],
  ia: ['Inteligencia artificial', 'Respuestas con IA cuando el diagrama no alcanza'],
  pagos: ['Cobros en línea', 'Ligas de pago para sus clientes'],
};
const METODO_TXT = { transferencia: 'Transferencia', efectivo: 'Efectivo', tarjeta: 'Tarjeta', otro: 'Otro' };
let datosTalleres = null;
// Las que se pueden elegir y lo que incluyen las dice el servidor (datosTalleres.plantillas); aquí solo van los textos.
const PLANTILLA_TXT = {
  servicios: ['Servicios', 'Talleres que reciben algo, lo trabajan y lo entregan.', 'Agenda con horarios'],
  comercio: ['Comercio', 'Tienditas y comercios que venden productos: punto de venta, inventario y clientes.'],
  automotriz: ['Automotriz', 'Vehículos, diagnósticos y refacciones.'],
  distribucion: ['Distribución', 'Pedidos, almacenes y rutas.'],
};
const incluyeTxt = (k) => (datosTalleres.plantillas[k] || []).map((m) => MODULO_TXT[m][0]).join(' y ');
const camposPlantilla = (elegida) => `<fieldset class="ta-plantillas"><legend>Plantilla</legend>${Object.entries(PLANTILLA_TXT).map(([k, [n, que, falta]]) => {
    const hay = !!datosTalleres.plantillas[k];
    return `<label class="${hay ? '' : 'ta-pronto'}"><input type="radio" name="plantilla" value="${k}" required ${hay ? '' : 'disabled'} ${k === elegida ? 'checked' : ''}><span><b>${n}</b>${hay ? '' : ' <span class="pastilla no">Próximamente</span>'}
      <span class="tenue chica ta-que">${que}</span>${hay ? `<span class="chica ta-que">Incluye ${incluyeTxt(k)}.</span>${falta ? `<span class="tenue chica ta-que">Próximamente: ${falta}.</span>` : ''}` : ''}</span></label>`;
  }).join('')}</fieldset>`;

const diasEntre = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const diaDe = (v) => fFecha(new Date(v).toLocaleDateString('sv-SE'));
// Estado de la suscripción a partir de sus movimientos vigentes. «hasta» es el día en que toca renovar.
function suscripcionDe(t, hoy) {
  const vivos = t.periodos.filter((p) => !p.anulado_en).sort((a, b) => (a.hasta < b.hasta ? 1 : -1));
  const ultimo = vivos[0];
  if (!ultimo) return { clave: 'sin', texto: 'Sin suscripción', detalle: 'Sin pagos ni meses gratis registrados', clase: 'no' };
  const dias = diasEntre(hoy, ultimo.hasta);
  if (dias < 0) return { clave: 'vencida', dias, ultimo, texto: 'Vencida', detalle: `Venció hace ${plural(-dias, 'día', 'días')}, el ${fFecha(ultimo.hasta)}`, clase: 'venc' };
  const gratis = !vivos.some((p) => p.tipo === 'pago' && p.hasta >= hoy); // si ya pagó por adelantado cuenta como pagada
  const detalle = dias === 0 ? 'Vence hoy' : `Le ${dias === 1 ? 'queda' : 'quedan'} ${plural(dias, 'día', 'días')}, hasta el ${fFecha(ultimo.hasta)}`;
  return { clave: dias <= 7 ? 'pronto' : gratis ? 'gratis' : 'pagada', dias, ultimo, texto: gratis ? 'Meses gratis' : 'Pagada', detalle, clase: dias <= 7 ? 'pend' : 'si' };
}
const pastillaTaller = (t, s) => (t.activo ? `<span class="pastilla ${s.clase}">${s.texto}</span>${s.clave === 'pronto' ? ' <span class="pastilla venc">Por vencer</span>' : ''}` : '<span class="pastilla venc">En pausa</span>');
const ultimoAcceso = (t) => t.usuarios.map((u) => u.ultimo_acceso).filter(Boolean).sort().at(-1);

function vistaTalleres(id) {
  app.innerHTML = '<p class="tenue">Cargando talleres…</p>';
  refrescarTalleres(id);
  return null; // no se repinta sola con la sincronización: sus datos no vienen de ahí
}
async function refrescarTalleres(id) {
  const ruta = location.hash;
  try { datosTalleres = await funcion('plataforma', { accion: 'listar' }); } catch (e) {
    if (location.hash === ruta) app.innerHTML = `<h1>Talleres</h1><p class="alerta roja separa">${esc(e.message)}</p>${/código/.test(e.message) ? '<p class="separa"><a class="boton primario" href="#/perfil">Ir a Mi perfil</a></p>' : ''}`;
    return;
  }
  if (location.hash !== ruta) return; // ya se fue a otra pantalla
  const t = id && datosTalleres.talleres.find((x) => x.id === id);
  if (id && !t) { location.hash = '#/talleres'; return; }
  if (t) pintarFichaTaller(t); else pintarListaTalleres();
}

// Aviso si al Drive (uno solo para todos) no le cabe lo que se les prometió a los talleres.
function avisoDrive() {
  const { drive, talleres, limite_fotos: tope } = datosTalleres;
  if (!drive) return '<p class="alerta separa">No se pudo revisar el espacio de Google Drive. Si las fotos no suben, vuelve a autorizar Google en Administración.</p>';
  if (!drive.limite) return `<p class="tenue chica separa">Google Drive de todos los talleres: ${gb(drive.usado)} usados, sin límite.</p>`;
  const libre = Math.max(0, drive.limite - drive.usado), falta = talleres.filter((t) => t.activo).reduce((a, t) => a + Math.max(0, tope - t.fotos_bytes), 0);
  const base = `Google Drive de todos los talleres: quedan <b>${gb(libre)}</b> libres de ${gb(drive.limite)}.`;
  return falta <= libre ? `<p class="tenue chica separa">${base}</p>`
    : `<p class="alerta ${libre < 2 * 1024 ** 3 ? 'roja' : ''} separa">${base} Si todos llenan sus ${gb(tope)}, harían falta ${gb(falta)}. Amplía el plan de Google antes de que se acabe.</p>`;
}

function pintarListaTalleres() {
  const { talleres, hoy } = datosTalleres;
  const filas = talleres.map((t) => ({ t, s: suscripcionDe(t, hoy) }));
  const activos = filas.filter((f) => f.t.activo);
  const cuantos = (c) => activos.filter((f) => f.s.clave === c).length;
  const cobrado = talleres.flatMap((t) => t.periodos).filter((p) => p.tipo === 'pago' && !p.anulado_en && new Date(p.creado_en).toLocaleDateString('sv-SE').startsWith(hoy.slice(0, 7))).reduce((a, p) => a + p.monto, 0);
  app.innerHTML = `
    <div class="entre"><div><h1>Talleres</h1><p class="tenue">Tus clientes de Atelier: suscripción, accesos y usuarios.</p></div>
      <button class="boton primario" id="ta-nuevo">Nuevo taller</button></div>
    <div class="tarjetas separa">
      <div class="tarjeta"><div class="cifra">${activos.length}</div><div class="etiqueta">${activos.length === 1 ? 'Taller activo' : 'Talleres activos'}</div></div>
      <div class="tarjeta"><div class="cifra dinero">${fDinero(cobrado)}</div><div class="etiqueta">Pagos registrados este mes</div></div>
      <div class="tarjeta"><div class="cifra">${cuantos('pronto')}</div><div class="etiqueta">Vencen en 7 días o menos</div></div>
      <div class="tarjeta"><div class="cifra">${cuantos('vencida')}</div><div class="etiqueta">Vencidas</div></div>
    </div>
    ${avisoDrive()}
    <div class="ta-lista separa">${filas.map(({ t, s }) => `
      <a class="panel ta-fila" href="#/talleres/${esc(t.id)}">
        <div class="ta-nombre"><b>${esc(t.nombre)}</b><div class="tenue chica">${t.plantilla ? PLANTILLA_TXT[t.plantilla][0] : 'Sin plantilla'}, ${plural(t.usuarios.filter((u) => u.activo).length, 'usuario', 'usuarios')}, fotos ${gb(t.fotos_bytes)}</div></div>
        <div>${pastillaTaller(t, s)}<div class="tenue chica">${esc(s.detalle)}</div></div>
        <div><b>${t.precio == null ? 'Sin precio' : fDinero(t.precio)}</b><div class="tenue chica">${t.precio == null ? 'Captúralo en su ficha' : 'al mes'}</div></div>
        <div><b>${ultimoAcceso(t) ? fechaHora(ultimoAcceso(t)) : 'Nadie ha entrado'}</b><div class="tenue chica">Último acceso</div></div>
      </a>`).join('')}</div>`;
  $('#ta-nuevo').onclick = nuevoTaller;
}

function pintarFichaTaller(t) {
  const { hoy, modulos } = datosTalleres, s = suscripcionDe(t, hoy);
  const pagado = t.periodos.filter((p) => !p.anulado_en).reduce((a, p) => a + p.monto, 0);
  app.innerHTML = `
    <p><a href="#/talleres">‹ Talleres</a></p>
    <div class="entre"><div><h1>${esc(t.nombre)}</h1><p class="tenue">En Atelier desde el ${diaDe(t.creado_en)}. Clave de su página: <b>${esc(t.clave_web || 'sin clave')}</b></p></div>
      <div>${pastillaTaller(t, s)}</div></div>
    ${t.activo ? '' : '<p class="alerta roja separa">Este taller está en pausa: nadie de su equipo puede entrar. Sus datos siguen guardados.</p>'}

    <section class="panel separa">
      <h2>Suscripción</h2>
      <dl class="datos">
        <div><dt>Estado</dt><dd>${esc(s.texto)}</dd></div>
        <div><dt>Tiempo</dt><dd>${esc(s.detalle)}</dd></div>
        <div><dt>Precio al mes</dt><dd>${t.precio == null ? 'Sin capturar' : fDinero(t.precio)}</dd></div>
        <div><dt>Total pagado</dt><dd>${fDinero(pagado)}</dd></div>
      </dl>
      <div class="fila separa"><button class="boton primario" data-ta="pago">Registrar pago</button><button class="boton" data-ta="gratis">Dar meses gratis</button><button class="boton" data-ta="precio">Cambiar precio</button></div>
      ${t.periodos.length ? `<div class="tabla-caja separa"><table>
        <thead><tr><th>Registrado</th><th>Movimiento</th><th>Cubre</th><th>Cantidad</th><th></th></tr></thead>
        <tbody>${t.periodos.map((p) => `<tr class="${p.anulado_en ? 'ta-anulado' : ''}">
          <td>${diaDe(p.creado_en)}</td>
          <td>${plural(p.meses, 'mes', 'meses')} ${p.tipo === 'pago' ? (p.meses === 1 ? 'pagado' : 'pagados') : 'gratis'}${p.metodo ? ` <span class="tenue">(${esc(METODO_TXT[p.metodo] || p.metodo)})</span>` : ''}${p.nota ? `<div class="tenue chica">${esc(p.nota)}</div>` : ''}</td>
          <td>${fFecha(p.desde)} al ${fFecha(p.hasta)}</td>
          <td>${p.tipo === 'pago' ? fDinero(p.monto) : 'Sin costo'}</td>
          <td class="derecha">${p.anulado_en ? 'Anulado' : p.id === s.ultimo?.id ? `<button class="boton chico peligro" data-anular="${esc(p.id)}">Anular</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : ''}
    </section>

    <section class="panel">
      <div class="entre"><h2>Plantilla y funciones</h2><button class="boton" data-ta="plantilla">${t.plantilla ? 'Cambiar plantilla' : 'Elegir plantilla'}</button></div>
      <p>${t.plantilla ? `<b>${PLANTILLA_TXT[t.plantilla][0]}</b>. ${PLANTILLA_TXT[t.plantilla][1]}` : 'Sin plantilla: es de antes de que existieran y funciona como siempre.'}</p>
      <p class="tenue chica">Marca lo que incluye su plan. Su administrador/a puede apagar lo incluido, pero no prender lo demás.</p>
      <div class="ta-accesos">${modulos.map((m) => `<label class="check"><input type="checkbox" data-modulo="${esc(m)}" ${t.apagados.includes(m) ? '' : 'checked'}><span><b>${esc(MODULO_TXT[m]?.[0] || m)}</b><span class="tenue chica ta-que">${esc(MODULO_TXT[m]?.[1] || '')}${t.pausados.includes(m) ? '. La empresa lo tiene apagado.' : ''}</span></span></label>`).join('')}</div>
      ${t.principal ? '' : '<p class="tenue chica">WhatsApp y los cobros en línea necesitan además conectar las cuentas propias de este taller. Eso todavía no está disponible.</p>'}
    </section>

    <section class="panel"><h2>Espacio de fotos</h2>${espacioHtml(t.fotos_bytes, datosTalleres.limite_fotos)}
      <p class="tenue chica">Al llenarse, sus fotos nuevas esperan en el teléfono hasta que haya lugar. Todo lo demás sigue funcionando.</p>
      ${t.carpeta ? `<p class="separa"><a class="boton" href="https://drive.google.com/drive/folders/${encodeURIComponent(t.carpeta)}" target="_blank" rel="noopener noreferrer">Abrir su carpeta en Drive</a></p>
      <p class="tenue chica">Ahí están sus fotos y la hoja «Datos del taller». Solo se abre con la cuenta de Google de Atelier.</p>` : '<p class="alerta">Su carpeta de Drive todavía no se pudo crear. Se intenta otra vez cada que abres Talleres.</p>'}</section>

    <section class="panel">
      <div class="entre"><h2>Usuarios</h2><button class="boton" data-ta="invitar">Invitar administrador/a</button></div>
      ${t.usuarios.length ? `<div class="tabla-caja separa"><table>
        <thead><tr><th>Persona</th><th>Permiso</th><th>Último acceso</th><th>Estado</th><th></th></tr></thead>
        <tbody>${t.usuarios.map((u) => `<tr>
          <td><b>${esc(u.nombre || '')}</b> <span class="${u.nombre ? 'tenue' : ''}">${esc(cuentaDe(u))}</span></td>
          <td>${esc(nombreRol(u.rol, t.plantilla === 'comercio'))}${u.es_dueno ? ' <span class="pastilla no">Dueño/a</span>' : ''}</td>
          <td>${u.ultimo_acceso ? fechaHora(u.ultimo_acceso) : 'No ha entrado'}</td>
          <td>${!u.activo ? '<span class="pastilla venc">Desactivado</span>' : u.pendiente ? '<span class="pastilla pend">Invitación pendiente</span>' : '<span class="pastilla si">Activo</span>'}</td>
          <td class="derecha">${u.activo && u.pendiente && u.rol === 'admin' ? `<button class="boton chico" data-reenviar="${esc(u.id)}">Reenviar invitación</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`
    : '<p class="tenue">Todavía no hay nadie. Invita al dueño/a para que entre y dé de alta a su equipo.</p>'}
      <p class="tenue chica separa">Al resto del equipo lo da de alta el propio dueño/a, en Administración. El taller tiene ${plural(t.piezas, 'pieza registrada', 'piezas registradas')}, ${t.piezas_mes} en los últimos 30 días.</p>
    </section>

    ${t.principal ? '' : `<section class="panel"><h2>${t.activo ? 'Pausar el taller' : 'Reactivar el taller'}</h2>
      <p class="tenue">${t.activo ? 'Su equipo deja de poder entrar, por ejemplo si no ha pagado. No se borra nada y lo puedes reactivar cuando quieras.' : 'Su equipo vuelve a entrar y encuentra todo como lo dejó.'}</p>
      <button class="boton separa ${t.activo ? 'peligro' : 'primario'}" data-ta="activo">${t.activo ? 'Pausar taller' : 'Reactivar taller'}</button></section>`}`;

  const hacer = { pago: () => formaPeriodo(t, s, 'pago'), gratis: () => formaPeriodo(t, s, 'gratis'), precio: () => formaPrecio(t), plantilla: () => formaPlantilla(t), invitar: () => formaInvitar(t), activo: () => formaActivo(t) };
  app.querySelectorAll('[data-ta]').forEach((b) => { b.onclick = hacer[b.dataset.ta]; });
  app.querySelectorAll('[data-anular]').forEach((b) => { b.onclick = () => formaAnular(t, t.periodos.find((p) => p.id === b.dataset.anular)); });
  app.querySelectorAll('[data-reenviar]').forEach((b) => {
    b.onclick = async () => {
      b.disabled = true;
      try {
        await funcion('plataforma', { accion: 'reenviar', taller: t.id, id: b.dataset.reenviar });
        aviso('Se mandó otra vez la invitación.', 'ok'); b.textContent = 'Enviada';
      } catch (e) { aviso(e.message, 'roja'); b.disabled = false; }
    };
  });
  app.querySelectorAll('[data-modulo]').forEach((c) => {
    c.onchange = async () => {
      c.disabled = true;
      const m = c.dataset.modulo;
      try {
        await funcion('plataforma', { accion: 'modulo', taller: t.id, modulo: m, prendido: c.checked });
        aviso(`${MODULO_TXT[m]?.[0] || m}: ${c.checked ? 'incluido' : 'quitado'} para ${t.nombre}.`, 'ok');
        refrescarTalleres(t.id);
      } catch (e) { c.checked = !c.checked; aviso(e.message, 'roja'); }
      c.disabled = false;
    };
  });
}

// Ventana con un formulario: manda la petición y, si salió bien, la cierra y sigue con «listo».
function formaTaller(titulo, cuerpo, boton, datos, listo, peligro = false) {
  const m = abrirModal(`<h2>${esc(titulo)}</h2><form class="pila" id="ta-forma">${cuerpo}
    <div class="fila fin separa"><button type="button" class="boton" id="ta-no">Cancelar</button><button class="boton ${peligro ? 'peligro' : 'primario'}" id="ta-si">${esc(boton)}</button></div></form>`);
  const f = $('#ta-forma', m), si = $('#ta-si', m);
  $('#ta-no', m).onclick = cerrarModal;
  f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (si.disabled) return;
    si.disabled = true; si.textContent = 'Guardando…';
    try {
      const pide = datos(f), r = await funcion('plataforma', pide);
      cerrarModal();
      listo(r, pide);
    } catch (e) { aviso(e.message, 'roja'); si.disabled = false; si.textContent = boton; }
  });
  return f;
}
const alGuardar = (t, mensaje) => (r) => { aviso(typeof mensaje === 'function' ? mensaje(r) : mensaje, 'ok'); refrescarTalleres(t.id); };

function formaPeriodo(t, s, tipo) {
  const hoy = datosTalleres.hoy, pago = tipo === 'pago';
  const f = formaTaller(pago ? `Registrar pago de ${t.nombre}` : `Dar meses gratis a ${t.nombre}`, `
    <label>Meses <input name="meses" type="number" min="1" max="36" step="1" value="1" required inputmode="numeric"></label>
    ${pago ? `<label>Cuánto pagó <input name="monto" type="number" min="0.01" step="0.01" value="${t.precio || ''}" required inputmode="decimal"></label>
    <label>Cómo pagó <select name="metodo">${Object.entries(METODO_TXT).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>` : ''}
    <label>Cuenta desde <input name="desde" type="date" value="${s.ultimo?.hasta || hoy}" ${s.ultimo ? `min="${s.ultimo.hasta}"` : ''} required></label>
    ${s.clave === 'vencida' ? `<p class="tenue chica">Se propone el día en que venció. Si no usó la app en ese tiempo, puedes contar desde hoy (${fFecha(hoy)}).</p>` : ''}
    <label>Nota <input name="nota" maxlength="200" placeholder="Opcional"></label>
    <p class="alerta" id="ta-resumen" aria-live="polite"></p>`, pago ? 'Registrar pago' : 'Dar meses gratis',
  (x) => ({ accion: 'periodo', taller: t.id, tipo, meses: Number(x.meses.value), desde: x.desde.value, nota: x.nota.value, ...(pago ? { monto: x.monto.value, metodo: x.metodo.value } : {}) }),
  alGuardar(t, (r) => `Listo: ${t.nombre} queda cubierto hasta el ${fFecha(r.hasta)}.`));
  let montoPropio = false; // si escribe la cantidad, ya no se recalcula al cambiar los meses
  const resumen = () => {
    const n = Number(f.meses.value), ok = Number.isInteger(n) && n >= 1 && n <= 36 && !!f.desde.value;
    if (pago && !montoPropio && t.precio && ok) f.monto.value = Math.round(t.precio * n * 100) / 100;
    const p = $('#ta-resumen', f);
    p.hidden = !ok;
    if (ok) p.textContent = `Quedará cubierto hasta el ${fFecha(sumarMeses(f.desde.value, n))}.`;
  };
  f.monto?.addEventListener('input', () => { montoPropio = true; });
  f.addEventListener('input', resumen);
  resumen();
}
// Igual que la base: 31 de enero más un mes es el último día de febrero.
function sumarMeses(iso, n) {
  const [y, m, d] = iso.split('-').map(Number), ultimoDia = new Date(Date.UTC(y, m + n, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, ultimoDia))).toISOString().slice(0, 10);
}
function formaPrecio(t) {
  formaTaller(`Precio de ${t.nombre}`, `<label>Precio al mes <input name="precio" type="number" min="0" step="0.01" value="${t.precio ?? ''}" required inputmode="decimal"></label>
    <p class="tenue chica">Solo cambia lo que se propone en los próximos pagos. Lo ya registrado no se mueve.</p>`, 'Guardar precio',
  (f) => ({ accion: 'precio', taller: t.id, precio: f.precio.value }), alGuardar(t, 'Precio guardado.'));
}
function formaPlantilla(t) {
  const f = formaTaller(`Plantilla de ${t.nombre}`, `${camposPlantilla(t.plantilla)}
    <p class="alerta" id="ta-cambio" aria-live="polite" hidden></p><p class="tenue chica">No se borra nada: solo cambia lo que se muestra. Lo puedes regresar.</p>`, 'Guardar plantilla',
  (x) => ({ accion: 'plantilla', taller: t.id, plantilla: x.plantilla.value }), alGuardar(t, 'Plantilla guardada. Su equipo la ve al volver a abrir la app.'));
  const resumen = () => {
    const van = datosTalleres.plantillas[f.plantilla.value], p = $('#ta-cambio', f);
    p.hidden = !van;
    if (!van) return;
    const nom = (l) => l.map((m) => MODULO_TXT[m][0]).join(', ');
    const quita = datosTalleres.modulos.filter((m) => !van.includes(m) && !t.apagados.includes(m)), pone = van.filter((m) => t.apagados.includes(m));
    p.textContent = [pone.length && `Se agrega: ${nom(pone)}.`, quita.length && `Dejará de ver: ${nom(quita)}.`].filter(Boolean).join(' ') || 'No cambia ninguna función.';
  };
  f.addEventListener('change', resumen);
  resumen();
}
function formaAnular(t, p) {
  formaTaller('Anular movimiento', `<p>${p.tipo === 'pago' ? `Pago de ${fDinero(p.monto)}` : 'Meses gratis'}, cubre del ${fFecha(p.desde)} al ${fFecha(p.hasta)}. El taller deja de tener ese tiempo. Queda en el historial como anulado.</p>`,
    'Anular', () => ({ accion: 'anular', taller: t.id, id: p.id }), alGuardar(t, 'Movimiento anulado.'), true);
}
function formaInvitar(t) {
  formaTaller(`Invitar a ${t.nombre}`, `<label>Correo <input name="correo" type="email" required inputmode="email" autocomplete="off"></label>
    <label>Nombre <input name="nombre" maxlength="60" autocomplete="off"></label>
    <p class="tenue chica">Le llega un correo para crear su contraseña. Entra como administrador/a y dueño/a, solo de este taller.</p>`, 'Mandar invitación',
  (f) => ({ accion: 'invitar', taller: t.id, correo: f.correo.value, nombre: f.nombre.value }), alGuardar(t, 'Invitación enviada.'));
}
function formaActivo(t) {
  formaTaller(t.activo ? `Pausar ${t.nombre}` : `Reactivar ${t.nombre}`, `<p>${t.activo ? `${plural(t.usuarios.filter((u) => u.activo).length, 'persona deja', 'personas dejan')} de poder entrar y el chat de su página deja de contestar. No se borra nada.` : 'Su equipo podrá entrar otra vez.'}</p>`,
    t.activo ? 'Pausar taller' : 'Reactivar taller', () => ({ accion: 'activo', taller: t.id, activo: !t.activo }), alGuardar(t, t.activo ? 'Taller en pausa.' : 'Taller reactivado.'), t.activo);
}
function nuevoTaller() {
  const f = formaTaller('Nuevo taller', `<label>Nombre del taller <input name="nombre" maxlength="80" required autocomplete="off"></label>
    ${camposPlantilla('servicios')}
    <label id="ta-recibe">Qué recibe <select name="giro"><option value="">Lo ajusta el dueño/a después</option>${Object.entries(GIROS).map(([k, g]) => `<option value="${k}">${esc(g.n)}</option>`).join('')}</select></label>
    <label>Clave de su página <input name="clave" maxlength="40" required autocapitalize="none" autocomplete="off" spellcheck="false" placeholder="Ej. zapateria-lopez"></label>
    <label>Precio al mes <input name="precio" type="number" min="0" step="0.01" inputmode="decimal" placeholder="Puedes ponerlo después"></label>
    <label>Meses gratis para empezar <input name="gratis" type="number" min="0" max="36" step="1" value="0" inputmode="numeric"></label>
    <label>Correo del dueño/a <input name="correo" type="email" inputmode="email" autocomplete="off" placeholder="Puedes invitarle después"></label>
    <label>Nombre del dueño/a <input name="dueno" maxlength="60" autocomplete="off"></label>
    <p class="tenue chica">Nace vacío. Su catálogo, horario y equipo los captura el dueño/a.</p>`, 'Crear taller',
  (x) => ({ accion: 'crear', plantilla: x.plantilla.value, formato: x.plantilla.value === 'servicios' ? formatoDeGiro(x.giro.value) : null, nombre: x.nombre.value, clave: x.clave.value, precio: x.precio.value, meses_gratis: Number(x.gratis.value) || 0, correo: x.correo.value, dueno: x.dueno.value }),
  (r, pide) => {
    if (r.invitacion) aviso(`El taller se creó, pero la invitación no salió: ${r.invitacion} Mándala desde su ficha.`, 'roja');
    else aviso(pide.correo ? `Listo: se creó ${pide.nombre} y se invitó a ${pide.correo}.` : `Listo: se creó ${pide.nombre}. Falta invitar al dueño/a.`, 'ok');
    location.hash = `#/talleres/${r.id}`;
  });
  f.addEventListener('change', () => { $('#ta-recibe', f).hidden = f.plantilla.value !== 'servicios'; });
  // La clave se propone a partir del nombre mientras no la escriban a mano.
  let clavePropia = false;
  f.clave.addEventListener('input', () => { clavePropia = true; });
  f.nombre.addEventListener('input', () => {
    if (!clavePropia) f.clave.value = f.nombre.value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40).replace(/^-+|-+$/g, '');
  });
}

// ---------- lo que ve la empresa ----------
// Inicio de una empresa sin «Piezas» y sin punto de venta (con él, el inicio es vistaTienda, en tienda.js).
function vistaInicio() {
  const dinero = puede('dinero'), mes = hoyISO().slice(0, 7);
  const compras = vivos('tickets').filter((t) => String(t.fecha || '').startsWith(mes));
  const crm = ['admin', 'lector'].includes(yo.rol) && !yo.apagados?.includes('crm');
  app.innerHTML = `<h1>Inicio</h1>
    ${dinero ? `<div class="tarjetas separa"><div class="tarjeta"><div class="cifra dinero">${fDinero(compras.reduce((s, t) => s + (Number(t.total) || 0), 0))}</div><div class="etiqueta">Compras de este mes</div></div>
      <div class="tarjeta"><div class="cifra">${compras.length}</div><div class="etiqueta">${compras.length === 1 ? 'Ticket de compra' : 'Tickets de compra'}</div></div></div>
      <div class="fila separa"><a class="boton primario" href="#/compras">Ver compras</a>${crm ? '<a class="boton" href="../crm/conectado.html">Abrir clientes (CRM)</a>' : ''}</div>`
    : '<p class="panel vacio separa">Por ahora no hay funciones para tu puesto. Pregunta al administrador/a.</p>'}`;
  return vistaInicio;
}
// Configuración → «Funciones»: el administrador prende o apaga, solo entre lo incluido (lo comprueba el servidor).
async function pintarFunciones() {
  const filas = await rest('/taller_modulos?select=modulo,incluido,prendido').catch(() => null), p = $('#p-funciones');
  if (!filas || !p) return; // sin internet no se muestra
  const de = Object.fromEntries(filas.map((f) => [f.modulo, f])), hay = Object.keys(MODULO_TXT).filter((m) => de[m]?.incluido ?? !['marchante', 'agencias'].includes(m));
  p.hidden = false;
  p.innerHTML = `<h2>Funciones</h2><p class="tenue chica">Lo que incluye tu plan. Apagar una función la oculta a todo tu equipo; no borra nada y la puedes volver a prender.</p>
    <div class="ta-accesos">${hay.map((m) => `<label class="check"><input type="checkbox" data-funcion="${m}" ${de[m]?.prendido ?? true ? 'checked' : ''}><span><b>${MODULO_TXT[m][0]}</b><span class="tenue chica ta-que">${MODULO_TXT[m][1]}</span></span></label>`).join('')}</div>`;
  p.querySelectorAll('[data-funcion]').forEach((c) => {
    c.onchange = async () => {
      const m = c.dataset.funcion;
      c.disabled = true;
      try {
        if (m === 'piezas' && !c.checked) { // primero sube lo pendiente de este aparato
          await sincronizarTodo(true);
          if (await contarPendientes()) throw new Error('Hay cambios sin subir en este aparato. Espera a que diga «Al día» y vuelve a intentar.');
        }
        await rest('/rpc/modulo_prender', { method: 'POST', body: JSON.stringify({ p_modulo: m, p_prendido: c.checked }) });
        yo.apagados = (yo.apagados || []).filter((x) => x !== m).concat(c.checked ? [] : [m]);
        if (m === 'marchante') yo.tienda = c.checked;
        if (m === 'agencias') yo.agencias = c.checked;
        localStorage.setItem(CLAVE_PERFIL, JSON.stringify(yo));
        aviso(`${MODULO_TXT[m][0]}: ${c.checked ? 'prendido' : 'apagado'}. Tu equipo lo ve al volver a abrir la app.`, 'ok');
        pintarBarra(yo); navegar();
      } catch (e) { c.checked = !c.checked; c.disabled = false; aviso(e.message, 'roja'); }
    };
  });
}

// Configuración (solo administrador): datos del negocio, nota de recepción, logotipo y estatus.
// Todo se guarda primero en el teléfono y se sincroniza; el logotipo vive en la tabla config (sale en todos los celulares y en los PDF).
'use strict';

const cfg = (clave) => { const c = D.config.get(clave); return c && !c.borrado ? c.valor : null; };
async function guardarConfig(clave, valor) {
  if ((cfg(clave) ?? '') === (valor ?? '')) return false;
  await guardar('config', { clave, valor: valor === '' ? null : valor, borrado: false }, 'nuevo');
  return true;
}

// Color de la marca (barra de arriba y botones principales). Lo elige el administrador; empieza en guindo.
const COLOR_MARCA = '#7a1f2b';
const HORAS_CIERRE_OMISION = 8; // cierre automático por inactividad (Configuración → Seguridad)
const COLORES_MARCA = [['Guindo', '#7a1f2b'], ['Negro', '#151515'], ['Olivo', '#4f5d3f'], ['Camel', '#7d5a2c'], ['Azul marino', '#1f2f4f'], ['Café', '#4a3426']];
// Luminancia: el texto va en blanco, así que el color debe ser oscuro (contraste 4.5 o más).
function colorLegible(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(hex || '')) return false;
  const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05) >= 4.5;
}
function ponerColor(c) {
  const color = colorLegible(c) ? c : COLOR_MARCA;
  document.documentElement.style.setProperty('--marca', color);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
  try { localStorage.setItem('color-marca', color); } catch { /* sin espacio */ }
}
try { ponerColor(localStorage.getItem('color-marca')); } catch { /* sin localStorage */ } // al abrir, antes de leer los datos

// Logo de Atelier (cuando el negocio no sube el suyo). Al abrir, si ya se conoce el logo del negocio, se pone sin esperar los datos.
const LOGO_ATELIER = '../logo-atelier-crema.svg';
// Solo se acepta una imagen guardada dentro del dato (así la guarda la app); nada de direcciones de fuera ni texto raro.
const logoSeguro = (v) => (/^data:image\/(png|jpeg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(v || '') ? v : '');
const logoTaller = () => logoSeguro(cfg('logo'));
function logoRapido() {
  try {
    const l = logoSeguro(localStorage.getItem('logo-negocio')), img = document.querySelector('.barra .marca img');
    if (!l || !img) return;
    img.src = l; img.classList.add('logo-empresa'); img.classList.remove('logo-atelier');
    const s = document.querySelector('.barra .marca span'); if (s) s.textContent = '';
  } catch { /* sin localStorage */ }
}
logoRapido();

// Logotipo, nombre y color en la barra de arriba.
function aplicarLogo() {
  ponerColor(cfg('color_marca'));
  try { localStorage.setItem('cierre-horas', cfg('cierre_horas') || ''); } catch { /* sin espacio */ } // lo usa el cierre automático (nube.js)
  const marca = document.querySelector('.barra .marca');
  if (!marca) return;
  const img = marca.querySelector('img');
  const logo = logoTaller();
  const nombre = cfg('nombre_taller') || '';
  try { localStorage.setItem('logo-negocio', logo || ''); } catch { /* sin espacio */ } // para la pantalla de entrada, antes de tener datos
  if (img.getAttribute('src') !== (logo || LOGO_ATELIER)) img.src = logo || LOGO_ATELIER;
  img.classList.toggle('logo-empresa', !!logo);
  img.classList.toggle('logo-atelier', !logo);
  marca.querySelector('span').textContent = logo ? '' : nombre;
  marca.title = nombre;
  document.title = nombre;
}

// Reduce el logotipo para que pese poco (se descarga en cada celular). PNG si tiene transparencia.
async function reducirLogo(archivo) {
  let img = null;
  if (archivo.type === 'image/svg+xml' || /\.svg$/i.test(archivo.name || '')) {
    // Un SVG se convierte a imagen (PNG): así no puede traer código y pesa poco.
    const url = URL.createObjectURL(archivo);
    img = await new Promise((ok) => { const i = new Image(); i.onload = () => ok(i.naturalWidth ? i : null); i.onerror = () => ok(null); i.src = url; });
    URL.revokeObjectURL(url);
    if (img && !(img.naturalWidth > 1 && img.naturalHeight > 1)) img = null;
    if (img) { img.width = img.naturalWidth; img.height = img.naturalHeight; }
  } else img = await createImageBitmap(archivo).catch(() => null);
  if (!img) throw new Error('No se pudo leer la imagen. Usa PNG, JPG o SVG.');
  const k = Math.min(1, 600 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0, c.width, c.height);
  const pixeles = g.getImageData(0, 0, c.width, c.height).data;
  let transparente = false;
  for (let i = 3; i < pixeles.length; i += 4 * 7) if (pixeles[i] < 250) { transparente = true; break; }
  const url = transparente || archivo.type === 'image/png' ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.9);
  return url.length > 450_000 ? c.toDataURL('image/jpeg', 0.85) : url;
}

function vistaConfig() {
  if (!puede('editar')) { app.innerHTML = '<div class="panel vacio">Solo el administrador puede cambiar la configuración.</div>'; return; }
  const logo = logoTaller();
  const estatus = estatusOrdenados();
  const TIPOS_EST = { inicio: 'Ingreso', proceso: 'En proceso', bunker: 'Terminada por el técnico/a', lista: 'Lista para entregar', entregada: 'Entregada', garantia: 'Garantía' };
  app.innerHTML = `<h1>Configuración</h1>
    <section class="panel separa"><h2>Datos del negocio</h2>
      <form id="f-taller" class="rejilla">
        <label>Nombre del negocio<input name="nombre_taller" value="${esc(cfg('nombre_taller') || '')}"></label>
        <label>Teléfono<input name="telefono_taller" inputmode="tel" value="${esc(cfg('telefono_taller') || '')}"></label>
        <label data-piezas>Folio inicial de piezas<input name="folio_inicio" inputmode="numeric" value="${esc(cfg('folio_inicio') || '')}" placeholder="sigue el consecutivo"></label>
        <label data-piezas>Días de entrega (por omisión)<input name="dias_entrega" inputmode="numeric" value="${esc(cfg('dias_entrega') || '15')}"></label>
        <label class="ancho" data-piezas>Dirección (sale en la nota; una línea por renglón)<textarea name="direccion_taller" rows="3">${esc(cfg('direccion_taller') || '')}</textarea></label>
        <label class="ancho" data-piezas>Condiciones de la nota de recepción<textarea name="condiciones_recepcion" rows="4" placeholder="Ej. Después de 30 días de avisada la entrega no nos hacemos responsables…">${esc(cfg('condiciones_recepcion') || '')}</textarea></label>
        <div class="fila fin ancho"><button class="boton primario">Guardar datos</button></div>
      </form></section>
    <section class="panel"><h2>Logo de tu negocio</h2>
      <div class="fila">
        <div class="logo-prev">${logo ? `<img src="${esc(logo)}" alt="Logo de tu negocio">` : '<img src="../logo-atelier-crema.svg" alt="Atelier">'}</div>
        <div><p class="tenue chica">${logo ? `Es el que se ve en la barra${sinPiezas() ? ' y en la entrada.' : `, en la entrada y en los PDF para tus clientes (nota de recepción${conOrdenes() ? ', orden de servicio y cotización' : ''}).`}` : 'Mientras no subas el tuyo se muestra el de Atelier.'} PNG, JPG o SVG.</p>
          <div class="fila"><label class="boton primario">${logo ? 'Cambiar logo' : 'Subir logo'}<input type="file" id="i-logo" accept="image/png,image/jpeg,image/webp,image/svg+xml,.svg" hidden></label>
          ${sinPiezas() ? '' : '<button type="button" class="boton" id="b-ver-pdf">Ver cómo sale en el PDF</button>'}
          ${logo ? '<button class="boton peligro" id="b-sin-logo">Quitar logo</button>' : ''}</div></div>
      </div></section>
    <section class="panel"><h2>Color de la app</h2>
      <p class="tenue chica">El de la barra de arriba y los botones principales, en todos los teléfonos. Puede ser el de tu logotipo.</p>
      <div class="fila colores-marca">${COLORES_MARCA.map(([n, c]) => `<button type="button" class="muestra-color${(cfg('color_marca') || COLOR_MARCA).toLowerCase() === c ? ' elegido' : ''}" data-color="${c}" style="--m:${c}"><span></span>${n}</button>`).join('')}
        <label class="muestra-color otro">Otro<input type="color" id="i-color" value="${esc(cfg('color_marca') || COLOR_MARCA)}"></label></div></section>
    <section class="panel"><h2>Seguridad</h2>
      <p class="tenue chica">Si un teléfono o computadora no usa la app durante este tiempo, la sesión se cierra sola y se borra la copia de los datos de ese aparato (por si se pierde o lo agarra alguien más). Al volver se pide contraseña y código.</p>
      <label>Cerrar la sesión tras<select id="s-cierre">${[[1, '1 hora'], [4, '4 horas'], [8, '8 horas (recomendado)'], [12, '12 horas'], [24, '1 día'], [72, '3 días']]
        .map(([h, t]) => `<option value="${h}"${String(cfg('cierre_horas') || HORAS_CIERRE_OMISION) === String(h) ? ' selected' : ''}>${t} sin usarla</option>`).join('')}</select></label></section>
    <section class="panel" id="p-funciones" hidden></section>
    ${bloqueCampos()}
    ${bloqueTickets()}
    <section class="panel" id="p-espacio"></section>
    ${bloqueAgencias()}
    <section class="panel" id="p-estatus"><div class="entre"><h2>Estatus de las piezas</h2><button class="boton chico" id="b-estatus">+ Agregar estatus</button></div>
      <p class="tenue chica">El orden es el de las columnas del tablero. "Entregada" la quita del tablero.</p>
      <ul class="lista-est">${estatus.map((e, i) => `<li>
        <span class="etiqueta-est" style="--c:${esc(e.color)}">${esc(e.nombre)}</span> <span class="tenue chica">${TIPOS_EST[e.tipo] || e.tipo}${e.activo === false ? ' · oculto' : ''}</span>
        <span class="espacio"></span>
        <button class="boton chico" data-subir="${i}" ${i ? '' : 'disabled'} aria-label="Subir ${esc(e.nombre)}">↑</button>
        <button class="boton chico" data-bajar="${i}" ${i < estatus.length - 1 ? '' : 'disabled'} aria-label="Bajar ${esc(e.nombre)}">↓</button>
        <button class="boton chico" data-editar-est="${e.id}">Editar</button></li>`).join('')}</ul></section>`;

  activarCampos();
  activarTickets();
  pintarEspacio();
  pintarFunciones();
  if (sinPiezas()) for (const id of ['p-campos', 'p-tickets', 'p-estatus', 'p-espacio']) $('#' + id).hidden = true;
  $('#f-taller').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const d = datosForm(ev.target);
    if (d.folio_inicio && !/^\d+$/.test(d.folio_inicio)) return aviso('El folio inicial debe ser un número.', 'roja');
    if (d.dias_entrega && !/^\d+$/.test(d.dias_entrega)) return aviso('Los días de entrega deben ser un número.', 'roja');
    let n = 0;
    for (const [k, v] of Object.entries(d)) if (await guardarConfig(k, v)) n++;
    aplicarLogo();
    aviso(n ? 'Datos guardados.' : 'No había cambios.', 'ok');
  });
  $('#b-ver-pdf')?.addEventListener('click', async () => {
    try {
      const { c } = await lienzoDeNota({ folio: '0000', fecha: fFecha(hoyISO()), cliente: 'Cliente de ejemplo', tel: '55 0000 0000', titulo: tituloPieza(), pieza: 'Ejemplo', trabajo: 'Así sale tu hoja, con tu logotipo y tus datos.', estado: '', entrega: fFecha(sumarDias(hoyISO(), 7)), precio: fDinero(1000), anticipo: fDinero(400), saldo: fDinero(600), condiciones: cfg('condiciones_recepcion') });
      abrirModal(`<h2>Ejemplo de tu PDF</h2><img class="ejemplo-pdf" src="${c.toDataURL('image/jpeg', 0.85)}" alt="Hoja de ejemplo con el logotipo del negocio">`);
    } catch (e) { aviso('No se pudo hacer el ejemplo: ' + e.message, 'roja'); }
  });
  $('#i-logo').addEventListener('change', async (ev) => {
    const a = ev.target.files[0];
    if (!a) return;
    try {
      await guardarConfig('logo', await reducirLogo(a));
      aplicarLogo(); aviso('Logo guardado.', 'ok'); vistaConfig();
    } catch (e) { aviso(e.message, 'roja'); }
  });
  const elegirColor = async (c) => {
    if (!colorLegible(c)) { aviso('Ese color es muy claro: el texto blanco no se leería. Escoge uno más oscuro.', 'roja'); return vistaConfig(); }
    await guardarConfig('color_marca', c.toLowerCase());
    aplicarLogo(); aviso('Color guardado. Los demás teléfonos lo verán al sincronizar.', 'ok'); vistaConfig();
  };
  $('.colores-marca').addEventListener('click', (e) => { const b = e.target.closest('[data-color]'); if (b) elegirColor(b.dataset.color); });
  $('#i-color').addEventListener('change', (e) => elegirColor(e.target.value));
  $('#s-cierre').addEventListener('change', async (e) => {
    await guardarConfig('cierre_horas', e.target.value);
    aplicarLogo(); aviso('Guardado. Los demás aparatos lo toman al sincronizar.', 'ok');
  });
  $('#b-sin-logo')?.addEventListener('click', async (ev) => {
    const b = ev.currentTarget;
    if (!b.dataset.seguro) { // dos toques: el primero pide confirmar (sin ventanas del navegador)
      b.dataset.seguro = '1'; b.textContent = 'Toca otra vez para quitarlo';
      setTimeout(() => { if (b.isConnected) { delete b.dataset.seguro; b.textContent = 'Quitar logo'; } }, 4000);
      return;
    }
    await guardarConfig('logo', ''); aplicarLogo(); aviso('Se quitó tu logo: se muestra el de Atelier.', 'ok'); vistaConfig();
  });
  activarAgencias();
  $('#b-estatus').addEventListener('click', () => editarEstatus(null));
  $('.lista-est').addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.editarEst) return editarEstatus(D.estatus.get(b.dataset.editarEst));
    const i = Number(b.dataset.subir ?? b.dataset.bajar);
    const j = b.dataset.subir != null ? i - 1 : i + 1;
    const l = estatusOrdenados();
    [l[i], l[j]] = [l[j], l[i]];
    // Se renumera (10, 20, 30…) y solo se suben los que cambiaron.
    for (const [k, e2] of l.entries()) if ((e2.orden || 0) !== (k + 1) * 10) await guardar('estatus', { id: e2.id, orden: (k + 1) * 10 });
    vistaConfig();
  });
  return vistaConfig;
}

// ---------- espacio de fotos: cuánto lleva el taller y borrar las de más de 2 meses ----------
let espacioFotos = null; // { en, datos }: la pantalla se repinta sola al sincronizar; no se pregunta al servidor cada vez
async function pintarEspacio(deNuevo = false) {
  const pon = (html) => { const p = $('#p-espacio'); if (p) p.innerHTML = `<h2>Espacio de fotos</h2>${html}`; };
  if (deNuevo || !espacioFotos || Date.now() - espacioFotos.en > 60_000) {
    if (!espacioFotos) pon('<p class="tenue">Revisando…</p>');
    try { espacioFotos = { en: Date.now(), datos: await funcion('admin-usuarios', { accion: 'espacio_revisar' }) }; } catch (e) {
      return pon(`<p class="alerta">No se pudo revisar: ${esc(e.message)}</p>`);
    }
  }
  const d = espacioFotos.datos;
  pon(`${espacioHtml(d.usado, d.limite)}
    <p class="tenue chica">Para hacer lugar puedes borrar las fotos más viejas y dejar solo las de los últimos 2 meses. Las piezas, los clientes y los pagos no se tocan.</p>
    ${d.fotos ? `<p>Hay <b>${d.fotos === 1 ? '1 foto' : `${d.fotos} fotos`}</b> de antes del ${fFecha(d.desde)} (${gb(d.bytes)}).</p>
      <button type="button" class="boton peligro separa" id="b-liberar">Liberar espacio</button>` : `<p>No hay fotos de antes del ${fFecha(d.desde)}: por ahora no hay nada que borrar.</p>`}`);
  $('#b-liberar')?.addEventListener('click', () => confirmarLiberar(espacioFotos.datos));
}
function confirmarLiberar(d) {
  const cuantas = d.fotos === 1 ? '1 foto' : `${d.fotos} fotos`;
  const m = abrirModal(`<h2>Eliminar fotos viejas</h2>
    <p>Se ${d.fotos === 1 ? 'eliminará' : 'eliminarán'} <b>${cuantas}</b> de piezas y del chat, tomadas antes del ${fFecha(d.desde)}. Solo se quedan las de los últimos 2 meses.</p>
    <p class="alerta roja"><b>No se puede deshacer.</b> Las fotos se borran para siempre, también de los respaldos: no hay otra copia.</p>
    ${d.sin_entregar ? `<p class="alerta">${d.sin_entregar === 1 ? 'Una es de una pieza que todavía no se entrega' : `${d.sin_entregar} son de piezas que todavía no se entregan`}. Si las necesitas para comprobar cómo llegó la pieza, guárdalas antes.</p>` : ''}
    <form id="f-liberar" class="pila"><label>Para confirmar escribe la palabra <b>Eliminar</b><input name="palabra" autocomplete="off" autocapitalize="words" spellcheck="false" required></label>
      <p class="tenue chica" id="liberar-avance" aria-live="polite"></p>
      <div class="fila fin separa"><button type="button" class="boton" data-cancelar>Cancelar</button><button class="boton peligro" id="b-eliminar" disabled>Eliminar ${cuantas}</button></div></form>`);
  const f = $('#f-liberar', m), si = $('#b-eliminar', m), bien = () => f.palabra.value.trim().toLowerCase() === 'eliminar';
  let trabajando = false;
  $('[data-cancelar]', m).onclick = cerrarModal;
  f.palabra.addEventListener('input', () => { si.disabled = trabajando || !bien(); });
  f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (trabajando || !bien()) return;
    trabajando = true; si.disabled = true; f.palabra.disabled = true; $('[data-cancelar]', m).disabled = true;
    let hechas = 0, bytes = 0, error = '';
    try {
      for (let quedan = 1; quedan > 0;) { // el servidor borra por tandas
        $('#liberar-avance', m).textContent = `Eliminando… ${hechas} de ${d.fotos}`;
        const r = await funcion('admin-usuarios', { accion: 'espacio_liberar', confirmar: 'Eliminar' });
        hechas += r.fotos; bytes += r.bytes; quedan = r.fotos ? r.quedan : 0;
      }
    } catch (e) { error = e.message; }
    cerrarModal();
    const listo = `Se ${hechas === 1 ? 'eliminó 1 foto' : `eliminaron ${hechas} fotos`} y se liberaron ${gb(bytes)}.`;
    if (error) aviso(hechas ? `${listo} Faltaron algunas: ${error}` : error, 'roja'); else aviso(listo, 'ok');
    await pintarEspacio(true);
    sincronizar(); // para que las fotos borradas desaparezcan también de este teléfono
  });
}

function editarAgencia(a) {
  const v = (k, def = '') => esc(a?.[k] ?? def);
  const m = abrirModal(`<h2>${a ? 'Editar agencia' : 'Nueva agencia'}</h2><form id="f-ag" class="rejilla">
    <label class="ancho">Nombre<input name="nombre" value="${v('nombre')}" required></label>
    <label>Razón social<input name="razon_social" value="${v('razon_social')}"></label>
    <label>RFC<input name="rfc" class="mayus" value="${v('rfc')}"></label>
    <label>Letras con que empieza su folio<input name="prefijo_folio" class="mayus" maxlength="8" value="${v('prefijo_folio')}" placeholder="F, HP…"></label>
    <label>Cuántos números lleva<input name="digitos_folio" inputmode="numeric" value="${v('digitos_folio', 0)}"></label>
    <p class="tenue chica ancho" id="ag-ejemplo"></p>
    <label>Días de crédito<input name="dias_credito" inputmode="numeric" value="${v('dias_credito', 30)}"></label>
    <label>Correo<input name="correo" type="email" value="${v('correo')}"></label>
    <label>WhatsApp<input name="whatsapp" inputmode="tel" value="${v('whatsapp')}"></label>
    <label class="check ancho"><input type="checkbox" name="activa" ${a?.activa === false ? '' : 'checked'}> Activa (aparece al registrar ingresos)</label>
    <div class="fila fin ancho"><button type="button" class="boton" data-cancelar>Cancelar</button><button class="boton primario">Guardar</button></div></form>`);
  $('[data-cancelar]', m).onclick = cerrarModal;
  const fa = $('#f-ag', m), ejemplo = () => {
    const x = ejemploFolio({ prefijo_folio: fa.prefijo_folio.value.trim().toUpperCase(), digitos_folio: Math.min(12, parseInt(fa.digitos_folio.value, 10) || 0) });
    $('#ag-ejemplo', m).textContent = x ? `Si escriben 123, se guarda como ${x}.` : 'Sin letras, el folio se guarda tal como lo escriban.';
  };
  fa.addEventListener('input', ejemplo); ejemplo();
  $('#f-ag', m).addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const d = datosForm(ev.target);
    d.rfc = d.rfc.toUpperCase(); d.prefijo_folio = d.prefijo_folio.toUpperCase();
    d.digitos_folio = Math.min(12, Math.max(0, parseInt(d.digitos_folio, 10) || 0));
    d.dias_credito = Number.isFinite(parseInt(d.dias_credito, 10)) ? parseInt(d.dias_credito, 10) : 30;
    if (!d.nombre) return aviso('Escribe el nombre.', 'roja');
    if (vivos('agencias').some((x) => x.id !== a?.id && x.nombre.trim().toLowerCase() === d.nombre.toLowerCase())) return aviso(`Ya hay una agencia que se llama ${d.nombre}.`, 'roja');
    if (a) { const c = cambiosDe(a, d); if (Object.keys(c).length) await guardar('agencias', { id: a.id, ...c }); }
    else await guardar('agencias', { id: crypto.randomUUID(), ...d, borrado: false }, 'nuevo');
    cerrarModal(); aviso('Agencia guardada.', 'ok'); vistaConfig();
  });
}

function editarEstatus(e) {
  const tipos = [['inicio', 'Ingreso (primer estatus)'], ['proceso', 'En proceso'], ['bunker', 'Terminada: el técnico/a la acabó (hasta aquí puede avanzarla)'], ['lista', 'Lista para entregar (la oficina recogió la terminada)'], ['entregada', 'Entregada (sale del tablero)'], ['garantia', 'Garantía (pieza entregada que regresó; solo recepción o el administrador la ponen)']];
  const m = abrirModal(`<h2>${e ? 'Editar estatus' : 'Nuevo estatus'}</h2><form id="f-est" class="rejilla">
    <label class="ancho">Nombre<input name="nombre" value="${esc(e?.nombre || '')}" required></label>
    <label>Color<input type="color" name="color" value="${esc(e?.color || '#a99d8b')}"></label>
    <label>Tipo<select name="tipo">${tipos.map(([k, t]) => `<option value="${k}" ${(e?.tipo || 'proceso') === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <label class="check ancho"><input type="checkbox" name="activo" ${e?.activo === false ? '' : 'checked'}> Visible (columna en el tablero)</label>
    <div class="fila fin ancho"><button type="button" class="boton" data-cancelar>Cancelar</button><button class="boton primario">Guardar</button></div></form>`);
  $('[data-cancelar]', m).onclick = cerrarModal;
  $('#f-est', m).addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const d = datosForm(ev.target);
    if (!d.nombre) return aviso('Escribe el nombre.', 'roja');
    if (e) { const c = cambiosDe(e, d); if (Object.keys(c).length) await guardar('estatus', { id: e.id, ...c }); }
    else {
      const ultimo = Math.max(0, ...vivos('estatus').map((x) => x.orden || 0));
      await guardar('estatus', { id: crypto.randomUUID(), ...d, orden: ultimo + 10, borrado: false }, 'nuevo');
    }
    cerrarModal(); aviso('Estatus guardado.', 'ok'); vistaConfig();
  });
}

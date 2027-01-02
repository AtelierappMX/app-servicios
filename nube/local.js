// Base local en el teléfono (IndexedDB) + sincronización con Supabase.
// Todo se guarda primero aquí (funciona sin internet) y se sube cuando hay conexión.
// Usa de nube.js: SB, LLAVE, sesion, token(), sesionTerminada().
'use strict';

// Nombre propio de la app: su base en el celular no se mezcla con otra app publicada en el mismo sitio.
const APP_ID = String(window.TALLER_NUBE?.app || 'servicios').replace(/[^\w-]/g, '');
const TABLAS = ['agencias', 'estatus', 'unidades', 'historial', 'fotos', 'cobros', 'facturas', 'piezas', 'tickets', 'ordenes', 'config'];
const LLAVE_DE = { facturas: 'unidad_id', cobros: 'unidad_id', config: 'clave' };
const pk = (t) => LLAVE_DE[t] || 'id';
// Columnas que pone el servidor: nunca se mandan desde el teléfono.
const DEL_SERVIDOR = new Set(['version', 'creado_en', 'creado_por', 'actualizado_en', 'actualizado_por', 'legacy_id', 'enterada_en', 'asignado_antes', 'retiro_visto_en', 'abonos']);

// Datos en memoria (rápido para pintar): D.unidades = Map(id → fila)
const D = Object.fromEntries(TABLAS.map((t) => [t, new Map()]));
// «cambios» cuenta lo que de verdad se movió en cada sincronización (filas que bajaron o subieron). La pantalla solo se
// vuelve a pintar si ese número cambia: una sincronización sin novedades ya no toca nada (antes redibujaba cada minuto).
const estadoSync = { enLinea: navigator.onLine, sincronizando: false, pendientes: 0, ultima: null, error: '', rechazados: [], cambios: 0, sinEspacio: '', fotosMal: 0, avisoFoto: '' };
const alCambiarSync = new Set();
const avisarSync = () => alCambiarSync.forEach((f) => { try { f(estadoSync); } catch { /* vista ya no existe */ } });

// ---------- IndexedDB ----------
let bdPromesa = null;
function bd() {
  bdPromesa ||= new Promise((res, rej) => {
    const r = indexedDB.open(APP_ID + '-nube', 1);
    r.onupgradeneeded = () => {
      const db = r.result;
      for (const t of TABLAS) db.createObjectStore(t, { keyPath: pk(t) });
      db.createObjectStore('cola', { keyPath: 'n', autoIncrement: true }); // cambios por subir, en orden
      db.createObjectStore('meta', { keyPath: 'k' });                    // cursores, perfil
      db.createObjectStore('imagenes', { keyPath: 'k' });                // fotos por subir y copia local
    };
    r.onsuccess = () => {
      const db = r.result;
      // Si se pide borrar la base (cerrar sesión), esta conexión se cierra para no bloquearlo.
      db.onversionchange = () => { db.close(); bdPromesa = null; };
      // Celulares y tablets cierran esta conexión al dejar la app en segundo plano o con poca memoria: se vuelve a abrir sola.
      db.onclose = () => { bdPromesa = null; };
      res(db);
    };
    r.onerror = () => { bdPromesa = null; rej(r.error); };
  });
  return bdPromesa;
}
// Ejecuta fn dentro de una transacción y resuelve con lo que regrese fn (ya resuelto) al terminar.
async function tx(tiendas, modo, fn) {
  const una = async () => {
    const db = await bd();
    return new Promise((res, rej) => {
      const t = db.transaction(tiendas, modo);
      let salida;
      t.oncomplete = () => res(salida);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error || new Error('Operación cancelada'));
      salida = fn(t);
    });
  };
  try { return await una(); } catch (e) {
    // «The database connection is closing»: el sistema cerró la base local. Se abre de nuevo y se repite una vez (antes la app
    // quedaba sin guardar ni sincronizar hasta refrescar la página).
    if (e?.name !== 'InvalidStateError' && !/connection is closing|database.*closed/i.test(e?.message || '')) throw e;
    bdPromesa = null;
    return una();
  }
}
const pedirIDB = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });
const leerTodo = (tienda) => tx([tienda], 'readonly', (t) => pedirIDB(t.objectStore(tienda).getAll()));
const metaLeer = async (k) => (await tx(['meta'], 'readonly', (t) => pedirIDB(t.objectStore('meta').get(k))))?.v;
const metaQuitar = (k) => tx(['meta'], 'readwrite', (t) => { t.objectStore('meta').delete(k); });
const metaPoner = (k, v) => tx(['meta'], 'readwrite', (t) => { t.objectStore('meta').put({ k, v }); });
// Ventas de la tienda cobradas en este aparato que el servidor todavía no confirma, en orden. Cada cambio lee y escribe en la misma
// operación: así dos pestañas abiertas no se borran ventas entre ellas. «tienda_enviando» es la única que guardaba la v62.
const ventasSinSubir = async () => { const vieja = await metaLeer('tienda_enviando'), v = (await metaLeer('tienda_cola')) || []; return vieja && !v.some((x) => x.id === vieja.id) ? [vieja, ...v] : v; };
const cambiarVentas = (fn) => tx(['meta'], 'readwrite', (t) => {
  const m = t.objectStore('meta');
  m.get('tienda_enviando').onsuccess = (a) => {
    m.get('tienda_cola').onsuccess = (b) => {
      const vieja = a.target.result?.v, v = b.target.result?.v || [];
      m.put({ k: 'tienda_cola', v: fn(vieja && !v.some((x) => x.id === vieja.id) ? [vieja, ...v] : v) });
      m.delete('tienda_enviando');
    };
  };
});
const imagenLeer = (k) => tx(['imagenes'], 'readonly', (t) => pedirIDB(t.objectStore('imagenes').get(k)));
const imagenPoner = (obj) => tx(['imagenes'], 'readwrite', (t) => { t.objectStore('imagenes').put(obj); });
const imagenQuitar = (k) => tx(['imagenes'], 'readwrite', (t) => { t.objectStore('imagenes').delete(k); });

// Carga todo lo guardado en el teléfono a memoria.
// Precio escrito por una persona: «1500», «$1,500.50», «1500,50» o «1.500,50». Vacío = null; lo que se presta a dudas = NaN
// (la pantalla avisa) en vez de guardar otra cantidad: antes «1500,50» se guardaba como 150,050.
function leerNumero(v) {
  let t = String(v ?? '').trim();
  if (t === '') return null;
  t = t.replace(/[$\s]|mxn/gi, '');
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, '');
  else if (/^-?\d{1,3}(\.\d{3})+,\d{1,2}$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d+,\d{1,2}$/.test(t)) t = t.replace(',', '.');
  else if (/^-?[1-9]\d{0,2}(\.\d{3})+$/.test(t)) return NaN; // «1.500»: ¿mil quinientos o uno y medio?
  return /^-?(\d+(\.\d*)?|\.\d+)$/.test(t) ? Number(t) : NaN;
}
// Las fotos que faltan por subir también se ven después de cerrar y abrir la app (antes desaparecían de la pantalla).
async function mostrarFotosPendientes() {
  for (const i of await leerTodo('imagenes')) {
    if (!i.k.startsWith('pend:') || !i.unidad_id || D.fotos.has(i.id)) continue;
    aplicarEnMemoria('fotos', { id: i.id, unidad_id: i.unidad_id, archivo: i.nombre, etapa: i.etapa || 'avance', drive_id: null, borrado: false, creado_en: new Date(i.creado || Date.now()).toISOString(), _pendiente: true });
  }
}
async function cargarLocal() {
  for (const t of TABLAS) {
    const filas = await leerTodo(t);
    D[t] = new Map(filas.map((f) => [f[pk(t)], f]));
  }
  for (const c of await leerTodo('cola')) aplicarEnMemoria(c.tabla, c.fila);
  await mostrarFotosPendientes();
  estadoSync.pendientes = await contarPendientes();
  estadoSync.ultima = await metaLeer('ultima_sync');
}
function aplicarEnMemoria(tabla, fila) {
  const k = fila[pk(tabla)];
  D[tabla].set(k, { ...(D[tabla].get(k) || {}), ...fila });
}
async function contarPendientes() {
  const cola = await tx(['cola'], 'readonly', (t) => pedirIDB(t.objectStore('cola').count()));
  const fotos = (await leerTodo('imagenes')).filter((i) => i.k.startsWith('pend:')).length;
  return cola + fotos + (await ventasSinSubir()).length; // y las ventas de la tienda que el servidor no ha confirmado
}
const hayDatosLocales = async () => !!(await metaLeer('ultima_sync'));

// Borra todo lo del teléfono (al cerrar sesión o si el usuario fue desactivado).
async function borrarLocal() {
  try { (await bd()).close(); } catch { /* no abrió */ }
  bdPromesa = null;
  await new Promise((res) => {
    const r = indexedDB.deleteDatabase(APP_ID + '-nube');
    r.onsuccess = r.onerror = () => res();
    setTimeout(res, 5000); // si algo la tiene abierta, no se queda esperando para siempre
  });
  bdPromesa = null;
  vaciarMemoria();
}
function vaciarMemoria() {
  for (const t of TABLAS) D[t] = new Map();
  urlsFoto.forEach((u) => URL.revokeObjectURL(u));
  urlsFoto.clear();
}
// La sesión se cerró sin que la persona lo pidiera y quedaban cambios o fotos por subir: se borra la copia de los datos,
// pero lo pendiente se guarda hasta que esa misma persona vuelva a entrar (dueno = { id, nombre }).
async function conservarPendientes(dueno) {
  const ventas = await ventasSinSubir();
  await tx([...TABLAS, 'meta', 'imagenes'], 'readwrite', (t) => {
    for (const x of TABLAS) t.objectStore(x).clear();
    t.objectStore('meta').clear();
    t.objectStore('meta').put({ k: 'pendientes_de', v: dueno });
    if (ventas.length) t.objectStore('meta').put({ k: 'tienda_cola', v: ventas });
    const im = t.objectStore('imagenes');
    im.getAllKeys().onsuccess = (e) => { for (const k of e.target.result) if (!String(k).startsWith('pend:')) im.delete(k); };
  });
  vaciarMemoria();
}

// ---------- escribir (primero local, luego se sube) ----------
// tipo: 'nuevo' (alta), 'cambio' (solo los campos que cambiaron), 'avance' (historial: solo agregar)
const guardar = (tabla, fila, tipo = 'cambio') => guardarJuntos([[tabla, fila, tipo]]);
// Varias filas a la vez: se guardan todas o ninguna (p. ej. la pieza y su cobro).
async function guardarJuntos(lista) {
  const filas = lista.map(([tabla, fila, tipo]) => {
    const limpia = Object.fromEntries(Object.entries(fila).filter(([k]) => !DEL_SERVIDOR.has(k) && !k.startsWith('_')));
    if (!limpia[pk(tabla)]) throw new Error('Falta el identificador');
    return { tabla, tipo, limpia, id: limpia[pk(tabla)], antes: D[tabla].get(limpia[pk(tabla)]) };
  });
  for (const f of filas) aplicarEnMemoria(f.tabla, { ...f.limpia, _pendiente: true });
  try {
    await tx([...new Set(filas.map((f) => f.tabla)), 'cola'], 'readwrite', (t) => {
      for (const f of filas) {
        t.objectStore(f.tabla).put(D[f.tabla].get(f.id));
        t.objectStore('cola').add({ tabla: f.tabla, tipo: f.tipo, fila: f.limpia, creado: Date.now() });
      }
    });
  } catch (e) {
    for (const f of filas) { if (f.antes) D[f.tabla].set(f.id, f.antes); else D[f.tabla].delete(f.id); } // no se guardó: tampoco se muestra
    throw e;
  }
  estadoSync.pendientes += filas.length;
  avisarSync();
  pedirSync();
}
// Solo en memoria/teléfono, sin subir (p. ej. el estatus que el servidor recalcula solo al recibir un avance).
async function reflejarLocal(tabla, fila) {
  aplicarEnMemoria(tabla, fila);
  await tx([tabla], 'readwrite', (t) => { t.objectStore(tabla).put(D[tabla].get(fila[pk(tabla)])); });
}

// Foto nueva: se guarda en el teléfono y se sube a Drive (por la función) cuando haya internet.
// etapa: 'ingreso' (cómo llegó), 'avance' (del trabajo) o 'entrega'.
async function guardarFoto(unidadId, blob, nombre, etapa = 'avance') {
  const id = crypto.randomUUID();
  await imagenPoner({ k: 'pend:' + id, id, unidad_id: unidadId, blob, nombre, etapa, creado: Date.now() });
  await imagenPoner({ k: 'img:' + id, blob });
  aplicarEnMemoria('fotos', { id, unidad_id: unidadId, archivo: nombre, etapa, drive_id: null, borrado: false, creado_en: new Date().toISOString(), _pendiente: true });
  estadoSync.pendientes++;
  avisarSync();
  pedirSync();
  return id;
}

// Foto de un ticket de compra (una por ticket; si ya tenía, el cambio de foto_drive_id a null sube antes que esta).
async function guardarFotoTicket(ticketId, blob) {
  await imagenPoner({ k: 'pend:t:' + ticketId, ticket_id: ticketId, blob, nombre: 'ticket.jpg' });
  await imagenPoner({ k: 'img:t:' + ticketId, blob });
  const viejo = urlsFoto.get('img:t:' + ticketId);
  if (viejo) { URL.revokeObjectURL(viejo); urlsFoto.delete('img:t:' + ticketId); }
  estadoSync.pendientes++;
  avisarSync();
  pedirSync();
}
const fotoTicketPendiente = async (ticketId) => !!(await imagenLeer('pend:t:' + ticketId));

// URL para mostrar una foto: copia del teléfono o, si hay internet, se baja (privada) por la función.
const urlsFoto = new Map();
async function urlFoto(id, tipo = 'id') {
  const k = 'img:' + (tipo === 'ticket' ? 't:' : '') + id;
  if (urlsFoto.has(k)) return urlsFoto.get(k);
  let reg = await imagenLeer(k);
  if (!reg && navigator.onLine) {
    try {
      const r = await conTiempo(`${SB}/functions/v1/fotos?${tipo}=${encodeURIComponent(id)}`, { headers: { apikey: LLAVE, Authorization: `Bearer ${await token()}` } }, 45_000);
      if (!r.ok) return null;
      reg = { k, blob: await r.blob() };
      await imagenPoner(reg);
    } catch { return null; }
  }
  if (!reg) return null;
  const url = URL.createObjectURL(reg.blob);
  urlsFoto.set(k, url);
  return url;
}

// ---------- sincronización ----------
let enCurso = null;
let inicioSync = 0;
let ctlSync = null; // permite cancelar la sincronización en curso si se quedó colgada
let reintentosSync = 0;
// Petición con tiempo límite. Con señal débil (o al volver a la app después de dejarla en segundo plano) una petición puede
// quedarse colgada sin responder ni fallar: antes la sincronización se quedaba en «Sincronizando…» hasta 2 minutos, sin subir
// cambios ni refrescar la pantalla, y solo se arreglaba refrescando la página.
function conTiempo(url, opciones = {}, ms = 20_000) {
  const ctl = new AbortController();
  const corta = () => ctl.abort();
  const reloj = setTimeout(corta, ms);
  ctlSync?.signal.addEventListener('abort', corta, { once: true });
  return fetch(url, { ...opciones, signal: ctl.signal }).catch((e) => { clearTimeout(reloj); throw e; });
}
// Cancela la sincronización que esté colgada y empieza otra.
function reiniciarSync() {
  if (enCurso) { try { ctlSync?.abort(); } catch { /* ya terminó */ } enCurso = null; }
  return sincronizar();
}
// Se acaba de guardar algo: si ya hay una sincronización en curso (que pudo leer la lista antes), al terminar se hace otra.
let otraPasada = false;
function pedirSync() { otraPasada = !!enCurso; return sincronizar(); }
// Para lo que necesita que todo haya llegado de verdad: espera a la que va en curso (pudo leer la lista antes de lo último
// que se guardó) y hace otra completa. exigir = si algo sigue sin subir, avisa en vez de continuar.
async function sincronizarTodo(exigir = false) {
  if (enCurso) await enCurso;
  await sincronizar();
  if (exigir && (!estadoSync.enLinea || await tx(['cola'], 'readonly', (t) => pedirIDB(t.objectStore('cola').count())))) {
    throw new Error('Todavía no se pudo subir todo lo de este aparato. Revisa tu conexión e intenta de nuevo.');
  }
}
function sincronizar() {
  if (enCurso && Date.now() - inicioSync < 60_000) return enCurso;
  if (enCurso) { try { ctlSync?.abort(); } catch { /* ya terminó */ } enCurso = null; } // la anterior se colgó: se cancela y se empieza de nuevo
  // Sin internet no se "ocupa" la sincronización: si no, al volver la señal se quedaba trabada hasta 2 minutos.
  if (!navigator.onLine || typeof sesion === 'undefined' || !sesion) { // «undefined»: la app todavía está cargando
    estadoSync.enLinea = navigator.onLine; avisarSync(); return Promise.resolve(); }
  inicioSync = Date.now();
  ctlSync = new AbortController();
  const actual = (async () => {
    estadoSync.enLinea = true;
    estadoSync.sincronizando = true; estadoSync.error = ''; avisarSync();
    try {
      await exigirAcceso();
      await subirCambios();
      const fallaFotos = await subirFotos(); // si Drive falla, lo demás sigue: antes el aparato dejaba de recibir novedades
      await bajarCambios();
      estadoSync.ultima = new Date().toISOString();
      await metaPoner('ultima_sync', estadoSync.ultima);
      reintentosSync = 0;
      if (fallaFotos) estadoSync.error = fallaFotos;
    } catch (e) {
      // Con "señal" pero sin llegar al servidor (red mala): se trata igual que sin internet.
      if (e.message === 'Sin conexión') {
        estadoSync.enLinea = false;
        // Si el aparato dice tener internet (la petición tardó demasiado), se reintenta pronto en vez de esperar al siguiente minuto.
        if (navigator.onLine && reintentosSync < 3) setTimeout(sincronizar, 8_000 * ++reintentosSync);
      } else estadoSync.error = e.message;
      if (e.sesionTerminada) await sesionTerminada(e.message);
    } finally {
      // Si esta ya fue reemplazada por otra más nueva, no pisa el estado de la nueva.
      if (enCurso === actual) {
        estadoSync.sincronizando = false;
        estadoSync.pendientes = await contarPendientes().catch(() => estadoSync.pendientes);
        avisarSync();
        enCurso = null;
        if (otraPasada) { otraPasada = false; if (sesion && estadoSync.enLinea) setTimeout(sincronizar, 0); }
      }
    }
  })();
  enCurso = actual;
  return actual;
}

// ¿El servidor reconoce a esta persona? Con el taller en pausa, la cuenta desactivada o sin el código de dos pasos contesta
// «vacío» en vez de error: los cambios parecían subidos sin guardarse y al técnico/a se le borraban sus piezas del teléfono.
async function exigirAcceso() {
  if ((await restSync('POST', '/rpc/mi_rol', {})) !== null) return;
  throw new Error('Tu taller está en pausa o tu cuenta no tiene acceso en este momento. Lo que hiciste sigue guardado en este aparato y se sube cuando vuelvas a tener acceso.');
}

// La empresa puede apagar «Piezas»: el servidor deja de entregarlas, pero no se borraron ni se rechazó el trabajo de nadie.
async function exigirPiezas() {
  if ((await restSync('POST', '/rpc/modulo_activo', { p_modulo: 'piezas' })) !== false) return;
  throw new Error('«Piezas» está apagado en tu empresa. Lo que hiciste sigue guardado en este aparato y se sube cuando lo vuelvan a prender.');
}

async function restSync(metodo, ruta, cuerpo, prefer, repetida = false) {
  if (!sesion) throw new Error('Sin conexión'); // la sesión se cerró a media sincronización
  let r, texto;
  try {
    r = await conTiempo(`${SB}/rest/v1${ruta}`, {
      method: metodo,
      headers: { apikey: LLAVE, Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json', ...(prefer ? { Prefer: prefer } : {}) },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    });
    if (r.status !== 401) texto = await r.text();
  } catch (e) {
    if (e.sesionTerminada) throw e;
    throw new Error('Sin conexión'); // incluye la petición que tardó demasiado y se canceló
  }
  if (r.status === 401) {
    // Se pide otra llave de sesión y se repite una vez. Si la sesión de verdad terminó, eso lo dice la renovación.
    if (repetida) throw new Error('El servidor no reconoció la sesión. Se vuelve a intentar en un momento.');
    await token(true);
    return restSync(metodo, ruta, cuerpo, prefer, true);
  }
  const datos = texto ? JSON.parse(texto) : null;
  if (!r.ok) { const e = new Error(datos?.message || `Error ${r.status}`); e.rechazo = r.status >= 400 && r.status < 500; throw e; }
  return datos;
}

async function subirCambios() {
  for (const c of await leerTodo('cola')) {
    const llave = pk(c.tabla);
    const unica = c.tabla === 'config' ? 'taller_id,clave' : llave; // cada taller tiene su propia configuración
    try {
      if (c.tipo === 'avance') {
        // Cuánto tardó en subir (se registró sin señal): así un avance viejo no regresa una pieza que ya siguió adelante.
        const espera = Math.round((Date.now() - (c.creado || Date.now())) / 1000);
        await restSync('POST', `/${c.tabla}?on_conflict=${unica}`, [espera > 60 ? { ...c.fila, atraso_s: Math.min(espera, 30 * 86400) } : c.fila], 'resolution=ignore-duplicates,return=minimal');
      } else if (c.tipo === 'nuevo') {
        // Folio vacío no se manda: lo pone el servidor, y si el envío se repite no se borra el que ya asignó.
        const { folio, ...resto } = c.fila;
        await restSync('POST', `/${c.tabla}?on_conflict=${unica}`, [folio == null || folio === '' ? resto : c.fila], 'resolution=merge-duplicates,return=minimal');
      } else {
        const { [llave]: id, ...campos } = c.fila;
        const hechas = await restSync('PATCH', `/${c.tabla}?${llave}=eq.${encodeURIComponent(id)}&select=${llave}`, campos, 'return=representation');
        // Ninguna fila cambió: el servidor no dejó (no manda error). Antes se daba por subido.
        if (!hechas?.length) throw Object.assign(new Error('ese registro ya no está disponible para tu usuario'), { rechazo: true });
      }
    } catch (e) {
      if (!e.rechazo) throw e; // sin conexión: se reintenta después, en el mismo orden
      await exigirAcceso(); // si pausaron el taller justo ahora, el cambio se queda en la lista en vez de descartarse
      if (['unidades', 'historial', 'fotos', 'cobros'].includes(c.tabla)) await exigirPiezas();
      // El servidor lo rechazó (p. ej. sin permiso): se quita de la cola, se avisa y se vuelve a bajar la tabla para deshacerlo.
      estadoSync.rechazados.push({ tabla: c.tabla, motivo: e.message, cuando: new Date().toISOString() });
      if (c.tipo !== 'cambio') {
        D[c.tabla].delete(c.fila[llave]);
        await tx([c.tabla], 'readwrite', (t) => { t.objectStore(c.tabla).delete(c.fila[llave]); });
      }
      await metaPoner('cursor:' + c.tabla, 0);
      // Un avance también movió la pieza en este aparato: se vuelve a bajar para que no se vea un estatus que no quedó.
      if (c.tipo === 'avance') await metaPoner('cursor:unidades', 0);
    }
    await tx(['cola'], 'readwrite', (t) => { t.objectStore('cola').delete(c.n); });
    estadoSync.cambios++;
  }
}

let espacioLlenoEn = 0; // última vez que el servidor dijo que ya no caben fotos: se vuelve a intentar a los 10 minutos
// Regresa '' o el motivo si el servidor de fotos está fallando. Una foto nunca se borra del aparato sin haber subido: si el
// servidor la rechaza se guarda con su motivo y se vuelve a intentar cada vez más espaciado (o cuando la persona lo pida).
async function subirFotos() {
  const pendientes = (await leerTodo('imagenes')).filter((i) => i.k.startsWith('pend:'));
  estadoSync.fotosMal = pendientes.filter((p) => p.intentos).length;
  if (!pendientes.length) estadoSync.sinEspacio = '';
  if (Date.now() - espacioLlenoEn < 600_000) return '';
  // La lista de cambios se lee después que las fotos: la pieza se guarda antes, así que si falta por subir aquí aparece.
  const porSubir = new Set((await leerTodo('cola')).filter((c) => c.tabla === 'tickets' || (c.tabla === 'unidades' && c.tipo === 'nuevo')).map((c) => c.fila.id));
  for (const p of pendientes) {
    if (porSubir.has(p.ticket_id || p.unidad_id)) { otraPasada = true; continue; } // primero su pieza o su ticket
    if (p.proximo > Date.now()) continue;
    const form = new FormData();
    if (p.ticket_id) form.append('ticket_id', p.ticket_id); // foto de un ticket de compra
    else { form.append('unidad_id', p.unidad_id); form.append('id', p.id); form.append('etapa', p.etapa || 'avance'); }
    form.append('archivo', new File([p.blob], p.nombre || 'foto.jpg', { type: p.blob.type || 'image/jpeg' }));
    const manda = async (nueva) => conTiempo(`${SB}/functions/v1/fotos`, { method: 'POST', headers: { apikey: LLAVE, Authorization: `Bearer ${await token(nueva)}` }, body: form }, 90_000);
    let r;
    try {
      r = await manda();
      if (r.status === 401) r = await manda(true);
    } catch (e) { if (e.sesionTerminada) throw e; throw new Error('Sin conexión'); }
    if (r.ok) { estadoSync.sinEspacio = ''; if (p.intentos) estadoSync.fotosMal--; await imagenQuitar(p.k); estadoSync.cambios++; continue; }
    const d = await r.json().catch(() => ({}));
    // Espacio de fotos lleno: las fotos se quedan en el teléfono y lo demás sigue sincronizando.
    if (r.status === 507) { espacioLlenoEn = Date.now(); estadoSync.sinEspacio = d.error || 'Se llenó el espacio de fotos del taller.'; return ''; }
    const motivo = d.error || `Error ${r.status}`;
    if (r.status >= 500 || r.status === 401 || r.status === 429) return `No se pudo subir una foto (${String(motivo).replace(/\.$/, '')}). Sigue guardada y se reintenta sola.`;
    if (!p.intentos) { estadoSync.fotosMal++; estadoSync.avisoFoto = motivo; }
    const intentos = (p.intentos || 0) + 1;
    await imagenPoner({ ...p, intentos, motivo, proximo: Date.now() + Math.min(6 * 3600_000, 120_000 * 2 ** intentos) });
  }
  return '';
}
// Fotos que el servidor no aceptó: intentarlas ya, o descartarlas (solo si la persona lo decide).
const fotosConProblema = async () => (await leerTodo('imagenes')).filter((i) => i.k.startsWith('pend:') && i.intentos);
async function reintentarFotos() {
  for (const p of await fotosConProblema()) await imagenPoner({ ...p, proximo: 0 });
  return pedirSync();
}
async function descartarFotos(llaves) {
  for (const k of llaves) {
    await imagenQuitar(k); await imagenQuitar(k.replace('pend:', 'img:'));
    D.fotos.delete(k.slice(5));
  }
  estadoSync.fotosMal = (await fotosConProblema()).length;
  estadoSync.pendientes = await contarPendientes();
  avisarSync();
}

// Unidad eliminada para siempre (por el admin): el servidor ya no tiene sus avances/fotos/factura,
// así que el teléfono también los quita de su copia para no ocupar espacio.
// ajenas = la pieza existe pero ya es de otra persona: si le quedaba una foto por subir, esa no se borra.
async function quitarCopiaDeEliminadas(ids, ajenas = false) {
  if (!ids.length) return;
  const set = new Set(ids);
  if (!ajenas) for (const i of await leerTodo('imagenes')) if (i.k.startsWith('pend:') && set.has(i.unidad_id)) await imagenQuitar(i.k);
  for (const t of ['historial', 'fotos', 'cobros', 'facturas', 'piezas']) {
    const llaves = [...D[t].values()].filter((f) => set.has(f.unidad_id)).map((f) => f[pk(t)]);
    if (!llaves.length) continue;
    await tx([t], 'readwrite', (x) => { for (const k of llaves) x.objectStore(t).delete(k); });
    for (const k of llaves) {
      if (t === 'fotos') await imagenQuitar('img:' + k);
      D[t].delete(k);
    }
  }
}

// La supervisora no puede leer "cobros" (dinero): en su lugar baja "clientes_pieza" (solo nombre, teléfono y correo)
// y se guarda en el mismo lugar, así las pantallas muestran el cliente sin que el teléfono tenga precios.
// Igual con las agencias: a supervisión solo le llega el nombre y la forma del folio.
const SIN_DINERO = { cobros: 'clientes_pieza', agencias: 'agencias_nombres' };
const origenDe = (t) => (typeof yo !== 'undefined' && yo?.rol === 'supervisora' && SIN_DINERO[t]) || t;

// Baja una lista completa de 1000 en 1000 (el servidor nunca manda más de 1000 filas de un jalón).
async function bajarPaginas(ruta, alLlegar) {
  const todo = [];
  for (let desde = 0; ; desde += 1000) {
    const filas = await restSync('GET', `${ruta}&limit=1000&offset=${desde}`);
    if (!sesion) throw new Error('Sin conexión');
    if (filas.length && alLlegar) await alLlegar(filas);
    todo.push(...filas);
    if (filas.length < 1000) return todo;
  }
}
async function bajarCambios() {
  // Piezas que llegan por primera vez (p. ej. recién asignadas a un técnico/a): les falta su historial y sus fotos. La lista se
  // guarda en el aparato: si la señal se corta a la mitad, se completa en la siguiente (antes esas piezas quedaban incompletas).
  const completar = new Set((await metaLeer('por_completar')) || []);
  const yaHabia = Number(await metaLeer('cursor:historial')) > 0 || Number(await metaLeer('cursor:fotos')) > 0;
  for (const t of TABLAS) {
    let cursor = Number(await metaLeer('cursor:' + t)) || 0;
    for (;;) {
      const filas = await restSync('GET', `/${origenDe(t)}?select=*&version=gt.${cursor}&order=version.asc&limit=1000`);
      if (!sesion) throw new Error('Sin conexión'); // se cerró la sesión mientras bajaba: no se vuelve a escribir la copia
      if (!filas.length) break;
      if (t === 'unidades') {
        if (yaHabia) for (const f of filas) if (!f.borrado && !D.unidades.has(f.id)) completar.add(f.id);
        await quitarCopiaDeEliminadas(filas.filter((f) => f.borrado).map((f) => f.id));
      }
      cursor = filas[filas.length - 1].version;
      // Las filas, hasta dónde se bajó y lo que falta completar se guardan juntos: o todo o nada.
      await tx([t, 'meta'], 'readwrite', (x) => {
        const s = x.objectStore(t); for (const f of filas) s.put(f);
        x.objectStore('meta').put({ k: 'cursor:' + t, v: cursor });
        if (t === 'unidades') x.objectStore('meta').put({ k: 'por_completar', v: [...completar] });
      });
      for (const f of filas) D[t].set(f[pk(t)], f);
      estadoSync.cambios += filas.length;
      if (filas.length < 1000) break;
    }
  }
  // Sus avances y fotos son más viejos que el cursor de este celular: se bajan completos.
  while (completar.size) {
    const grupo = [...completar].slice(0, 50);
    for (const t of ['historial', 'fotos']) {
      for (const f of await bajarPaginas(`/${t}?select=*&unidad_id=in.(${grupo.join(',')})&order=id.asc`, async (filas) => {
        await tx([t], 'readwrite', (x) => { const s = x.objectStore(t); for (const f of filas) s.put(f); });
      })) { D[t].set(f[pk(t)], f); estadoSync.cambios++; }
    }
    grupo.forEach((id) => completar.delete(id));
    await metaPoner('por_completar', [...completar]);
  }
  // Artesana: si una pieza se reasignó a otra persona, ya no la ve; se quita de su celular.
  if (typeof yo !== 'undefined' && yo?.rol === 'editor') {
    const visibles = new Set((await bajarPaginas('/unidades?select=id&borrado=eq.false&order=id.asc')).map((f) => f.id));
    const fuera = [...D.unidades.keys()].filter((id) => !visibles.has(id) && !D.unidades.get(id)._pendiente);
    if (fuera.length) {
      await exigirAcceso(); // con el taller en pausa la lista llega vacía: no es que se las hayan quitado
      await exigirPiezas(); // y con «Piezas» apagado, igual
      await quitarCopiaDeEliminadas(fuera, true);
      await tx(['unidades'], 'readwrite', (x) => { for (const id of fuera) x.objectStore('unidades').delete(id); });
      for (const id of fuera) D.unidades.delete(id);
      estadoSync.cambios += fuera.length;
    }
  }
  for (const c of await leerTodo('cola')) aplicarEnMemoria(c.tabla, c.fila); // lo que no subió se sigue viendo
  await mostrarFotosPendientes();
}

// Al volver la señal o regresar a la app, una sincronización que lleve rato en curso casi seguro quedó colgada: se reinicia.
const colgada = () => enCurso && Date.now() - inicioSync > 8_000;
window.addEventListener('online', () => { estadoSync.enLinea = true; avisarSync(); colgada() ? reiniciarSync() : sincronizar(); });
window.addEventListener('offline', () => { estadoSync.enLinea = false; avisarSync(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) colgada() ? reiniciarSync() : sincronizar(); });
setInterval(() => { if (!document.hidden) sincronizar(); }, 60_000);

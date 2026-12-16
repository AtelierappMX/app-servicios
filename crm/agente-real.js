// Lo que la app necesita del asistente: el editor del diagrama y las llamadas a la función «agente», que es la que
// contesta, manda seguimientos y habla con WhatsApp desde el servidor.
'use strict';

const lista = (k) => conf(k).split(',').map((x) => x.trim()).filter(Boolean);
CRM.operacion = { puede: () => yo?.rol === 'admin' }; // el editor pregunta quién puede cambiar el diagrama

// ---------- diagrama ----------
let guardandoFlujo = Promise.resolve();
function guardar() { // lo llama el editor después de cada cambio
  const f = structuredClone(D.flujo);
  guardandoFlujo = guardandoFlujo.then(async () => {
    const hay = new Set((await rest('flujo_versiones?select=n&borrado=eq.false')).map((x) => x.n));
    const borrador = { flujo: f.borrador, posiciones: f.posiciones || null };
    if (hay.has(0)) await cambia('flujo_versiones', 'n=eq.0', { flujo: borrador }); else await alta('flujo_versiones', { n: 0, flujo: borrador });
    for (const v of f.versiones) if (!hay.has(v.n)) await alta('flujo_versiones', { n: v.n, flujo: { flujo: v.flujo, quien: v.quien, restauro: v.restauro }, publicada: false });
    await rest(`flujo_versiones?publicada=eq.true&n=neq.${f.publicado}`, { metodo: 'PATCH', cuerpo: { publicada: false } });
    await cambia('flujo_versiones', `n=eq.${f.publicado}`, { publicada: true });
    D.flujoFilas = await rest('flujo_versiones?select=*&borrado=eq.false&order=n');
  }).catch((e) => avisar('No se guardó el diagrama: ' + e.message, true));
}
const listo = () => { guardar(); pintar(); };

// Lo que el editor espera encontrar en D.
function prepararMotor() {
  D.ajustes = CRM.puente.ajustes(D.config); D.negocio = conf('nombre_taller', 'el negocio'); D.rol = yo.rol === 'admin' ? 'Administrador' : yo.rol;
  D.catalogo = D.catalogo.map((s) => ({ ...s, desde: Number(s.desde), claves: CRM.reglas.clavesDe(s.sinonimos.length ? s.sinonimos : [s.nombre]) }));
  D.flujo = CRM.puente.flujo(D.flujoFilas);
}

// ---------- función del servidor ----------
async function funcionAgente(cuerpo, consulta = '') {
  const t = await token(), form = cuerpo instanceof FormData;
  const r = await fetch(`${SB}/functions/v1/agente${consulta}`, {
    method: cuerpo ? 'POST' : 'GET',
    headers: { apikey: LLAVE, Authorization: `Bearer ${t}`, ...(cuerpo && !form ? { 'Content-Type': 'application/json' } : {}) },
    body: !cuerpo ? undefined : form ? cuerpo : JSON.stringify(cuerpo),
    signal: AbortSignal.timeout(45_000), // nunca se queda esperando para siempre
  }).catch(() => { throw new Error('El servidor tardó demasiado o no hay conexión. Intente de nuevo.'); });
  if (!r.ok) throw Object.assign(new Error((await r.json().catch(() => ({}))).error || `El asistente no respondió (${r.status}).`), { status: r.status });
  return consulta ? r.blob() : r.json();
}

// Reduce la foto antes de subirla (las del teléfono pesan mucho).
async function achica(archivo) {
  const img = await createImageBitmap(archivo).catch(() => null);
  if (!img) throw new Error('No se pudo leer la foto. Usa JPG o PNG.');
  const k = Math.min(1, 1600 / Math.max(img.width, img.height)), lienzo = document.createElement('canvas');
  lienzo.width = Math.round(img.width * k); lienzo.height = Math.round(img.height * k);
  lienzo.getContext('2d').drawImage(img, 0, 0, lienzo.width, lienzo.height);
  return new Promise((ok) => lienzo.toBlob(ok, 'image/jpeg', 0.82));
}
async function subirFoto(cliente, de, archivo) {
  const f = new FormData();
  f.append('cliente_id', cliente); f.append('de', de); f.append('archivo', await achica(archivo), 'foto.jpg');
  return funcionAgente(f);
}

// Las fotos son privadas: se piden con la sesión y se muestran desde la memoria del teléfono.
const fotosVistas = new Map();
function pintarFotos() {
  for (const img of document.querySelectorAll('img[data-foto-chat]:not([src])')) {
    const id = img.dataset.fotoChat;
    if (!fotosVistas.has(id)) fotosVistas.set(id, funcionAgente(null, `?foto=${id}`).then((b) => URL.createObjectURL(b)));
    fotosVistas.get(id).then((u) => { img.src = u; }, () => { fotosVistas.delete(id); img.alt = 'No se pudo cargar la foto'; });
  }
}
new MutationObserver(pintarFotos).observe(document.documentElement, { childList: true, subtree: true });

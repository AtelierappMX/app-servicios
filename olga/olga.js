// Página de Olga Haeberli: catálogo y chat con el asistente.
// En atelierapp.com.mx el chat habla con la función chat-web de Supabase; en cualquier otro lugar (vista previa) contesta
// con respuestas de ejemplo y no guarda nada. Todo lo que llega del servidor se pone con textContent: nunca como HTML.
(() => {
  'use strict';
  const AJUSTES = {
    servidor: 'https://hlfaiircafqhfzxzyozu.supabase.co/functions/v1/chat-web',
    dominiosReales: ['atelierapp.com.mx'],
    saludo: 'Hola, gracias por escribir a Olga Haeberli. ¿Qué pieza quieres restaurar? Si tienes una foto, me ayuda mucho para darte el precio.',
  };
  const real = AJUSTES.dominiosReales.some((d) => location.hostname === d || location.hostname.endsWith('.' + d));
  const $ = (id) => document.getElementById(id);
  const CATS = { todas: 'Todo', bolsas: 'Bolsas', alta_gama: 'Alta gama', calzado: 'Calzado', otra: 'Otros' };
  const pesos = (n) => '$' + Number(n).toLocaleString('es-MX', { maximumFractionDigits: 0 });
  const sinAcentos = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const hacer = (etiqueta, clase, texto, atributos = {}) => {
    const e = document.createElement(etiqueta);
    if (clase) e.className = clase;
    if (texto !== undefined) e.textContent = texto;
    for (const [k, v] of Object.entries(atributos)) e.setAttribute(k, v);
    return e;
  };

  // Catálogo de respaldo (copia del 18 dic). En la página real se reemplaza con el del CRM.
  let catalogo = [
    ['Limpieza profunda de bolsa', 450, 'bolsas'], ['Reparación de forro y costuras', 450, 'bolsas'], ['Reparación de herrajes', 400, 'bolsas'],
    ['Reparación de esquinas', 500, 'bolsas'], ['Cambio de cierre', 550, 'bolsas'], ['Spa de bolsa (limpieza y retoque de color)', 650, 'bolsas'],
    ['Cambio de asas', 700, 'bolsas'], ['Restauración de color de bolsa', 900, 'bolsas'], ['Baño de color completo', 1200, 'bolsas'],
    ['Reparación de cadena y herrajes de lujo', 800, 'alta_gama'], ['Restauración de bolsa de alta gama', 1500, 'alta_gama'], ['Mantenimiento de piel exótica', 1800, 'alta_gama'],
    ['Cambio de tapas de tacón', 250, 'calzado'], ['Limpieza de tenis', 300, 'calzado'], ['Costura de calzado', 350, 'calzado'],
    ['Spa de calzado (limpieza y retoque de color)', 400, 'calzado'], ['Cambio de suela', 600, 'calzado'], ['Restauración de color de calzado de piel', 700, 'calzado'],
  ].map(([nombre, desde, categoria]) => ({ nombre, desde, categoria }));
  let filtro = 'todas';

  function pintarCatalogo() {
    const f = $('filtros'), l = $('servicios-lista');
    f.replaceChildren(...['todas', ...new Set(catalogo.map((s) => s.categoria))].map((c) => {
      const b = hacer('button', 'chip', CATS[c] || String(c), { type: 'button', 'aria-pressed': String(c === filtro) });
      b.addEventListener('click', () => { filtro = c; pintarCatalogo(); });
      return b;
    }));
    l.replaceChildren(...catalogo.filter((s) => filtro === 'todas' || s.categoria === filtro).sort((a, b) => a.desde - b.desde).map((s) => {
      const d = hacer('div', 'serv');
      const b = hacer('button', '', 'Cotizar este servicio', { type: 'button' });
      b.addEventListener('click', () => { abrir(); enviar('Hola, me interesa: ' + s.nombre); });
      d.append(hacer('span', '', CATS[s.categoria] || ''), hacer('b', '', s.nombre), hacer('div', 'precio', 'desde ' + pesos(s.desde)), b);
      return d;
    }));
  }
  $('anio').textContent = new Date().getFullYear();

  // ── Chat ─────────────────────────────────────────────────────────────
  const lista = $('lista');
  const vistos = new Set();
  let token = '', propios = [], desde = '', ultimoUso = Date.now(), sondeo = null, enviados = 0, datosPedidos = false, iniciado = false;
  try { token = localStorage.getItem('atelier_chat_token') || ''; } catch { /* sin almacenamiento */ }
  if (!/^[0-9a-f]{64}$/.test(token)) {
    token = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
    try { localStorage.setItem('atelier_chat_token', token); } catch { /* sin almacenamiento */ }
  }
  try { datosPedidos = localStorage.getItem('atelier_chat_datos') === '1'; } catch { /* nada */ }

  function burbuja(de, texto, id) {
    if (id && vistos.has(id)) return;
    if (id) vistos.add(id);
    const d = hacer('div', 'm ' + (de === 'cliente' ? 'yo' : de === 'persona' ? 'persona' : 'ia'));
    if (de === 'persona') d.append(hacer('small', '', 'Del equipo'));
    d.append(document.createTextNode(String(texto)));
    lista.append(d);
    lista.scrollTop = lista.scrollHeight;
  }
  function escribiendo(si) {
    let e = lista.querySelector('.escribiendo');
    if (si && !e) { e = hacer('div', 'escribiendo', 'Escribiendo…'); lista.append(e); lista.scrollTop = lista.scrollHeight; }
    if (!si && e) e.remove();
  }
  const RAPIDAS = ['¿Cuánto cuesta limpiar una bolsa?', '¿Cambian asas?', '¿Qué horario tienen?', '¿Cuánto tardan?'];
  $('rapidas').replaceChildren(...RAPIDAS.map((t) => { const b = hacer('button', 'chip', t, { type: 'button' }); b.addEventListener('click', () => enviar(t)); return b; }));

  async function llamar(accion, extra = {}) {
    const corte = new AbortController(), reloj = setTimeout(() => corte.abort(), 45000);
    try {
      const r = await fetch(AJUSTES.servidor, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accion, token, ...extra }), signal: corte.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(typeof j.error === 'string' ? j.error : 'No se pudo enviar. Intenta de nuevo.');
      return j;
    } catch (e) {
      throw new Error(e.name === 'AbortError' ? 'Tardó demasiado. Intenta de nuevo.' : e.message || 'Sin conexión. Intenta de nuevo.');
    } finally { clearTimeout(reloj); }
  }
  function recibir(mensajes) {
    for (const m of Array.isArray(mensajes) ? mensajes : []) {
      if (typeof m?.texto !== 'string' || typeof m?.id !== 'string') continue;
      if (typeof m.creado_en === 'string' && m.creado_en > desde) desde = m.creado_en;
      const i = m.de === 'cliente' ? propios.indexOf(m.texto) : -1;
      if (i >= 0) { propios.splice(i, 1); vistos.add(m.id); continue; } // ya se pintó al enviarlo
      burbuja(m.de, m.texto, m.id);
    }
  }
  async function leer() { try { recibir((await llamar('leer', { desde })).mensajes); } catch { /* se intenta en el siguiente turno */ } }
  function programar() {
    clearTimeout(sondeo);
    if (!real || Date.now() - ultimoUso > 15 * 60e3) return; // deja de preguntar tras 15 minutos sin uso
    const abierto = $('panel').classList.contains('abierto');
    sondeo = setTimeout(async () => { if (!document.hidden) await leer(); programar(); }, abierto ? 4000 : 20000);
  }

  // Respuestas de ejemplo para la vista previa (no es el asistente real).
  function ejemplo(texto) {
    const t = sinAcentos(texto), por = (re) => catalogo.find((x) => re.test(sinAcentos(x.nombre)));
    const s = catalogo.find((x) => t.includes(sinAcentos(x.nombre).split(' ').slice(0, 2).join(' ')))
      || (/asa/.test(t) && por(/asas/)) || (/cierre/.test(t) && por(/cierre/)) || (/tenis/.test(t) && por(/tenis/)) || (/suela/.test(t) && por(/suela/))
      || (/limpi/.test(t) && por(/limpieza profunda/)) || (/color/.test(t) && por(/restauracion de color de bolsa/));
    if (s) return `${s.nombre} es desde ${pesos(s.desde)}. Para darte el precio final, ¿me mandas una foto de la pieza y me dices de qué marca y modelo es?`;
    if (/horario|abren|cierran/.test(t)) return 'Te paso el horario del taller y, si quieres, te aparto un día para traer tu pieza. ¿Qué día te queda mejor?';
    if (/tard|cuando|listo|dias/.test(t)) return 'Depende del trabajo. Con una foto te digo el tiempo aproximado de entrega.';
    if (/precio|cuanto|costo/.test(t)) return '¿Qué pieza es y qué le quieres arreglar? Así te digo el precio desde.';
    return 'Gracias. ¿Me cuentas qué pieza es, de qué marca, y qué le quieres arreglar?';
  }

  let enCurso = false;
  async function enviar(texto) {
    texto = String(texto || '').replace(/\s+/g, ' ').trim().slice(0, 1000);
    if (!texto || $('sitio').value || enCurso) return;
    enCurso = true;
    $('rapidas').hidden = true; // las sugerencias solo sirven para empezar
    ultimoUso = Date.now();
    burbuja('cliente', texto);
    if (real) propios.push(texto);
    $('texto').value = '';
    escribiendo(true);
    try {
      if (real) recibir((await llamar('enviar', { texto, desde })).mensajes);
      else { await new Promise((r) => setTimeout(r, 700)); burbuja('ia', ejemplo(texto)); }
    } catch (e) {
      const i = propios.lastIndexOf(texto); if (i >= 0) propios.splice(i, 1);
      burbuja('ia', e.message);
    } finally { escribiendo(false); enCurso = false; }
    if (++enviados === 2 && !datosPedidos) $('datos').classList.add('ver');
    programar();
  }
  $('env').addEventListener('submit', (e) => { e.preventDefault(); enviar($('texto').value); });
  $('texto').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); enviar($('texto').value); } });

  function cerrarDatos() { $('datos').classList.remove('ver'); datosPedidos = true; try { localStorage.setItem('atelier_chat_datos', '1'); } catch { /* nada */ } }
  $('d-no').addEventListener('click', cerrarDatos);
  $('datos').addEventListener('submit', async (e) => {
    e.preventDefault();
    const nombre = $('d-nombre').value.trim(), telefono = $('d-tel').value.replace(/\D/g, '').slice(-10), acepta = $('d-acepta').checked;
    if (telefono && telefono.length !== 10) { $('d-tel').focus(); return; }
    try { if (real && (nombre || telefono)) await llamar('datos', { nombre, telefono, acepta }); } catch { /* no detiene el chat */ }
    cerrarDatos();
    burbuja('ia', nombre ? `Gracias, ${nombre.split(' ')[0]}. Ya quedaron tus datos.` : 'Gracias, ya quedaron tus datos.');
  });

  async function abrir() {
    $('panel').classList.add('abierto');
    $('burbuja').hidden = true;
    ultimoUso = Date.now();
    if (!iniciado) {
      iniciado = true;
      burbuja('ia', AJUSTES.saludo);
      if (real) { try { recibir((await llamar('leer', {})).mensajes); } catch { /* primera vez */ } }
    }
    programar();
    setTimeout(() => $('texto').focus(), 50);
  }
  document.querySelectorAll('[data-abrir]').forEach((b) => b.addEventListener('click', abrir));
  $('cerrar').addEventListener('click', () => { $('panel').classList.remove('abierto'); $('burbuja').hidden = false; programar(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('panel').classList.contains('abierto')) $('cerrar').click(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && iniciado) { ultimoUso = Date.now(); leer(); programar(); } });

  if (!real) { $('aviso-modo').hidden = false; $('aviso-modo').textContent = 'Vista previa: respuestas de ejemplo, no se guarda nada en el CRM.'; $('nota-catalogo').textContent = 'Precios copiados del CRM el 18 de diciembre.'; }
  pintarCatalogo();
  if (real) llamar('catalogo').then((j) => {
    if (Array.isArray(j.catalogo) && j.catalogo.length) { catalogo = j.catalogo.map((s) => ({ nombre: String(s.nombre), desde: Number(s.desde) || 0, categoria: String(s.categoria) })); pintarCatalogo(); }
    if (typeof j.negocio === 'string' && j.negocio) $('nombreNegocio').textContent = j.negocio;
  }).catch(() => {});
})();

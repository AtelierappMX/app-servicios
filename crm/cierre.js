// Resumen diario, búsqueda global, bitácora del asistente y conocimiento aprobado (con las dudas por aprobar).
'use strict';

const FUENTES = { diagrama: 'Diagrama', reglas: 'Reglas', conocimiento: 'Conocimiento aprobado', gemini: 'IA (Gemini)', seguimiento: 'Seguimiento' };
const diaDe = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const usd = (n) => 'US$' + Number(n || 0).toFixed(Number(n) && n < 0.1 ? 4 : 2);
const gastoIA = (cliente) => D.iaUso.filter((u) => !cliente || u.cliente_id === cliente).reduce((s, u) => s + Number(u.costo_usd), 0);
const renglon = (a, b) => `<div class="opcion"><span>${esc(a)}</span><span><b>${esc(b)}</b></span></div>`;
const nombreDe = (id) => cliente(id)?.nombre || 'Cliente';

// ---------- resumen diario ----------
let diaResumen = hoy();
function datosResumen(dia) {
  const es = (t) => t && diaDe(t) === dia, msj = D.mensajes.filter((m) => es(m.creado_en));
  const entregas = D.unidades.filter((u) => u.fecha_promesa && !['entregada', 'por_recibir'].includes(estatusDe(u)?.tipo));
  return [
    ['Clientes nuevos', D.clientes.filter((c) => es(c.creado_en)).length],
    ['Mensajes de clientes', msj.filter((m) => m.de === 'cliente').length],
    ['Contestados por el asistente', msj.filter((m) => m.de === 'ia').length],
    ['Contestados por el equipo', msj.filter((m) => m.de === 'persona').length],
    ['Pasados a una persona', D.bitacora.filter((l) => es(l.creado_en) && l.accion === 'Pasó a una persona').length],
    ['Conversaciones esperando persona', D.clientes.filter((c) => c.con_persona).length],
    ['Dudas por aprobar', D.dudas.filter((d) => d.estado === 'pendiente').length],
    ['Cotizaciones enviadas', D.cotizaciones.filter((q) => es(q.creado_en)).length],
    ['Cobrado ese día', dinero(D.pagos.filter((p) => String(p.fecha).slice(0, 10) === dia).reduce((s, p) => s + Number(p.monto), 0))],
    ['Entregas para ese día', entregas.filter((u) => u.fecha_promesa.slice(0, 10) === dia).length],
    ['Entregas vencidas', entregas.filter((u) => u.fecha_promesa.slice(0, 10) < dia).length],
    ['Tareas pendientes', D.actividades.filter((a) => a.tipo !== 'aviso' && !a.hecha && (!a.vence || a.vence <= dia)).length],
    ['Gasto de IA del mes', `${usd(gastoIA())} de ${usd(conf('crm_ia_tope_usd', '5'))}`],
  ];
}
function resumenVista() {
  return `<h1>Resumen del día</h1><label>Día<input type="date" id="dia-resumen" value="${diaResumen}" max="${hoy()}"></label>
    <section class="panel">${datosResumen(diaResumen).map(([a, b]) => renglon(a, b)).join('')}</section>
    <p><button type="button" class="boton" data-cierre="copiar-resumen">Copiar resumen</button></p>`;
}

// ---------- búsqueda global ----------
let buscado = '', hallados = null;
async function buscarTodo(q) {
  const n = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''), b = n(q), hay = (...x) => x.some((v) => n(v).includes(b));
  const seguro = q.replace(/[^\p{L}\p{N} ]/gu, ' ').trim();
  const msj = seguro ? await rest(`mensajes?select=id,cliente_id,texto,de,creado_en&borrado=eq.false&texto=ilike.*${encodeURIComponent(seguro)}*&order=creado_en.desc&limit=20`) : [];
  return [
    ['Clientes', D.clientes.filter((c) => hay(c.nombre, c.telefono, (c.etiquetas || []).join(' '), c.notas)).map((c) => [c.id, c.nombre, c.telefono || 'Sin teléfono'])],
    ['Piezas y folios', D.unidades.filter((u) => hay(u.folio, nombrePieza(u), u.trabajo)).map((u) => [u.cliente_id, `Folio ${u.folio}`, `${nombrePieza(u)} (${estatusDe(u)?.nombre || ''})`])],
    ['Tratos', D.oportunidades.filter((o) => hay(o.pieza)).map((o) => [o.cliente_id, nombreDe(o.cliente_id), o.pieza])],
    ['Mensajes', msj.map((m) => [m.cliente_id, nombreDe(m.cliente_id), m.texto.slice(0, 90)])],
    ['Conocimiento', D.conocimiento.filter((k) => hay(k.pregunta, k.respuesta)).map((k) => [null, k.pregunta, k.respuesta.slice(0, 90)])],
  ].filter(([, l]) => l.length);
}
function buscarVista() {
  return `<h1>Buscar</h1><form data-f="buscar" class="escribir"><input name="q" type="search" value="${esc(buscado)}" placeholder="Nombre, teléfono, folio, pieza o palabra" minlength="2" required><button class="boton primario">Buscar</button></form>
    ${hallados === null ? '' : hallados.length ? hallados.map(([t, l]) => `<section class="panel separa"><h2>${t} (${l.length})</h2>${l.slice(0, 20).map(([id, a, b]) => {
    const dentro = `<span><b>${esc(a)}</b><br><span class="tenue chica">${esc(b)}</span></span>`;
    return id ? `<a class="opcion" href="#/cliente/${id}">${dentro}</a>` : `<a class="opcion" href="#/conocimiento">${dentro}</a>`;
  }).join('')}</section>`).join('') : '<p class="tenue">Sin resultados.</p>'}`;
}

// ---------- bitácora del asistente ----------
let filtroFuente = '';
function bitacoraVista() {
  const l = D.bitacora.filter((x) => !filtroFuente || x.fuente === filtroFuente);
  return `<h1>Bitácora del asistente</h1><p class="tenue">Qué hizo, con qué fuente y cuándo (últimos 200 movimientos).</p>
    <label>Fuente<select id="fuente-bitacora"><option value="">Todas</option>${Object.entries(FUENTES).map(([k, t]) => `<option value="${k}" ${filtroFuente === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <section class="panel">${l.map((x) => `<a class="opcion" href="#/cliente/${x.cliente_id}"><span><b>${esc(x.accion)}</b> <span class="tenue chica">${esc(nombreDe(x.cliente_id))}</span><br><span class="chica">${esc(x.detalle || '')}</span></span><span class="chica">${esc(FUENTES[x.fuente] || x.fuente)}<br>${cuando(x.creado_en)}</span></a>`).join('') || '<p class="tenue">Todavía no hay movimientos.</p>'}</section>`;
}

// ---------- conocimiento y dudas ----------
let estadoIA = null;
function conocimientoVista() {
  if (!estadoIA) funcionAgente({ accion: 'estado' }).then((e) => { estadoIA = e; pintar(); }, () => { estadoIA = { fallo: true }; });
  const puede = vende(), pend = D.dudas.filter((d) => d.estado === 'pendiente'), tope = Number(conf('crm_ia_tope_usd', '5')), gasto = gastoIA();
  const ia = !estadoIA ? 'Revisando…' : estadoIA.fallo ? 'No comprobado' : !estadoIA.ia ? 'IA no conectada: sigue el diagrama y, lo que no sepa, una persona' : conf('crm_ia_activa') === 'no' ? 'IA apagada' : gasto >= tope ? 'IA apagada: llegó al tope del mes' : `IA conectada (${estadoIA.modelo})`;
  return `<h1>Conocimiento</h1><p class="tenue">El asistente contesta primero con el diagrama y con lo aprobado aquí. La IA solo entra en dudas libres, y lo que responda queda pendiente de tu aprobación.</p>
    <section class="panel"><h2>Respaldo con IA</h2><p><b>${esc(ia)}</b></p>
      <p class="${gasto >= tope * 0.8 ? 'alerta' : 'chica'}">Gasto estimado del mes: ${usd(gasto)} de ${usd(tope)}${gasto >= tope * 0.8 ? ' (80% o más)' : ''}</p>
      ${yo.rol === 'admin' ? `<form data-f="ia"><label class="check"><input type="checkbox" name="activa" ${conf('crm_ia_activa') !== 'no' ? 'checked' : ''}> Usar la IA como respaldo</label><label>Tope al mes (US$)<input type="number" name="tope" min="0" step="0.5" value="${tope}" required></label><button class="boton">Guardar</button></form>
      <details><summary>Cómo conectar la llave (una sola vez)</summary><p class="chica">1. En aistudio.google.com crea una llave nueva solo para este negocio, en un proyecto con facturación activa (en el nivel gratis Google usa los textos para mejorar sus productos).<br>2. En Supabase → Edge Functions → Secrets, agrega <b>GEMINI_API_KEY</b> y pega la llave.<br>Nunca la escribas en esta app ni en un chat.</p></details>` : ''}</section>
    <section class="panel separa"><h2>Dudas sin respuesta (${pend.length})</h2>${pend.map((d) => `<form data-f="duda" data-id="${d.id}" class="panel separa"><p class="tenue chica">${esc(nombreDe(d.cliente_id))}, ${cuando(d.creado_en)}. ${esc(d.motivo || '')}</p>
      <label>Pregunta<input name="pregunta" value="${esc(d.pregunta)}" required ${puede ? '' : 'disabled'}></label><label>Respuesta aprobada<textarea name="respuesta" rows="3" required ${puede ? '' : 'disabled'}>${esc(d.propuesta || '')}</textarea></label>
      ${puede ? `<div class="fila"><button class="boton primario">Aprobar y guardar</button><button type="button" class="boton" data-cierre="descartar" data-id="${d.id}">Descartar</button></div>` : ''}</form>`).join('') || '<p class="tenue">No hay dudas pendientes.</p>'}</section>
    <section class="panel separa"><h2>Conocimiento aprobado (${D.conocimiento.length})</h2>${D.conocimiento.map((k) => puede ? `<form data-f="saber" data-id="${k.id}" class="panel separa"><label>Pregunta<input name="pregunta" value="${esc(k.pregunta)}" required></label><label>Respuesta<textarea name="respuesta" rows="2" required>${esc(k.respuesta)}</textarea></label><label class="check"><input type="checkbox" name="activo" ${k.activo ? 'checked' : ''}> En uso</label><button class="boton">Guardar</button></form>` : `<div class="opcion"><span><b>${esc(k.pregunta)}</b><br>${esc(k.respuesta)}</span></div>`).join('') || '<p class="tenue">Todavía no hay nada aprobado.</p>'}
      ${puede ? '<form data-f="saber" class="panel separa"><h2>Agregar</h2><label>Pregunta<input name="pregunta" required></label><label>Respuesta<textarea name="respuesta" rows="2" required></textarea></label><button class="boton primario">Agregar</button></form>' : ''}</section>`;
}

document.addEventListener('submit', (ev) => {
  const f = ev.target, tipo = f.dataset.f, v = Object.fromEntries(new FormData(f)), b = f.querySelector('button');
  if (tipo === 'buscar') { ev.preventDefault(); buscado = v.q.trim(); return buscarTodo(buscado).then((r) => { hallados = r; pintar(); }, (e) => avisar(e.message, true)); }
  if (tipo === 'ia') return hacer(async () => { await cambia('config', 'clave=eq.crm_ia_activa', { valor: v.activa ? 'si' : 'no' }); await cambia('config', 'clave=eq.crm_ia_tope_usd', { valor: String(Math.max(0, Number(v.tope) || 0)) }); }, 'Guardado.', b);
  if (tipo === 'saber') {
    const fila = { pregunta: v.pregunta.trim(), respuesta: v.respuesta.trim() };
    return hacer(() => (f.dataset.id ? cambia('crm_conocimiento', `id=eq.${f.dataset.id}`, { ...fila, activo: !!v.activo }) : alta('crm_conocimiento', fila)), 'Conocimiento guardado.', b);
  }
  if (tipo === 'duda') return hacer(async () => {
    await alta('crm_conocimiento', { pregunta: v.pregunta.trim(), respuesta: v.respuesta.trim() });
    await cambia('crm_dudas', `id=eq.${f.dataset.id}`, { estado: 'aprobada', resuelta_en: new Date().toISOString(), resuelta_por: yo.id });
  }, 'Aprobada: el asistente ya puede usarla.', b);
});
document.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-cierre]');
  if (!b) return;
  if (b.dataset.cierre === 'descartar') return hacer(() => cambia('crm_dudas', `id=eq.${b.dataset.id}`, { estado: 'descartada', resuelta_en: new Date().toISOString(), resuelta_por: yo.id }), 'Descartada.', b);
  navigator.clipboard.writeText(`Resumen ${fecha(diaResumen)}\n` + datosResumen(diaResumen).map(([a, c]) => `${a}: ${c}`).join('\n')).then(() => avisar('Resumen copiado.'), () => avisar('No se pudo copiar.', true));
});
document.addEventListener('change', (ev) => {
  if (ev.target.id === 'dia-resumen') { diaResumen = ev.target.value || hoy(); pintar(); }
  if (ev.target.id === 'fuente-bitacora') { filtroFuente = ev.target.value; pintar(); }
});

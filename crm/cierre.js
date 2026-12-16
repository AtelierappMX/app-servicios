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
let estadoIA = null, importacion = null;
const CATS_SABER = [['materiales', 'Materiales'], ['procesos', 'Procesos'], ['cuidados', 'Cuidados'], ['tiempos', 'Tiempos'], ['no_hacemos', 'Lo que no hacemos'], ['envios', 'Envíos'], ['pagos', 'Pagos'], ['otra', 'Otra']];
const PRIORIDADES = [[2, 'Alta (primero)'], [1, 'Normal'], [0, 'Baja']];
const nombreCat = (k) => CATS_SABER.find(([x]) => x === k)?.[1] || 'Otra';
const catDe = (t) => CATS_SABER.find(([k, n]) => CRM.reglas.sinAcentos(t).replace(/[^a-z ]/g, '').trim() === CRM.reglas.sinAcentos(n).replace(/[^a-z ]/g, '') || k === CRM.reglas.sinAcentos(t).trim().replace(/ /g, '_'))?.[0] || 'otra';
const ordenSaber = (l) => l.slice().sort((a, b) => (b.prioridad ?? 1) - (a.prioridad ?? 1) || String(b.creado_en).localeCompare(String(a.creado_en)));
const PLANTILLA = ['Categoría\tPregunta\tRespuesta\tPalabras clave (con comas)', ...CATS_SABER.map(([, n]) => `${n}\t(escriba la pregunta tal como la hace quien le escribe)\t(escriba la respuesta con trato de usted)\t(palabras con que la pide)`)].join('\n');
function filasDeTexto(texto) {
  const sep = texto.includes('\t') ? '\t' : texto.includes('|') ? '|' : ';';
  return texto.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => l.split(sep).map((x) => x.trim())).filter((c) => !/^categor/i.test(c[0] || ''))
    .map(([categoria = '', pregunta = '', respuesta = '', palabras = '']) => ({ categoria: catDe(categoria), pregunta, respuesta, palabras: palabras.split(',').map((w) => w.trim().toLowerCase()).filter(Boolean) }));
}
function revisarFila(f) {
  const avisos = [], graves = [];
  if (!f.pregunta || /^\(escriba/i.test(f.pregunta) || !f.respuesta || /^\(escriba/i.test(f.respuesta)) graves.push('sin completar');
  if (D.conocimiento.some((k) => CRM.reglas.sinAcentos(k.pregunta) === CRM.reglas.sinAcentos(f.pregunta))) graves.push('ya existe');
  avisos.push(...CRM.ia.avisosConocimiento(f.respuesta));
  return { avisos, graves };
}
function conocimientoVista() {
  if (!estadoIA) funcionAgente({ accion: 'estado' }).then((e) => { estadoIA = e; pintar(); }, () => { estadoIA = { fallo: true }; });
  const puede = vende(), pend = D.dudas.filter((d) => d.estado === 'pendiente'), tope = Number(conf('crm_ia_tope_usd', '5')), gasto = gastoIA();
  const ia = !estadoIA ? 'Revisando…' : estadoIA.fallo ? 'No comprobado' : !estadoIA.ia ? 'IA no conectada: sigue el diagrama y, lo que no sepa, una persona' : conf('crm_ia_activa') === 'no' ? 'IA apagada' : gasto >= tope ? 'IA apagada: llegó al tope del mes' : `IA conectada (${estadoIA.modelo})`;
  const todas = ordenSaber(D.conocimiento), activas = todas.filter((k) => k.activo), apagadas = todas.length - activas.length;
  const campos = (k) => `<label>Pregunta<input name="pregunta" value="${esc(k?.pregunta || '')}" required></label><label>Respuesta<textarea name="respuesta" rows="3" required>${esc(k?.respuesta || '')}</textarea></label>
    <label>También se dice / palabras clave (con comas)<input name="palabras" value="${esc((k?.palabras || []).join(', '))}" placeholder="ej. gamuza, ante"></label>
    <div class="fila"><label>Categoría<select name="categoria">${CATS_SABER.map(([x, n]) => `<option value="${x}" ${(k?.categoria || 'otra') === x ? 'selected' : ''}>${n}</option>`).join('')}</select></label><label>Prioridad<select name="prioridad">${PRIORIDADES.map(([x, n]) => `<option value="${x}" ${(k?.prioridad ?? 1) === x ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>`;
  const cargada = importacion && `<section class="panel separa"><h2>Vista previa (${importacion.length})</h2><p class="tenue chica">Revise antes de guardar. En rojo, lo que no se guardará; en amarillo, lo que conviene corregir.</p>
    ${importacion.map((f) => { const r = revisarFila(f); return `<div class="opcion"><span><b>${esc(nombreCat(f.categoria))}</b> · ${esc(f.pregunta || '(sin pregunta)')}<br><span class="chica">${esc(f.respuesta.slice(0, 140))}</span>${r.graves.length ? `<br><span class="no chica">No se guardará: ${r.graves.join(', ')}</span>` : ''}${r.avisos.length ? `<br><span class="med chica">Cuidado: ${r.avisos.join('; ')}</span>` : ''}</span></div>`; }).join('')}
    <div class="fila"><button type="button" class="boton primario" data-cierre="guardar-limpias">Guardar las que no tienen aviso</button><button type="button" class="boton" data-cierre="guardar-todas">Guardar todas las válidas</button><button type="button" class="boton" data-cierre="cancelar-import">Cancelar</button></div></section>`;
  return `<h1>Conocimiento</h1><p class="tenue">El asistente contesta primero con el diagrama y con lo aprobado aquí. La IA solo entra en dudas libres, y lo que responda queda pendiente de tu aprobación.</p>
    <section class="panel"><h2>Respaldo con IA</h2><p><b>${esc(ia)}</b></p>
      <p class="${gasto >= tope * 0.8 ? 'alerta' : 'chica'}">Gasto estimado del mes: ${usd(gasto)} de ${usd(tope)}${gasto >= tope * 0.8 ? ' (80% o más)' : ''}</p>
      ${yo.rol === 'admin' ? `<form data-f="ia"><label class="check"><input type="checkbox" name="activa" ${conf('crm_ia_activa') !== 'no' ? 'checked' : ''}> Usar la IA como respaldo</label><label>Tope al mes (US$)<input type="number" name="tope" min="0" step="0.5" value="${tope}" required></label><button class="boton">Guardar</button></form>
      <details><summary>Cómo conectar la llave (una sola vez)</summary><p class="chica">1. En aistudio.google.com crea una llave nueva solo para este negocio.<br>2. En Supabase → Edge Functions → Secrets, agrega <b>GEMINI_API_KEY</b> y pega la llave.<br>Nunca la escribas en esta app ni en un chat.</p></details>` : ''}</section>
    <section class="panel separa"><h2>Dudas sin respuesta (${pend.length})</h2>${pend.map((d) => `<form data-f="duda" data-id="${d.id}" class="panel separa"><p class="tenue chica">${esc(nombreDe(d.cliente_id))}, ${cuando(d.creado_en)}. ${esc(d.motivo || '')}</p>
      <label>Pregunta<input name="pregunta" value="${esc(d.pregunta)}" required ${puede ? '' : 'disabled'}></label><label>Respuesta aprobada<textarea name="respuesta" rows="3" required ${puede ? '' : 'disabled'}>${esc(d.propuesta || '')}</textarea></label>
      ${puede ? `<div class="fila"><button class="boton primario">Aprobar y guardar</button><button type="button" class="boton" data-cierre="descartar" data-id="${d.id}">Descartar</button></div>` : ''}</form>`).join('') || '<p class="tenue">No hay dudas pendientes.</p>'}</section>
    ${puede ? `<section class="panel separa"><h2>Cargar muchas a la vez</h2><p class="tenue chica">Copie la plantilla, llénela en Excel o Google Sheets (una fila por pregunta), copie las filas y péguelas aquí. Verá una vista previa antes de guardar.</p>
      <form data-f="importar"><label>Pegue aquí sus filas<textarea name="texto" rows="5" placeholder="Categoría, Pregunta, Respuesta, Palabras clave" required></textarea></label><div class="fila"><button class="boton primario">Ver vista previa</button><button type="button" class="boton" data-cierre="copiar-plantilla">Copiar plantilla</button></div></form></section>${cargada || ''}` : ''}
    <section class="panel separa"><h2>Conocimiento aprobado: ${activas.length} activas${apagadas ? ` · ${apagadas} desactivadas` : ''}</h2>
      <p class="tenue chica">Se ordena por prioridad y luego por la más reciente. La coincidencia directa revisa todas; a Gemini solo se le mandan las 12 más parecidas a cada duda. Evite precios exactos y promesas de tiempo, garantía o resultado.</p>
      ${todas.map((k) => puede ? `<form data-f="saber" data-id="${k.id}" class="panel separa"><p class="chica">${esc(nombreCat(k.categoria))}${k.activo ? '' : ' · <span class="tenue">desactivada</span>'}</p>${campos(k)}<label class="check"><input type="checkbox" name="activo" ${k.activo ? 'checked' : ''}> En uso</label><div class="fila"><button class="boton">Guardar</button><button type="button" class="boton peligro" data-cierre="eliminar" data-id="${k.id}">Eliminar</button></div></form>` : `<div class="opcion"><span><b>${esc(k.pregunta)}</b><br>${esc(k.respuesta)}</span></div>`).join('') || '<p class="tenue">Todavía no hay nada aprobado.</p>'}
      ${puede ? `<form data-f="saber" class="panel separa"><h2>Agregar</h2>${campos()}<button class="boton primario">Agregar</button></form>` : ''}</section>`;
}

document.addEventListener('submit', (ev) => {
  const f = ev.target, tipo = f.dataset.f, v = Object.fromEntries(new FormData(f)), b = f.querySelector('button');
  if (tipo === 'buscar') { ev.preventDefault(); buscado = v.q.trim(); return buscarTodo(buscado).then((r) => { hallados = r; pintar(); }, (e) => avisar(e.message, true)); }
  if (tipo === 'ia') return hacer(async () => { await cambia('config', 'clave=eq.crm_ia_activa', { valor: v.activa ? 'si' : 'no' }); await cambia('config', 'clave=eq.crm_ia_tope_usd', { valor: String(Math.max(0, Number(v.tope) || 0)) }); }, 'Guardado.', b);
  if (tipo === 'saber') {
    const fila = { pregunta: v.pregunta.trim(), respuesta: v.respuesta.trim(), palabras: v.palabras.split(',').map((w) => w.trim().toLowerCase()).filter(Boolean), categoria: v.categoria, prioridad: Number(v.prioridad) };
    // Solo se avisa si la respuesta es nueva o cambió; cambiar palabras, categoría o prioridad no pregunta nada.
    const antes = D.conocimiento.find((k) => k.id === f.dataset.id), av = antes?.respuesta === fila.respuesta ? [] : CRM.ia.avisosConocimiento(fila.respuesta);
    return hacer(() => (f.dataset.id ? cambia('crm_conocimiento', `id=eq.${f.dataset.id}`, { ...fila, activo: !!v.activo }) : alta('crm_conocimiento', fila)).then(() => { if (!f.dataset.id) f.reset(); }),
      av.length ? `Conocimiento guardado. Revise: ${av.join('; ')}.` : 'Conocimiento guardado.', b);
  }
  if (tipo === 'importar') { ev.preventDefault(); importacion = filasDeTexto(v.texto); return importacion.length ? pintar() : avisar('No encontré filas. Pegue las filas con sus columnas.', true); }
  if (tipo === 'duda') return hacer(async () => {
    await alta('crm_conocimiento', { pregunta: v.pregunta.trim(), respuesta: v.respuesta.trim() });
    await cambia('crm_dudas', `id=eq.${f.dataset.id}`, { estado: 'aprobada', resuelta_en: new Date().toISOString(), resuelta_por: yo.id });
  }, 'Aprobada: el asistente ya puede usarla.', b);
});
document.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-cierre]');
  if (!b) return;
  if (b.dataset.cierre === 'copiar-plantilla') return navigator.clipboard.writeText(PLANTILLA).then(() => avisar('Plantilla copiada: péguela en Excel o Google Sheets.'), () => avisar('No se pudo copiar.', true));
  if (b.dataset.cierre === 'cancelar-import') { importacion = null; return pintar(); }
  if (/^guardar-(limpias|todas)$/.test(b.dataset.cierre)) {
    const solo = b.dataset.cierre === 'guardar-limpias', validas = importacion.filter((f) => { const r = revisarFila(f); return !r.graves.length && (!solo || !r.avisos.length); });
    if (!validas.length) return avisar('No hay filas para guardar con ese criterio.', true);
    return hacer(async () => { for (const f of validas) await alta('crm_conocimiento', { ...f, prioridad: 1 }); importacion = null; }, `Se guardaron ${validas.length}.`);
  }
  if (b.dataset.cierre === 'eliminar') {
    if (!confirmado(b, '¿Seguro? Tocar otra vez para eliminar')) return;
    return hacer(() => cambia('crm_conocimiento', `id=eq.${b.dataset.id}`, { borrado: true }), 'Eliminada.');
  }
  if (b.dataset.cierre === 'descartar') return hacer(() => cambia('crm_dudas', `id=eq.${b.dataset.id}`, { estado: 'descartada', resuelta_en: new Date().toISOString(), resuelta_por: yo.id }), 'Descartada.', b);
  navigator.clipboard.writeText(`Resumen ${fecha(diaResumen)}\n` + datosResumen(diaResumen).map(([a, c]) => `${a}: ${c}`).join('\n')).then(() => avisar('Resumen copiado.'), () => avisar('No se pudo copiar.', true));
});
document.addEventListener('change', (ev) => {
  if (ev.target.id === 'dia-resumen') { diaResumen = ev.target.value || hoy(); pintar(); }
  if (ev.target.id === 'fuente-bitacora') { filtroFuente = ev.target.value; pintar(); }
});

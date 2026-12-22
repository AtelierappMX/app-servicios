// Pantallas de operación: inicio, tareas, clientes, reportes, búsqueda y ajustes.
// Usa lo que define demo.js (D, pintar, avisar…); las cuentas las hace operacion.js.
'use strict';
const O = CRM.operacion;
const rolActual = () => D.rol || 'Administrador';
const puedo = (accion) => O.puede(rolActual(), accion);
const PERIODOS = [[1, 'Hoy'], [7, '7 días'], [30, '30 días'], [0, 'Todo']];
let periodo = 30, paginaCli = 0, filtroCli = '', pestanaAj = 'negocio', AB = null, sucio = false;
const selectorPeriodo = () => `<div class="fila periodo">${PERIODOS.map(([d, t]) => `<button type="button" class="boton chico ${periodo === d ? 'primario' : ''}" data-p="periodo" data-v="${d}">${t}</button>`).join('')}</div>`;

// ---------- tareas ----------
function listaTareas(l) {
  return l.map((t) => `<div class="opcion"><a href="${O.puede(rolActual(), 'cliente') ? '#/cliente/' + t.cliente_id : '#/taller'}">${t.prioridad === 'alta' ? '<span class="pastilla alta">Urgente</span> ' : ''}<b>${esc(M.cliente(D, t.cliente_id)?.nombre)}</b><br><span class="tenue chica">${esc(puedo('dinero') ? t.texto : t.texto.replace(/\$[\d,]+/g, ''))} · ${T.hace(t.en, ahora())}</span></a><button type="button" class="boton chico" data-hecha="${t.id}">Hecha</button></div>`).join('') || '<p class="tenue">Nada pendiente.</p>';
}
const resumenHtml = (r) => [['nuevos', 'clientes nuevos', '#/clientes'], ['por_cotizar', 'cotizaciones por hacer', '#/embudo'], ['sin_respuesta', 'cotizaciones sin respuesta', '#/embudo'], ['esperan_persona', 'esperan a una persona', '#/bandeja'], ['entregas_hoy', 'entregas por hacer hoy', '#/taller']]
  .filter(([k]) => puedo('conversar') || k === 'entregas_hoy').map(([k, t, h]) => `<a class="opcion" href="${h}"><span>${t}</span><b>${r[k]}</b></a>`).join('') + (puedo('dinero') ? `<a class="opcion" href="${puedo('reportes') ? '#/reportes' : '#/clientes'}"><span>saldos por cobrar</span><b>${dinero(r.saldos)}</b></a>` : '');

function inicio() {
  const tareas = O.tareasDe(D, rolActual()), r = O.resumenDia(D), rep = O.reportes(D, periodo);
  const proximas = D.unidades.filter((u) => u.fecha_promesa && ['inicio', 'proceso', 'bunker'].includes(Dt.estatusDe(u).tipo)).sort((a, b) => a.fecha_promesa - b.fecha_promesa);
  const listas = D.unidades.filter((u) => Dt.estatusDe(u).tipo === 'lista');
  const max = Math.max(1, ...rep.canales.map((c) => c.llegaron));
  const cifras = !puedo('conversar') ? [[tareas.length, 'tareas pendientes', '#/avisos'], [r.entregas_hoy, 'entregas hoy', '#/taller']] : [[vivos().filter((c) => op(c.id).etapa <= E.calificado).length, 'prospectos nuevos', '#/embudo'], [r.por_cotizar, 'por cotizar', '#/embudo'], [tareas.length, 'tareas pendientes', '#/avisos'], ...(puedo('dinero') ? [[dinero(rep.ventas), 'vendido · ' + PERIODOS.find(([d]) => d === periodo)[1].toLowerCase(), puedo('reportes') ? '#/reportes' : '#/clientes']] : [])];
  const pieza = (u, t) => `<a class="opcion" href="#/cliente/${u.cliente_id}"><span><b class="mono">${u.folio}</b> · ${esc(u.marca_modelo)}<br><span class="tenue chica">${esc(M.cliente(D, u.cliente_id)?.nombre)}</span></span><span class="chica">${t}</span></a>`;
  return `<section class="portada"><div class="portada-cab"><div><div class="portada-saludo">Hola, ${esc(O.base(rolActual()))}</div><h1>${esc(D.negocio)}</h1></div></div>
    <div class="portada-cifras">${cifras.map(([n, t, h]) => `<a href="${h}"><b>${n}</b><span>${t}</span></a>`).join('')}</div></section>
    ${puedo('dinero') ? selectorPeriodo() : ''}
    <div class="rejilla-kpi">
      <section class="panel"><h2>Tareas de hoy</h2>${listaTareas(tareas.slice(0, 6))}${tareas.length > 6 ? `<a href="#/avisos">Ver las ${tareas.length}</a>` : ''}</section>
      <section class="panel"><h2>Resumen del día</h2>${resumenHtml(r)}</section>
      <section class="panel"><h2>Entregas</h2>${listas.map((u) => pieza(u, 'Lista')).join('')}${proximas.slice(0, 4).map((u) => pieza(u, fecha(u.fecha_promesa))).join('')}${listas.length || proximas.length ? '' : '<p class="tenue">Sin entregas en puerta.</p>'}</section>
      <section class="panel" ${puedo('conversar') ? '' : 'hidden'}><h2>De dónde llegan</h2><div class="barras">${rep.canales.map((c) => `<div class="barra-cat"><span>${c.canal}</span><div class="pista"><span style="width:${(c.llegaron / max) * 100}%"></span></div><b>${c.llegaron}</b></div>`).join('')}</div></section>
    </div>
    <div class="fila separa">${[['#/auto', 'Automatización', 'auto'], ['#/reportes', 'Reportes', 'reportes'], ['#/meta', 'Reloj y envíos', 'meta'], ['#/clientes', 'Clientes', 'clientes'], ['#/ajustes', 'Ajustes', 'ajustes']].filter(([, , ruta]) => O.puedeVer(rolActual(), ruta)).map(([h, t]) => `<a class="boton" href="${h}">${t}</a>`).join('')}${puedo('conversar') ? '<button type="button" class="boton primario" data-simular>Simular cliente nuevo</button>' : ''}</div>`;
}

function avisos() {
  return `<h1>Tareas y avisos</h1><section class="panel separa"><h2>Pendientes</h2>${listaTareas(O.tareasDe(D, rolActual()))}</section>
    ${O.base(rolActual()) === 'Técnico/a' ? '' : `<section class="panel separa"><h2>Resumen de cada mañana</h2>${D.resumenes.slice(-5).reverse().map((r) => `<p><b>${T.texto(r.en)}</b><br><span class="chica">${r.nuevos} nuevos · ${r.por_cotizar} por cotizar · ${r.esperan_persona} esperan persona · ${r.entregas_hoy} entregas${puedo('dinero') ? ' · por cobrar ' + dinero(r.saldos) : ''}</span></p>`).join('') || '<p class="tenue">El primero se guarda al abrir el próximo día hábil (adelanta el reloj para verlo).</p>'}</section>`}`;
}

// ---------- clientes ----------
const POR_PAGINA = 6;
function listaClientes() {
  const q = filtroCli.trim().toLowerCase();
  const l = D.clientes.filter((c) => !q || [c.nombre, c.tel, op(c.id).pieza, ...(c.etiquetas || []), ...D.unidades.filter((u) => u.cliente_id === c.id).map((u) => u.folio)].join(' ').toLowerCase().includes(q));
  const paginas = Math.max(1, Math.ceil(l.length / POR_PAGINA));
  paginaCli = Math.min(paginaCli, paginas - 1);
  return `<p class="tenue">${l.length ? `Mostrando ${paginaCli * POR_PAGINA + 1} a ${Math.min(l.length, (paginaCli + 1) * POR_PAGINA)} de ${l.length} clientes` : 'Sin clientes'}${filtroCli ? ' que coinciden' : ''}</p>
    <section class="panel">${l.slice(paginaCli * POR_PAGINA, (paginaCli + 1) * POR_PAGINA).map((c) => { const o = op(c.id), u = piezaDe(c); return `<a class="opcion" href="#/cliente/${c.id}"><span><b>${esc(c.nombre)}</b> <span class="canal">${c.canal}</span><br><span class="tenue chica">${esc(c.tel || 'Sin teléfono')} · ${esc(o.pieza || 'Sin pieza registrada')}${u ? ' · folio ' + u.folio : ''}${(c.etiquetas || []).length ? ' · ' + esc(c.etiquetas.join(', ')) : ''}</span></span>${etiqueta(o.etapa)}</a>`; }).join('') || '<p class="tenue">Sin resultados.</p>'}</section>
    <div class="fila fin separa"><button type="button" class="boton" data-p="pagina" data-v="-1" ${paginaCli ? '' : 'disabled'}>← Anterior</button><button type="button" class="boton" data-p="pagina" data-v="1" ${paginaCli < paginas - 1 ? '' : 'disabled'}>Siguiente →</button></div>`;
}
const clientes = () => `<h1>Clientes</h1><p class="tenue">Un solo cliente para ventas, taller y cobros.</p>
  <input type="search" id="buscar-cli" class="separa" placeholder="Buscar por nombre, pieza, folio, teléfono o etiqueta" value="${esc(filtroCli)}" autocomplete="off"><div id="lista-cli">${listaClientes()}</div>`;

// Datos de la persona que solo lleva la oficina: responsable, notas, etiquetas y permiso.
function extrasCliente(c) {
  const o = op(c.id), dup = O.duplicados(D, c), editar = puedo('conversar');
  return `<section class="panel"><h2>Seguimiento interno</h2>
    ${dup.length ? `<p class="alerta">Este teléfono también es de: ${dup.map((x) => `<a href="#/cliente/${x.id}">${esc(x.nombre)}</a>`).join(', ')}.</p>` : ''}
    ${editar ? `<label>Teléfono<input inputmode="tel" data-cli="tel" value="${esc(c.tel || '')}"></label>
    <label>Responsable<select data-cli="responsable">${['Administrador', 'Ventas / especialista', 'Recepción'].map((r) => `<option ${r === (c.responsable || 'Administrador') ? 'selected' : ''}>${r}</option>`).join('')}</select></label>
    <label>Prioridad<select data-cli="prioridad">${['Normal', 'Alta'].map((r) => `<option ${r === (o.prioridad || 'Normal') ? 'selected' : ''}>${r}</option>`).join('')}</select></label>
    <label>Etiquetas (separadas por coma)<input data-cli="etiquetas" value="${esc((c.etiquetas || []).join(', '))}"></label>
    <label class="check"><input type="checkbox" data-cli="consentimiento" ${c.consentimiento && !c.baja ? 'checked' : ''} ${c.baja ? 'disabled' : ''}> Dio permiso para plantillas de WhatsApp${c.baja ? ' (pidió la BAJA)' : ''}</label>` : ''}
    ${(c.notas || []).slice().reverse().map((n) => `<p class="nota-interna">${esc(n.texto)}<br><span class="tenue chica">${esc(n.quien)} · ${T.texto(n.en)}</span></p>`).join('')}
    <form data-nota="${c.id}" class="escribir"><input name="n" placeholder="Nota interna (el cliente no la ve)" autocomplete="off"><button class="boton">Guardar</button></form></section>`;
}

// ---------- reportes ----------
function reportes() {
  const r = O.reportes(D, periodo), max = Math.max(1, ...r.escalaciones.map((x) => x.n));
  const cifra = (t, v) => `<div class="dato"><b>${v}</b><span>${t}</span></div>`;
  return `<h1>Reportes</h1>${selectorPeriodo()}
    <section class="panel separa"><div class="datos-rep">${cifra('primera respuesta (promedio)', r.primera_respuesta_min === null ? '—' : r.primera_respuesta_min < 1 ? 'menos de 1 min' : r.primera_respuesta_min + ' min')}${cifra('cotizaciones enviadas', r.cotizaciones)}${cifra('cotizaciones ganadas', r.ganadas)}${cifra('vendido', dinero(r.ventas))}${cifra('ticket promedio', dinero(r.ticket))}${cifra('saldos por cobrar (hoy)', dinero(r.saldos))}${cifra('entregas vencidas (hoy)', r.vencidas)}${cifra('conversaciones sin intervención humana', r.sin_humano === null ? '—' : r.sin_humano + '%')}</div></section>
    <section class="panel separa"><h2>Conversión por canal</h2>${r.canales.map((c) => `<div class="opcion"><span>${c.canal}</span><span>${c.compraron} de ${c.llegaron} · <b>${c.llegaron ? Math.round(c.compraron * 100 / c.llegaron) : 0}%</b></span></div>`).join('')}</section>
    <section class="panel separa"><h2>Escalaciones a una persona por día</h2><div class="barras">${r.escalaciones.map((x) => `<div class="barra-cat"><span>${fecha(x.dia)}</span><div class="pista"><span style="width:${(x.n / max) * 100}%"></span></div><b>${x.n}</b></div>`).join('')}</div></section>
    <section class="panel separa"><h2>Exportar y respaldar</h2><p class="tenue">Se descargan a este aparato. Son los datos inventados de la demostración.</p><div class="fila"><button type="button" class="boton" data-p="csv">Clientes (para Excel)</button><button type="button" class="boton" data-p="json">Respaldo completo</button></div></section>`;
}
function descargar(nombre, tipo, texto) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([texto], { type: tipo }));
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------- búsqueda ----------
const resultados = (q) => { const r = O.buscar(D, rolActual(), q); return r.map((x) => `<a class="opcion" href="${x.ruta}"><span><b>${esc(x.titulo)}</b><br><span class="tenue chica">${esc(x.detalle)}</span></span><span class="canal">${x.tipo}</span></a>`).join('') || `<p class="tenue">${q.length < 2 ? 'Escribe al menos 2 letras o números.' : 'Sin resultados.'}</p>`; };
function buscarVista(q = '') {
  return `<h1>Buscar</h1><input type="search" id="buscar-todo" class="separa" placeholder="Cliente, teléfono, folio, pieza o mensaje" value="${esc(q)}" autocomplete="off"><section class="panel separa" id="resultados">${resultados(q)}</section>`;
}

// ---------- ajustes: se cambian en un borrador y se aplican con «Guardar» ----------
const PESTANAS = [['negocio', 'Negocio'], ['canales', 'Canales'], ['asistente', 'Asistente'], ['catalogo', 'Catálogo'], ['equipo', 'Equipo'], ['plantillas', 'Plantillas'], ['seguimiento', 'Reglas de seguimiento']];
const borradorAj = () => (AB ||= structuredClone({ negocio: D.negocio, color: D.color, modulos: D.modulos, ajustes: D.ajustes, catalogo: D.catalogo }));
const campo = (ruta, etiquetaCampo, valor, tipo = 'texto', extra = '') => `<label>${etiquetaCampo}<input data-aj="${ruta}" data-tipo="${tipo}" ${tipo === 'num' ? 'inputmode="numeric"' : ''} ${extra} value="${esc(valor ?? '')}"></label>`;
const area = (ruta, etiquetaCampo, valor) => `<label>${etiquetaCampo}<textarea data-aj="${ruta}" rows="3">${esc(valor)}</textarea></label>`;
const casilla = (ruta, texto, marcado) => `<label class="opcion"><span>${texto}</span><input type="checkbox" data-aj="${ruta}" data-tipo="bool" ${marcado ? 'checked' : ''}></label>`;
function cuerpoAjustes(x) {
  const a = x.ajustes;
  if (pestanaAj === 'negocio') return `${campo('negocio', 'Nombre del negocio', x.negocio)}
    <p class="separa">Color de la app</p><div class="colores">${COLORES.map((c) => `<button type="button" data-p="color" data-v="${c}" style="background:${c}" class="${c === x.color ? 'activo' : ''}" aria-label="Color ${c}"></button>`).join('')}</div>
    <h3>Horario laboral</h3><p class="tenue">${a.horario.dias.map((d) => DIAS[d]).join(', ')}</p>${campo('ajustes.horario.desde', 'De (hora)', a.horario.desde, 'num')}${campo('ajustes.horario.hasta', 'A (hora)', a.horario.hasta, 'num')}
    <h3>Anticipo y cotización</h3><label>Cómo se calcula el anticipo<select data-aj="ajustes.anticipo.tipo">${[['', 'Sin decidir'], ['porcentaje', 'Porcentaje de la cotización'], ['monto', 'Cantidad fija']].map(([v, t]) => `<option value="${v}" ${a.anticipo.tipo === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    ${a.anticipo.tipo ? campo('ajustes.anticipo.valor', a.anticipo.tipo === 'porcentaje' ? 'Porcentaje' : 'Cantidad', a.anticipo.valor, 'num') : ''}${campo('ajustes.vigencia_dias', 'Vigencia de la cotización (días)', a.vigencia_dias, 'num')}
    <h3>Módulos</h3>${casilla('modulos.envios', 'Envíos', x.modulos.envios)}${casilla('modulos.postventa', 'Postventa', x.modulos.postventa)}
    <button type="button" class="boton peligro separa" data-reiniciar>Reiniciar la demostración</button>`;
  if (pestanaAj === 'canales') return `<p class="alerta">Estado real: <b>ningún canal está conectado</b>. Todo mensaje de esta demostración es simulado y no sale de este aparato.</p>
    ${['WhatsApp', 'Instagram', 'Facebook'].map((n) => `<div class="opcion"><span><b>${n}</b><br><span class="tenue chica">${n === 'WhatsApp' ? 'Falta: cuenta de WhatsApp Business oficial, número, plantillas aprobadas y aviso de privacidad.' : 'Falta: página y cuenta profesional, permisos de Meta y aviso de privacidad.'}</span></span><span class="pastilla pend">Sin conectar</span></div>`).join('')}`;
  if (pestanaAj === 'asistente') return `${campo('ajustes.especialista', 'Cómo se le llama al cliente a quien atiende', a.especialista)}<p class="tenue chica">Sale donde un texto diga {especialista}. El saludo siempre dice que es un asistente automático.</p>
    ${campo('ajustes.fuera_de_catalogo', 'Palabras fuera de catálogo (pasan a una persona)', a.fuera_de_catalogo.join(', '), 'lista')}${campo('ajustes.marcas_alto_valor', 'Marcas de alto valor (pasan a una persona)', a.marcas_alto_valor.join(', '), 'lista')}
    <p><a class="boton" href="#/auto">Editar lo que dice la IA (Automatización)</a></p>
    <h3>Reglas con candado</h3><ul><li>Solo precios «desde» del catálogo; la cotización la envía una persona.</li><li>No inventa fechas, no ofrece descuentos y no afirma ser una persona.</li><li>Cliente molesto, negociación, autenticidad, alto valor o fuera de catálogo: pasa a una persona y la IA se calla.</li></ul>`;
  if (pestanaAj === 'catalogo') return `<p class="tenue">Los precios «desde» que la IA puede decir.</p>${x.catalogo.map((s, i) => `<fieldset><legend>${esc(s.nombre || 'Servicio nuevo')}</legend>${campo(`catalogo.${i}.nombre`, 'Servicio', s.nombre)}${campo(`catalogo.${i}.desde`, 'Precio «desde»', s.desde, 'num')}${campo(`catalogo.${i}.sinonimos`, 'También se dice (separado por comas)', (s.sinonimos || []).join(', '), 'lista')}<button type="button" class="boton chico peligro" data-p="quitar-serv" data-v="${i}">Quitar</button></fieldset>`).join('')}<button type="button" class="boton" data-p="nuevo-serv">Agregar servicio</button>`;
  if (pestanaAj === 'equipo') return `${campo('ajustes.artesanas', 'Técnicos/as (separados por coma)', a.artesanas.join(', '), 'lista')}
    <h3>Quién puede qué</h3>${[['Administrador', 'Todo.'], ['Ventas / especialista', 'Clientes, conversaciones y cotizaciones. Ve precios, no cambia ajustes.'], ['Recepción', 'Clientes, conversaciones, recibir, cobrar, entregar y registrar garantías.'], ['Supervisor/a', 'Producción: asignar, avanzar y aprobar calidad. Ve nombre y teléfono, sin dinero.'], ['Técnico/a', 'No entra al CRM. Trabaja en el taller, sin teléfonos ni precios.']].map(([r, t]) => `<div class="opcion"><b>${r}</b><span class="chica">${t}</span></div>`).join('')}
    <p class="tenue chica">En la demostración se prueba con «Ver como», arriba. En la app real cada quien entra con su usuario.</p>`;
  if (pestanaAj === 'plantillas') return `<p class="tenue">Aprobación de Meta: <b>simulada</b>. En la operación real Meta revisa cada plantilla antes de usarla.</p>
    ${area('ajustes.plantillas.cot_recordatorio', 'Cotización sin contestar: recordatorio (dentro de 24 h)', a.plantillas.cot_recordatorio)}${area('ajustes.plantillas.cot_plantilla', 'Cotización sin contestar: plantilla a los días (utilidad)', a.plantillas.cot_plantilla)}${area('ajustes.plantillas.reactivacion', 'Reactivación (mercadotecnia). Variables: {nombre} {pieza} {dias}', a.plantillas.reactivacion)}
    <p class="tenue chica">La reactivación es mercadotecnia: Meta la cobra por mensaje y puede limitarla por persona. El recordatorio de cotización cuenta como utilidad solo si no promueve nada.</p>
    <p class="tenue chica">Los textos de cuando faltan datos o fotos se editan en cada pregunta, en Automatización.</p>`;
  return `${campo('ajustes.recordatorio_horas', 'Primer recordatorio: horas después (entre 12 y 20)', a.recordatorio_horas, 'num')}${campo('ajustes.plantilla_dias', 'Plantilla: días después', a.plantilla_dias, 'num')}${campo('ajustes.reactivacion_dias', 'Reactivación: días después de entregar', a.reactivacion_dias.join(', '), 'numlista')}
    <p class="tenue">Con candado: máximo ${R.MAX_RECORDATORIOS} recordatorios, ventana de 24 horas y «BAJA».</p><p><a class="boton" href="#/meta">Probar con el reloj</a></p>`;
}
function ajustes() {
  const x = borradorAj();
  return `<h1>Ajustes</h1><div class="pestanas separa">${PESTANAS.map(([k, t]) => `<button type="button" class="boton chico ${pestanaAj === k ? 'primario' : ''}" data-p="pestana-aj" data-v="${k}">${t}</button>`).join('')}</div>
    <section class="panel separa">${cuerpoAjustes(x)}</section>
    <div class="barra-guardar"><span id="estado-aj">${sucio ? 'Cambios sin guardar' : 'Todo guardado'}</span><button type="button" class="boton" data-p="descartar-aj">Descartar</button><button type="button" class="boton primario" data-p="guardar-aj">Guardar</button></div>`;
}
function revisarAjustes(x) {
  const a = x.ajustes, h = a.horario;
  if (!x.negocio.trim()) return 'Escribe el nombre del negocio.';
  if (!(h.desde >= 0 && h.hasta <= 24 && h.desde < h.hasta)) return 'El horario no es válido.';
  if (a.anticipo.tipo === 'porcentaje' && a.anticipo.valor > 100) return 'El anticipo no puede pasar de 100%.';
  if (!(a.vigencia_dias >= 1)) return 'La vigencia es de al menos 1 día.';
  if (!(a.recordatorio_horas >= 12 && a.recordatorio_horas <= 20)) return 'El recordatorio va entre 12 y 20 horas.';
  if (!(a.plantilla_dias >= 1)) return 'La plantilla va al menos 1 día después.';
  if (!x.catalogo.length || x.catalogo.some((s) => !s.nombre.trim() || !(s.desde > 0))) return 'Cada servicio necesita nombre y precio mayor que cero.';
  if (new Set(x.catalogo.map((s) => s.nombre.trim().toLowerCase())).size !== x.catalogo.length) return 'Hay dos servicios con el mismo nombre.';
  if (!a.especialista.trim() || /[{}]/.test(a.especialista)) return 'Escribe cómo se le llama a quien atiende.';
  if (!a.artesanas.length) return 'Deja al menos un técnico/a.';
  const conPieza = D.unidades.find((u) => u.asignado_a && !a.artesanas.includes(u.asignado_a) && Dt.estatusDe(u).tipo !== 'entregada');
  if (conPieza) return `${conPieza.asignado_a} todavía tiene piezas (folio ${conPieza.folio}).`;
  const marca = (t) => t.replace(/\{\w+\}/g, 'x');
  const mala = Object.values(a.plantillas).map((t) => R.revisarMensajeIA(marca(t))).find((v) => !v.ok);
  if (mala) return 'Una plantilla rompe las reglas: ' + mala.motivos.join('; ');
  return '';
}
function guardarAjustes() {
  const x = borradorAj(), error = revisarAjustes(x);
  if (error) return avisar(error);
  const antes = new Map(D.catalogo.map((s) => [s.id, s.nombre]));
  for (const s of x.catalogo) {
    s.claves = R.clavesDe(s.sinonimos?.length ? s.sinonimos : [s.nombre]);
    const viejo = antes.get(s.id);
    if (viejo && viejo !== s.nombre) for (const o of D.oportunidades) { if (o.dano === viejo) o.dano = s.nombre; o.servicios = o.servicios.map((n) => (n === viejo ? s.nombre : n)); }
  }
  Object.assign(D, structuredClone({ negocio: x.negocio.trim(), color: x.color, modulos: x.modulos, ajustes: x.ajustes, catalogo: x.catalogo }));
  AB = null; sucio = false; CRM.editor.reiniciar(); listo(); avisar('Guardado.');
}
function cambiarAjuste(el) {
  const ruta = el.dataset.aj.split('.'), ultimo = ruta.pop(), destino = ruta.reduce((o, k) => o[k], borradorAj()), tipo = el.dataset.tipo, v = el.value;
  destino[ultimo] = tipo === 'bool' ? el.checked : tipo === 'num' ? Number(v.replace(/[$,%\s]/g, '')) || 0
    : tipo === 'lista' ? v.split(',').map((w) => w.trim()).filter(Boolean) : tipo === 'numlista' ? v.split(',').map(Number).filter((n) => n > 0) : v;
  sucio = true;
  // Cambiar el tipo de anticipo muestra otro campo; lo demás no redibuja para no perder el foco.
  if (el.dataset.aj === 'ajustes.anticipo.tipo') { borradorAj().ajustes.anticipo.valor = null; return pintar(); }
  $('#estado-aj').textContent = 'Cambios sin guardar';
}

document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-p]');
  if (!t) return;
  const que = t.dataset.p, v = t.dataset.v;
  if (que === 'periodo') periodo = Number(v);
  else if (que === 'pagina') { paginaCli += Number(v); $('#lista-cli').innerHTML = listaClientes(); return; }
  else if (que === 'csv') return puedo('exportar') && descargar('clientes-demo.csv', 'text/csv;charset=utf-8', '﻿' + O.csvClientes(D));
  else if (que === 'json') return puedo('exportar') && descargar('respaldo-demo.json', 'application/json', JSON.stringify(D, null, 1));
  else if (!puedo('ajustes')) return;
  else if (que === 'pestana-aj') pestanaAj = v;
  else if (que === 'color') { borradorAj().color = v; sucio = true; }
  else if (que === 'nuevo-serv') { borradorAj().catalogo.push({ id: 's' + Date.now().toString(36), nombre: '', desde: 0, sinonimos: [], claves: '' }); sucio = true; }
  else if (que === 'quitar-serv') { borradorAj().catalogo.splice(Number(v), 1); sucio = true; }
  else if (que === 'descartar-aj') { AB = null; sucio = false; }
  else if (que === 'guardar-aj') return guardarAjustes();
  pintar();
});
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.id === 'rol') { D.rol = t.value; AB = null; sucio = false; return listo(); }
  if (t.dataset.aj) return puedo('ajustes') && cambiarAjuste(t);
  if (!t.dataset.cli || !puedo('conversar')) return;
  const c = M.cliente(D, location.hash.split('/')[2]), k = t.dataset.cli;
  if (k === 'consentimiento') { c.consentimiento = t.checked; M.anota(D, c.id, t.checked ? 'Dio permiso para plantillas' : 'Quitó el permiso para plantillas'); }
  else if (k === 'etiquetas') c.etiquetas = t.value.split(',').map((w) => w.trim()).filter(Boolean);
  else if (k === 'prioridad') op(c.id).prioridad = t.value;
  else c[k] = t.value.trim();
  listo();
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'buscar-cli') { filtroCli = e.target.value; paginaCli = 0; $('#lista-cli').innerHTML = listaClientes(); }
  if (e.target.id === 'buscar-todo') $('#resultados').innerHTML = resultados(e.target.value.trim());
});
document.addEventListener('submit', (e) => {
  const id = e.target.dataset.nota;
  if (!id) return;
  e.preventDefault();
  const texto = e.target.n.value.trim();
  if (!texto || !puedo('conversar')) return;
  (M.cliente(D, id).notas ||= []).push({ texto, en: ahora(), quien: rolActual() });
  listo();
});

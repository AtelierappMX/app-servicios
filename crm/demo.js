// Demostración del CRM (bolsas). Todo es inventado y vive solo en este navegador: no envía mensajes ni cobra.
'use strict';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const dinero = (n) => Number(n || 0).toLocaleString('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 });
const app = $('#app');

const ETAPAS = ['Nuevo', 'Calificado', 'Cotizado', 'Aceptado', 'En taller', 'Entregado', 'Postventa'];
const COLOR_ETAPA = ['#c9b896', '#b5a17d', '#a08b67', '#8a7655', '#5d4f39', '#2b2620', '#7a1f2b'];
const CATALOGO = [['Limpieza profunda', 850], ['Restauración de color', 1800], ['Cambio de asas', 2200], ['Costura y refuerzo', 900], ['Cambio de cierre', 700], ['Hidratación de piel', 550]];
const COLORES = ['#7a1f2b', '#1a1614', '#556b2f', '#a9764a', '#1f3a5f', '#5b3a29'];

function datosIniciales() {
  const c = (id, nombre, tel, canal, etapa, bolsa, dano, extra = {}) => ({ id, nombre, tel, canal, etapa, bolsa, dano, total: 0, servicios: [], envio: false, folio: '', perdido: '', persona: false, historia: [['Escribió por ' + canal, 'Hace 3 días']], chat: [], ...extra });
  return {
    negocio: 'Olga Haeberli', color: '#7a1f2b', modulos: { pagos: true, envios: true, postventa: true }, siguienteFolio: 214,
    clientes: [
      c('c1', 'Mariana López', '55 1111 2233', 'Instagram', 1, 'Louis Vuitton Speedy 30', 'Color gastado en las asas', { chat: [['cliente', 'Hola, se le gastaron las asas a mi Speedy 30, ¿la arreglan?'], ['ia', '¡Hola, Mariana! Sí restauramos color. ¿Me mandas dos fotos de las asas?'], ['cliente', '📷 Foto de las asas'], ['ia', 'Gracias. Una especialista te prepara la cotización hoy mismo.']] }),
      c('c2', 'Fernanda Ruiz', '81 4455 8899', 'WhatsApp', 2, 'Chanel Classic Flap', 'Rayones y piel reseca', { servicios: ['Hidratación de piel', 'Restauración de color'], total: 2350, chat: [['cliente', 'Mi Chanel tiene rayones'], ['ia', '¿Me compartes fotos?'], ['cliente', '📷 Foto'], ['persona', 'Fernanda, te mando la cotización: $2,350. Tiempo estimado: 12 días.']] }),
      c('c3', 'Paola Méndez', '33 2233 4455', 'Facebook', 4, 'Gucci Marmont', 'Cierre roto', { servicios: ['Cambio de cierre'], total: 700, folio: '0212', envio: true }),
      c('c7', 'Regina Castro', '55 3030 4040', 'Instagram', 4, 'Coach Tabby', 'Manchas', { servicios: ['Limpieza profunda'], total: 850, folio: '0213', taller: 0 }),
      c('c8', 'Sofía Vargas', '81 7070 1212', 'WhatsApp', 4, 'Fendi Baguette', 'Asas', { servicios: ['Cambio de asas'], total: 2200, folio: '0211', taller: 3, artesana: 'Carmen' }),
      c('c4', 'Andrea Salas', '55 9988 7766', 'WhatsApp', 5, 'Prada Galleria', 'Limpieza', { servicios: ['Limpieza profunda'], total: 850, folio: '0209' }),
      c('c5', 'Ximena Torres', '55 6677 8800', 'Instagram', 0, '', '', { persona: true, chat: [['cliente', 'Compré una bolsa usada, ¿me dicen si es original?'], ['ia', 'No certificamos autenticidad por mensaje. Te paso con una especialista.'], ['nota', 'El agente pidió que atienda una persona']] }),
      c('c6', 'Lucía Herrera', '81 3344 1122', 'WhatsApp', 6, 'Dior Saddle', 'Asas y costura', { servicios: ['Cambio de asas', 'Costura y refuerzo'], total: 3100, folio: '0198' }),
    ],
  };
}

let D;
try { D = JSON.parse(localStorage.getItem('demo-crm')) || datosIniciales(); } catch { D = datosIniciales(); }
const guardar = () => { try { localStorage.setItem('demo-crm', JSON.stringify(D)); } catch { /* sin espacio */ } };
const cliente = (id) => D.clientes.find((c) => c.id === id);
const anota = (c, que) => c.historia.unshift([que, 'Hoy']);
const etiqueta = (i) => `<span class="etiqueta-est" style="--c:${COLOR_ETAPA[i]}">${ETAPAS[i]}</span>`;
const avisar = (t) => {
  const d = document.createElement('div');
  d.className = 'alerta aviso-demo';
  d.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:110px;z-index:50;max-width:90%;box-shadow:0 8px 24px rgba(0,0,0,.2)';
  d.textContent = t;
  $$('.aviso-demo').forEach((x) => x.remove());
  document.body.append(d);
  setTimeout(() => d.remove(), 2800);
};

// ---------- agente simulado (reglas, no es IA real) ----------
const MARCAS = /louis|vuitton|chanel|gucci|prada|fendi|dior|coach|speedy|neverfull|michael kors|herm[eè]s/i;
const DANOS = [[/asa|correa/i, 'Asas', 'Cambio de asas'], [/color|tinte|pint|decolor/i, 'Color gastado', 'Restauración de color'], [/cierre|z[ií]per/i, 'Cierre', 'Cambio de cierre'], [/costura|descos|roto|hilo/i, 'Costura', 'Costura y refuerzo'], [/limpi|manch|suci/i, 'Limpieza', 'Limpieza profunda'], [/resec|hidrat|raspon|raspón|rayon|rayón/i, 'Piel maltratada', 'Hidratación de piel']];
function respuestaAgente(c, texto) {
  const pasar = (frase) => { c.persona = true; anota(c, 'El agente pidió que atienda una persona'); return [['ia', frase], ['nota', 'El agente pidió que atienda una persona']]; };
  // Reglas de Meta: respetar la baja y dejar siempre un camino a una persona.
  if (/^\s*baja\s*$|no me escriban|dejen de escribir|no quiero mensajes/i.test(texto)) {
    c.sinPermiso = true; anota(c, 'Pidió no recibir promociones (BAJA)');
    return [['ia', 'Listo, no te enviaremos promociones. Si tienes una pieza con nosotros, solo te avisaremos de su avance.'], ['nota', 'Se registró la baja']];
  }
  if (/hablar con (una )?persona|asesor|humano/i.test(texto)) return pasar('Claro, te paso con una especialista.');
  if (c.folio && /c[oó]mo va|estatus|avance|ya (est[aá]|qued)|mi bolsa\?/i.test(texto)) {
    return [['ia', `Tu ${c.bolsa} (folio ${c.folio}) está en «${TALLER[estadoTaller(c)]}». Puedes verla en tu enlace de seguimiento.`]];
  }
  if (/autentic|original|falsa|pirata/i.test(texto)) return pasar('No certificamos autenticidad por mensaje. Te paso con una especialista.');
  if (/queja|molest|reclam|enoj|mal trabajo|devol/i.test(texto)) return pasar('Lamento el inconveniente. Te paso ahora mismo con una persona que te dará seguimiento.');
  const dano = DANOS.find(([re]) => re.test(texto));
  if (MARCAS.test(texto) && !c.bolsa) c.bolsa = texto.match(MARCAS)[0].replace(/^./, (x) => x.toUpperCase());
  if (dano && !c.dano) c.dano = dano[1];
  if (/precio|cu[aá]nto|costo|cotiz/i.test(texto)) {
    const s = dano && CATALOGO.find(([n]) => n === dano[2]);
    return [['ia', s ? `${s[0]} empieza en ${dinero(s[1])}. El precio final lo confirma una especialista al ver las fotos.` : `Nuestros servicios van desde ${dinero(550)}. Cuéntame qué le pasa a tu bolsa y mándame fotos para cotizarte.`]];
  }
  if (/env[ií]o|paquet|domicilio|otra ciudad|recogen/i.test(texto)) return [['ia', 'Sí. Te mandamos una guía para enviarnos tu bolsa y te la regresamos asegurada. También puedes traerla al local.']];
  if (/horario|d[oó]nde|ubica|direcci/i.test(texto)) return [['ia', 'Atendemos de lunes a sábado, de 10:00 a 19:00. ¿Quieres agendar una visita?']];
  if (/foto|📷/i.test(texto)) {
    if (c.bolsa && c.dano) {
      if (c.etapa === 0) { c.etapa = 1; anota(c, 'Calificado por el agente'); }
      return [['ia', 'Gracias, ya las tengo. Una especialista te prepara la cotización.'], ['nota', 'El agente completó la ficha y pasó a «Calificado»']];
    }
    return [['ia', 'Gracias. ¿Qué marca y modelo es, y qué le pasó?']];
  }
  if (c.bolsa && c.dano) return [['ia', `Perfecto. Para cotizar tu ${c.bolsa} necesito dos fotos.`]];
  if (c.dano) return [['ia', `Claro, lo arreglamos. ¿Qué marca y modelo es tu bolsa?`]];
  if (c.bolsa) return [['ia', `Qué bonita ${c.bolsa}. ¿Qué le pasó?`]];
  return [['ia', `¡Hola! Soy el asistente virtual de ${D.negocio}. Restauramos bolsas. ¿Qué le pasó a la tuya?`]];
}
function mensajeCliente(id, texto) {
  const c = cliente(id);
  c.chat.push(['cliente', texto]);
  guardar(); pintar();
  if (c.persona) return;
  setTimeout(() => { c.chat.push(...respuestaAgente(c, texto)); guardar(); pintar(); }, 700);
}
function simularNuevo() {
  const id = 'n' + Date.now();
  D.clientes.unshift({ id, nombre: 'Daniela Ríos', tel: '55 2468 1357', canal: 'Instagram', etapa: 0, bolsa: '', dano: '', total: 0, servicios: [], envio: false, folio: '', perdido: '', persona: false, historia: [['Llegó por un anuncio de Instagram', 'Hoy']], chat: [] });
  location.hash = '#/bandeja/' + id;
  ['Hola, vi su anuncio. Se le descosió una esquina a mi bolsa', 'Es una Gucci Marmont', '📷 Foto de la esquina'].forEach((t, i) => setTimeout(() => cliente(id) && mensajeCliente(id, t), 600 + i * 2400));
}

// ---------- vistas ----------
function inicio() {
  const vivos = D.clientes.filter((c) => !c.perdido);
  const porPersona = vivos.filter((c) => c.persona);
  const porCotizar = vivos.filter((c) => c.etapa === 1);
  const ventas = vivos.filter((c) => c.etapa >= 3).reduce((s, c) => s + c.total, 0);
  const canales = ['WhatsApp', 'Instagram', 'Facebook'].map((n) => [n, D.clientes.filter((c) => c.canal === n).length]);
  const max = Math.max(1, ...canales.map(([, n]) => n));
  const filas = (l, vacio) => l.length ? l.map((c) => `<a class="opcion" href="#/cliente/${c.id}"><span><b>${esc(c.nombre)}</b><br><span class="tenue chica">${esc(c.bolsa || 'Sin datos todavía')}</span></span>${etiqueta(c.etapa)}</a>`).join('') : `<p class="tenue">${vacio}</p>`;
  return `<section class="portada"><div class="portada-cab"><div><div class="portada-saludo">Hola</div><h1>${esc(D.negocio)}</h1></div></div>
    <div class="portada-cifras"><div><b>${vivos.filter((c) => c.etapa <= 1).length}</b><span>prospectos nuevos</span></div><div><b>${porCotizar.length}</b><span>por cotizar</span></div><div><b>${porPersona.length}</b><span>atiende una persona</span></div><div><b>${dinero(ventas)}</b><span>en ventas</span></div></div></section>
    <div class="fila separa"><button type="button" class="boton primario" data-simular>Simular cliente nuevo</button><a class="boton" href="#/embudo">Ver embudo</a><a class="boton" href="#/clientes">Clientes</a><a class="boton" href="#/taller">Taller (${enTaller().filter((c) => estadoTaller(c) < 5).length})</a><a class="boton" href="#/ajustes">Ajustes</a></div>
    <div class="rejilla-kpi">
      <section class="panel"><h2>Atiende una persona</h2>${filas(porPersona, 'Nada pendiente.')}</section>
      <section class="panel"><h2>Por cotizar</h2>${filas(porCotizar, 'Todo cotizado.')}</section>
      <section class="panel"><h2>De dónde llegan</h2><div class="barras">${canales.map(([n, k]) => `<div class="barra-cat"><span>${n}</span><div class="pista"><span style="width:${(k / max) * 100}%"></span></div><b>${k}</b></div>`).join('')}</div></section>
    </div>`;
}
function bandeja(id) {
  const con = D.clientes.filter((c) => c.chat.length || c.id === id);
  const c = cliente(id) || (window.innerWidth > 800 ? con[0] : null);
  const quien = { cliente: c?.nombre, ia: 'Agente (simulado)', persona: 'Especialista' };
  return `<div class="entre"><h1>Bandeja</h1><button type="button" class="boton chico primario" data-simular>Simular cliente nuevo</button></div>
    <div class="chats separa ${cliente(id) ? 'abierto' : ''}">
      <div class="lista-chats">${con.map((x) => `<a href="#/bandeja/${x.id}" class="${x.id === c?.id ? 'activo' : ''}"><div class="entre"><b>${esc(x.nombre)}</b><span class="canal">${x.canal}</span></div><div class="ultimo">${esc(x.chat.at(-1)?.[1] || '')}</div>${x.persona ? '<span class="pastilla pend">Atiende una persona</span>' : ''}</a>`).join('')}</div>
      <section class="panel panel-charla">${c ? `
        <div class="entre"><div><a href="#/bandeja" class="tenue chica">← Conversaciones</a><h2>${esc(c.nombre)}</h2></div><a class="boton chico" href="#/cliente/${c.id}">Ver ficha</a></div>
        <div class="charla">${c.chat.map(([de, t]) => `<div class="msg ${de}">${de === 'nota' ? '' : `<small>${esc(quien[de])}</small>`}${esc(t)}</div>`).join('') || '<p class="tenue">Esperando el primer mensaje…</p>'}</div>
        <p class="tenue chica">🕒 Ventana de 24 horas abierta. Fuera de ella, Meta solo permite plantillas aprobadas.${c.sinPermiso ? ' <b>Sin permiso para promociones.</b>' : ''}</p>
        <p class="tenue chica">${c.persona ?'<b>Atiende una persona.</b> El agente no responde.' : 'El agente responde solo.'} <button type="button" class="boton chico" data-control="${c.id}">${c.persona ? 'Devolver al agente' : 'Tomar el control'}</button></p>
        ${c.persona ? `<form class="escribir" data-responder="${c.id}"><input name="t" placeholder="Responder como especialista" autocomplete="off"><button class="boton primario">Enviar</button></form>` : ''}
        <form class="escribir" data-cliente="${c.id}"><input name="t" placeholder="Probar: escribir como el cliente" autocomplete="off"><button class="boton">Enviar</button></form>
        <div class="sugerencias">${[...(c.folio ? ['¿Cómo va mi bolsa?'] : []), 'Se le gastaron las asas','¿Cuánto cuesta?', '¿Hacen envíos?', '📷 Foto', '¿Es original?', 'Quiero hablar con una persona', 'BAJA'].map((s) => `<button type="button" class="chip" data-sug="${esc(s)}" data-id="${c.id}">${esc(s)}</button>`).join('')}</div>` : '<p class="tenue">Elige una conversación.</p>'}
      </section></div>`;
}
function embudo() {
  return `<h1>Embudo de ventas</h1><p class="tenue">Toca una tarjeta para abrir la ficha.</p>
    <div class="tablero separa">${ETAPAS.map((n, i) => {
    const l = D.clientes.filter((c) => c.etapa === i && !c.perdido);
    return `<section class="columna" style="--c:${COLOR_ETAPA[i]}"><header>${n}<span class="cuenta">${l.length}</span></header>${l.map((c) => `<button type="button" class="tarjeta-lead" data-ir="#/cliente/${c.id}"><b>${esc(c.nombre)}</b><div class="chica">${esc(c.bolsa || 'Sin datos')}</div><div class="tenue chica">${esc(c.canal)}${c.total ? ' · ' + dinero(c.total) : ''}</div></button>`).join('') || '<div class="vacia">—</div>'}</section>`;
  }).join('')}</div>`;
}
function ficha(id) {
  const c = cliente(id);
  if (!c) return '<div class="panel vacio">No existe. <a href="#/embudo">Ir al embudo</a></div>';
  const anticipo = Math.round(c.total / 2);
  let paso = '';
  if (c.perdido) paso = `<p class="alerta">No compró: ${esc(c.perdido)}. <button type="button" class="boton chico" data-accion="reabrir">Reabrir</button></p>`;
  else if (c.etapa <= 2) paso = `<section class="panel"><h2>Cotización</h2>
      ${CATALOGO.map(([n, p]) => `<label class="opcion"><span><input type="checkbox" data-serv="${esc(n)}" ${c.servicios.includes(n) ? 'checked' : ''}> ${n}</span><b>${dinero(p)}</b></label>`).join('')}
      <p class="separa">Total: <b>${dinero(c.total)}</b> · Anticipo: <b>${dinero(anticipo)}</b></p>
      <div class="fila"><button type="button" class="boton primario" data-accion="cotizar">${c.etapa === 2 ? 'Reenviar cotización' : 'Enviar cotización'}</button>
      ${c.etapa === 2 ? `<button type="button" class="boton verde" data-accion="aceptar">${D.modulos.pagos ? 'Cliente paga anticipo (simulado)' : 'Cliente acepta'}</button>` : ''}
      <button type="button" class="boton peligro" data-accion="perder">No compró</button></div></section>`;
  else {
    const boton = { 3: ['taller', 'Crear pieza en el taller'], 4: ['entregar', 'Marcar entregada'], 5: D.modulos.postventa ? ['cuidar', 'Pedir opinión y programar cuidado'] : null }[c.etapa];
    paso = `<section class="panel"><h2>Siguiente paso</h2>
      ${D.modulos.envios && c.etapa === 3 ? `<label class="check"><input type="checkbox" data-envio ${c.envio ? 'checked' : ''}> Va por envío (guía simulada de ida y regreso)</label>` : ''}
      ${c.etapa === 6 ? '<p>Recordatorio programado: hidratación en 6 meses.</p>' : ''}
      ${boton ? `<button type="button" class="boton primario separa" data-accion="${boton[0]}">${boton[1]}</button>` : ''}</section>`;
  }
  return `<a href="#/embudo" class="tenue">← Embudo</a>
    <div class="entre separa"><div><h1>${esc(c.nombre)}</h1><p>${etiqueta(c.etapa)} <span class="canal">${c.canal}</span></p></div>
      <div class="fila"><a class="boton" href="#/bandeja/${c.id}">Conversación</a>${c.folio ? `<a class="boton primario" href="#/seguimiento/${c.id}" target="_blank">Ver como el cliente</a>` : ''}</div></div>
    <div class="columnas separa"><div>
      <section class="panel"><h2>Ficha</h2><dl class="datos">
        <div><dt>Teléfono</dt><dd>${esc(c.tel)}</dd></div><div><dt>Permiso para mensajes</dt><dd>${c.sinPermiso ? 'Pidió no recibir promociones' : 'Aceptó al escribirnos (ejemplo)'}</dd></div><div><dt>Bolsa</dt><dd>${esc(c.bolsa || 'Por preguntar')}</dd></div>
        <div><dt>Qué necesita</dt><dd>${esc(c.dano || 'Por preguntar')}</dd></div>${c.folio ? `<div><dt>Folio del taller</dt><dd class="mono">${c.folio}</dd></div>` : ''}
        ${c.total ? `<div><dt>Venta</dt><dd>${dinero(c.total)}</dd></div>` : ''}${c.envio ? '<div><dt>Entrega</dt><dd>Por paquetería</dd></div>' : ''}</dl></section>
      ${paso}</div>
      <div><section class="panel"><h2>Historia del cliente</h2><ol class="linea-tiempo">${c.historia.map(([q, cu]) => `<li><div class="que">${esc(q)}</div><div class="cuando">${esc(cu)}</div></li>`).join('')}</ol></section></div></div>`;
}
function ajustes() {
  const m = D.modulos;
  return `<h1>Configuración</h1><p class="tenue">Así se prepara la plantilla para otro negocio, sin programar.</p>
    <section class="panel separa"><h2>Negocio</h2><label>Nombre<input id="a-nombre" value="${esc(D.negocio)}"></label>
      <p class="separa">Color de la app</p><div class="colores">${COLORES.map((x) => `<button type="button" data-color="${x}" style="background:${x}" class="${x === D.color ? 'activo' : ''}" aria-label="Color ${x}"></button>`).join('')}</div></section>
    <section class="panel separa"><h2>Módulos</h2>${[['pagos', 'Pagos en línea'], ['envios', 'Envíos'], ['postventa', 'Postventa']].map(([k, t]) => `<label class="opcion"><span>${t}</span><input type="checkbox" data-modulo="${k}" ${m[k] ? 'checked' : ''}></label>`).join('')}</section>
    <section class="panel separa"><h2>Reglas de Meta que respeta</h2><ul>
      <li>Solo escribe a quien dio permiso; «BAJA» detiene las promociones.</li><li>Fuera de las 24 horas usa plantillas aprobadas.</li>
      <li>Siempre hay forma de hablar con una persona.</li><li>El agente se presenta como asistente virtual y solo habla del negocio.</li>
      <li>No certifica autenticidad ni se presenta como servicio autorizado de una marca.</li><li>Solo usa la conexión oficial de Meta.</li></ul></section>
    <button type="button" class="boton separa" data-reiniciar>Reiniciar la demostración</button>`;
}

// ---------- clientes y taller (la parte de «ERP»: el mismo cliente, sin capturar dos veces) ----------
const TALLER = ['Recibida', 'En limpieza', 'En reparación', 'Control de calidad', 'Lista para entregar', 'Entregada'];
const COLOR_TALLER = ['#c9b896', '#8a7655', '#736246', '#463c2d', '#2b2620', '#151515'];
const ARTESANAS = ['Sin asignar', 'Lucía', 'Carmen'];
const enTaller = () => D.clientes.filter((c) => c.folio && !c.perdido);
const estadoTaller = (c) => c.taller ?? (c.etapa >= 5 ? 5 : 2);
function clientes() {
  return `<h1>Clientes</h1><p class="tenue">Un solo cliente para ventas, taller y cobros.</p>
    <input type="search" id="buscar" class="separa" placeholder="Buscar por nombre, bolsa o teléfono" autocomplete="off">
    <section class="panel separa">${D.clientes.map((c) => `<a class="opcion fila-cliente" href="#/cliente/${c.id}" data-texto="${esc([c.nombre, c.bolsa, c.tel].join(' ').toLowerCase())}"><span><b>${esc(c.nombre)}</b> <span class="canal">${c.canal}</span><br><span class="tenue chica">${esc(c.tel)} · ${esc(c.bolsa || 'Sin bolsa registrada')}${c.total && c.etapa >= 3 ? ' · compró ' + dinero(c.total) : ''}</span></span>${etiqueta(c.etapa)}</a>`).join('')}</section>`;
}
function taller() {
  return `<h1>Taller</h1><p class="tenue">Las piezas que nacen de una venta. Al avanzar el estatus, el cliente recibe el aviso (simulado).</p>
    <div class="tablero separa">${TALLER.map((n, i) => {
    const l = enTaller().filter((c) => estadoTaller(c) === i);
    return `<section class="columna" style="--c:${COLOR_TALLER[i]}"><header>${n}<span class="cuenta">${l.length}</span></header>${l.map((c) => `<div class="tarjeta-lead"><a href="#/cliente/${c.id}"><b class="mono">${c.folio}</b> · ${esc(c.bolsa)}</a><div class="tenue chica">${esc(c.nombre)} · ${esc(c.dano)}</div>
      <label class="chica">Artesana<select data-artesana="${c.id}">${ARTESANAS.map((a) => `<option ${a === (c.artesana || 'Sin asignar') ? 'selected' : ''}>${a}</option>`).join('')}</select></label>
      ${i < 5 ? `<button type="button" class="boton chico primario" data-avanza="${c.id}">Pasar a ${TALLER[i + 1]}</button>` : '<span class="pastilla si">✓ Entregada</span>'}</div>`).join('') || '<div class="vacia">—</div>'}</section>`;
  }).join('')}</div>`;
}
function avanzarTaller(id) {
  const c = cliente(id), i = estadoTaller(c) + 1;
  c.taller = i;
  if (i === 5) c.etapa = 5;
  anota(c, `Taller: ${TALLER[i]}`);
  c.chat.push(['nota', 'Plantilla de servicio (simulada)']);
  c.chat.push(['ia', i === 4 ? `¡Tu ${c.bolsa} ya está lista! ${c.envio ? 'Hoy la enviamos.' : 'Puedes pasar por ella.'}` : i === 5 ? `Gracias por confiar en nosotros. Tu pieza ${c.folio} quedó entregada.` : `Aviso: tu pieza ${c.folio} está en «${TALLER[i]}».`]);
  guardar(); avisar(`Estatus: ${TALLER[i]}. Se avisó al cliente (simulado).`); pintar();
}

// ---------- seguimiento: lo que ve el cliente con su enlace privado (sin nombres del equipo ni notas internas) ----------
function seguimiento(id) {
  const c = cliente(id);
  if (!c?.folio) return '<div class="panel vacio">Este enlace ya no está disponible.</div>';
  const paso = estadoTaller(c);
  const textos = ['Ya la recibimos', 'La estamos limpiando', 'Estamos trabajando en ella', 'Revisamos la calidad', c.envio ? 'Lista, la enviamos hoy' : 'Lista, puedes pasar por ella', c.envio ? 'Enviada' : 'Entregada'];
  const saldo = paso >= 5 ? 0 : c.total - Math.round(c.total / 2);
  const fecha = new Date(Date.now() + Math.max(0, 5 - paso) * 2 * 864e5).toLocaleDateString('es-MX', { day: 'numeric', month: 'long' });
  return `<section class="portada"><div class="portada-cab"><div><div class="portada-saludo">Hola, ${esc(c.nombre.split(' ')[0])}</div><h1>${esc(textos[paso])}</h1></div></div>
      <p>${esc(c.bolsa)} · folio <span class="mono">${c.folio}</span></p></section>
    <section class="panel separa"><h2>Avance de tu bolsa</h2><ol class="linea-tiempo">${TALLER.map((n, i) => `<li class="${i <= paso ? 'hecho' : 'falta'}"><div class="que">${i <= paso ? '✓ ' : ''}${n}</div></li>`).join('')}</ol></section>
    <section class="panel separa"><h2>Entrega y pago</h2><dl class="datos">
      <div><dt>${paso >= 5 ? 'Entregada' : 'Fecha estimada'}</dt><dd>${paso >= 5 ? '✓' : fecha}</dd></div><div><dt>Saldo pendiente</dt><dd>${dinero(saldo)}</dd></div></dl></section>
    <section class="panel separa"><h2>Fotos</h2><p class="tenue">Aquí aparecen las fotos que el taller decida compartir.</p></section>
    <p class="tenue chica separa">Enlace privado y solo de tu pieza · ${esc(D.negocio)}</p>`;
}

// ---------- menú y rutas ----------
const ICONOS = {
  inicio: '<path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z"/>',
  bandeja: '<path d="M4 5h16v11H9l-5 4z"/>', embudo: '<path d="M4 5h16l-6 7v7l-4-2v-5z"/>',
  ajustes: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  nueva: '<path d="M12 5v14M5 12h14"/>',
};
const icono = (n) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICONOS[n]}</svg>`;
const ITEMS = [['#/', 'inicio', 'Inicio'], ['#/bandeja', 'bandeja', 'Bandeja'], ['#/embudo', 'embudo', 'Embudo'], ['#/clientes', 'clientes', 'Clientes'], ['#/taller', 'taller', 'Taller'], ['#/ajustes', 'ajustes', 'Ajustes']];
// En el celular caben cuatro pestañas y el botón central; Clientes y Ajustes se abren desde Inicio.
const EN_CELULAR = ['inicio', 'bandeja', 'embudo', 'taller'];
ICONOS.taller = '<path d="M5 8.5h14l-1.1 11.6a1 1 0 0 1-1 .9H7.1a1 1 0 0 1-1-.9z"/><path d="M9 8.5V7a3 3 0 0 1 6 0v1.5"/>';
function pintar() {
  const [, ruta = '', id] = location.hash.slice(1).split('/');
  const activo = ruta === 'cliente' ? 'embudo' : ruta || 'inicio';
  const escribiendo = document.activeElement?.matches?.('input[name=t]') ? { forma: document.activeElement.form.dataset.cliente ? 'cliente' : 'responder', valor: document.activeElement.value } : null;
  $('#menu').innerHTML = ITEMS.map(([h, r, t]) => `<a href="${h}" class="${r === activo ? 'activo' : ''}">${t}</a>`).join('');
  const tab = ([h, r, t]) => `<a href="${h}" class="${r === activo ? 'activo' : ''}">${icono(r)}<span>${t}</span></a>`;
  const cel = ITEMS.filter(([, r]) => EN_CELULAR.includes(r));
  $('#tabs').innerHTML = cel.slice(0, 2).map(tab).join('') + `<button type="button" class="tab-nueva" data-simular aria-label="Simular cliente nuevo">${icono('nueva')}</button>` + cel.slice(2).map(tab).join('');
  $('#negocio').textContent = D.negocio;
  document.documentElement.style.setProperty('--marca', D.color);
  // La pantalla del cliente va sola: sin menú ni pestañas del negocio.
  const publico = ruta === 'seguimiento';
  $('#menu').hidden = publico;
  $('#tabs').hidden = publico;
  app.innerHTML = { bandeja: () => bandeja(id), embudo, clientes, taller, cliente: () => ficha(id), seguimiento: () => seguimiento(id), ajustes }[ruta]?.() ?? inicio();
  const charla = $('.charla');
  if (charla) charla.scrollTop = charla.scrollHeight;
  if (escribiendo) { const i = $(`form[data-${escribiendo.forma}] input`); if (i) { i.value = escribiendo.valor; i.focus(); } }
}

document.addEventListener('click', (e) => {
  const t = e.target.closest('button, [data-ir]');
  if (!t) return;
  if (t.dataset.ir) return (location.hash = t.dataset.ir);
  if (t.hasAttribute('data-simular')) return simularNuevo();
  if (t.dataset.avanza) return avanzarTaller(t.dataset.avanza);
  if (t.dataset.sug) return mensajeCliente(t.dataset.id, t.dataset.sug);
  if (t.dataset.control) { const c = cliente(t.dataset.control); c.persona = !c.persona; anota(c, c.persona ? 'Una persona tomó el control' : 'La conversación regresó al agente'); guardar(); return pintar(); }
  if (t.dataset.color) { D.color = t.dataset.color; guardar(); return pintar(); }
  if (t.hasAttribute('data-reiniciar')) { D = datosIniciales(); guardar(); location.hash = '#/'; return pintar(); }
  const accion = t.dataset.accion;
  if (!accion) return;
  const c = cliente(location.hash.split('/')[2]);
  if (accion === 'cotizar') {
    if (!c.total) return avisar('Marca al menos un servicio.');
    c.etapa = 2; c.chat.push(['persona', `Tu cotización: ${c.servicios.join(', ')}. Total ${dinero(c.total)}, anticipo ${dinero(Math.round(c.total / 2))}.`]); anota(c, 'Cotización enviada: ' + dinero(c.total)); avisar('Cotización enviada (simulado).');
  }
  if (accion === 'aceptar') { c.etapa = 3; anota(c, D.modulos.pagos ? 'Pagó el anticipo en línea (simulado)' : 'Aceptó la cotización'); c.chat.push(['nota', 'Cotización aceptada']); avisar('Venta cerrada.'); }
  if (accion === 'entregar') c.taller = 5;
  if (accion === 'taller') { c.etapa = 4; c.taller = 0;c.folio = String(D.siguienteFolio++).padStart(4, '0'); anota(c, `Pieza ${c.folio} creada en el taller`); c.chat.push(['ia', `Tu bolsa ya está en el taller con el folio ${c.folio}. Puedes ver el avance en tu enlace privado de seguimiento.`]); avisar('Pieza creada en el taller.'); }
  if (accion === 'entregar') { c.etapa = 5; anota(c, c.envio ? 'Enviada por paquetería' : 'Entregada en el local'); }
  if (accion === 'cuidar') {
    c.etapa = 6;
    if (c.sinPermiso) { anota(c, 'No se le envía nada: pidió no recibir promociones'); c.chat.push(['nota', 'Sin mensaje: el cliente pidió la baja']); }
    else { anota(c, 'Se pidió su opinión y quedó el recordatorio de cuidado'); c.chat.push(['nota', 'Plantilla aprobada (simulada)'], ['ia', '¿Cómo quedaste con tu bolsa? En 6 meses te recordamos su hidratación. Responde BAJA si no quieres recordatorios.']); }
  }
  if (accion === 'perder') { c.perdido = 'le pareció caro'; anota(c, 'No compró: le pareció caro'); }
  if (accion === 'reabrir') c.perdido = '';
  guardar(); pintar();
});
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.serv) {
    const c = cliente(location.hash.split('/')[2]);
    c.servicios = t.checked ? [...c.servicios, t.dataset.serv] : c.servicios.filter((s) => s !== t.dataset.serv);
    c.total = c.servicios.reduce((s, n) => s + (CATALOGO.find(([x]) => x === n)?.[1] || 0), 0);
  } else if (t.dataset.modulo) D.modulos[t.dataset.modulo] = t.checked;
  else if (t.dataset.artesana) { const c = cliente(t.dataset.artesana); c.artesana = t.value; anota(c, 'Asignada a ' + t.value); }
  else if (t.hasAttribute('data-envio')) cliente(location.hash.split('/')[2]).envio = t.checked;
  else if (t.id === 'a-nombre') D.negocio = t.value.trim() || 'Atelier';
  else return;
  guardar(); pintar();
});
document.addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target, texto = f.t.value.trim();
  if (!texto) return;
  f.t.value = '';
  if (f.dataset.cliente) return mensajeCliente(f.dataset.cliente, texto);
  cliente(f.dataset.responder).chat.push(['persona', texto]);
  guardar(); pintar();
});
document.addEventListener('input', (e) => {
  if (e.target.id !== 'buscar') return;
  const q = e.target.value.trim().toLowerCase();
  $$('.fila-cliente').forEach((f) => { f.style.display = f.dataset.texto.includes(q) ? '' : 'none'; });
});
// «Tiempo real» de la demostración: si el taller avanza en otra ventana de este navegador, se actualiza sola.
window.addEventListener('storage', (e) => { if (e.key === 'demo-crm' && e.newValue) { D = JSON.parse(e.newValue); pintar(); } });
window.addEventListener('hashchange', () =>{ window.scrollTo(0, 0); pintar(); });
pintar();

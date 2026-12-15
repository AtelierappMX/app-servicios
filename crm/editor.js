// Automatización a pantalla completa: un lienzo que se mueve y se acerca, cajitas que se arrastran y se unen
// con flechas, el panel para editarlas, el simulador y las versiones. El simulador corre el borrador en una copia
// aparte (no toca a los clientes). El lugar de cada cajita se guarda aparte: moverla no cuenta como cambio.
'use strict';
globalThis.CRM = globalThis.CRM || {};
(() => {
  // Ejemplos para probar: salen del catálogo y la configuración de cada negocio, nada escrito de un rubro.
  const sugerencias = () => {
    const s = D.catalogo.find((x) => x.activo !== false), fuera = D.ajustes.fuera_de_catalogo?.[0];
    return ['Hola', s && `Necesito ${(s.sinonimos?.[0] || s.nombre).toLowerCase()}`, '📷 Foto', 'Sí', 'Todavía no', '55 1234 5678', 'El sábado a las 11', '¿Cuánto cuesta?', '¿Eres un bot?', fuera && `¿Trabajan ${fuera.toLowerCase()}?`, 'Estoy muy molesta', 'BAJA'].filter(Boolean);
  };
  const ICONO = {
    mensaje: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/></svg>',
    pregunta: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 9a3 3 0 1 1 4.5 2.6c-1 .6-1.500 1.200-1.500 2.4"/><path d="M12 18h.01"/></svg>',
    condicion: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4v16"/><path d="M6 12c6 0 6-6 12-6"/><path d="M15 3l3 3-3 3"/></svg>',
    accion: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M13 3L5 14h6l-1 7 8-11h-6z"/></svg>',
    espera: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/></svg>',
  };
  const ENTRADAS = [['inicio', 'Cuando llega un mensaje'], ['aceptar', 'Cuando aceptan la cotización'], ['estado', 'Cuando cambia el estado o se envía'], ['entregar', 'Cuando se entrega la pieza']];
  const ANCHO = 260, ALTO = 112, HUECO = 70, FILA = 196;
  let S = null, canal = 'WhatsApp', pestana = 'diagrama', errores = [];
  let flujoVisto = 'inicio', elegido = null, nuevoEn = null, vista3 = null, lugares = {}, gesto = null;
  const dedos = new Map();
  const F = () => CRM.flujo;
  const puedeEditar = () => CRM.operacion.puede(D.rol || 'Administrador', 'automatizar');
  const borrador = () => D.flujo.borrador;
  const q = (s) => document.querySelector(s);

  // ---------- simulador: una copia vacía de la demostración con un solo cliente ----------
  function nuevaPrueba() {
    const x = CRM.datos.inicial(Date.now());
    Object.assign(x, { clientes: [], oportunidades: [], unidades: [], cobros: [], historial: [], mensajes: [], eventos: [], tareas: [], envios: [], cotizaciones: [], garantias: [], resumenes: [] });
    x.ajustes = structuredClone(D.ajustes); x.negocio = D.negocio; x.catalogo = structuredClone(D.catalogo);
    x.clientes.push({ id: 'sim', nombre: 'Cliente de prueba', tel: canal === 'WhatsApp' ? '55 0000 0000' : '', canal, consentimiento: canal === 'WhatsApp', baja: false, persona: false, recordatorios: [], tareaSeguimiento: false, fotos: 0 });
    x.oportunidades.push({ id: 'osim', cliente_id: 'sim', etapa: 0, pieza: '', dano: '', servicios: [], total: 0, envio: false, perdido: '', unidad_id: null });
    x.probar_borrador = true;
    return x;
  }
  const prueba = () => { S ||= nuevaPrueba(); S.flujo = D.flujo; return S; };
  function decir(texto) {
    const x = prueba();
    CRM.motor.llega(x, 'sim', texto);
    CRM.motor.contestar(x, 'sim', texto);
    pintar();
  }

  // ---------- salidas de una cajita ----------
  const salidasDe = (x) => (x.tipo === 'condicion' ? [['si', 'Sí'], ['no', 'No']] : x.tipo === 'pregunta' && x.dato === 'opcion' ? x.opciones.map((o, i) => [`op${i}`, o.t]) : [['sig', '']]);
  const destino = (x, k) => (k.startsWith('op') ? x.opciones[Number(k.slice(2))].sig : x[k]);
  function unir(x, k, id) { if (k.startsWith('op')) x.opciones[Number(k.slice(2))].sig = id; else x[k] = id; }
  // Los textos de «si no contesta» no son pasos del recorrido: se editan dentro de su pregunta.
  const sueltos = (f) => new Set(Object.values(f.nodos).flatMap((x) => [x.recordatorio, x.plantilla]).filter(Boolean));

  // ---------- acomodo automático: un árbol por cada recorrido, uno al lado del otro ----------
  function acomodo(f, cual = 'inicio') {
    const r = {}, vistos = new Set(), aparte = sueltos(f);
    let inicioX = 0;
    const arbol = (raiz) => {
      const orden = [], padres = {}, enCamino = new Set();
      const recorre = (id) => {
        const x = f.nodos[id];
        if (!x || vistos.has(id)) return;
        vistos.add(id); enCamino.add(id); orden.push(id);
        for (const [k] of salidasDe(x)) {
          const d = destino(x, k);
          if (!d || !f.nodos[d] || enCamino.has(d)) continue;
          recorre(d);
          if (orden.includes(d)) (padres[d] ||= []).push([id, k]);
        }
        enCamino.delete(id);
      };
      recorre(raiz);
      if (!orden.length) return;
      const hondo = Object.fromEntries(orden.map((id) => [id, 0]));
      for (let i = 0; i < orden.length; i++) for (const id of orden) for (const [p] of padres[id] || []) hondo[id] = Math.min(orden.length, Math.max(hondo[id], hondo[p] + 1));
      const local = {};
      for (let nivel = 0; nivel <= Math.max(...Object.values(hondo)); nivel++) {
        const fila = orden.filter((id) => hondo[id] === nivel).map((id) => {
          const de = (padres[id] || []).filter(([p]) => local[p]).map(([p, k]) => {
            const s = salidasDe(f.nodos[p]), i = s.findIndex(([n]) => n === k);
            return local[p].x + (i - (s.length - 1) / 2) * (ANCHO + HUECO);
          });
          return { id, quiere: de.length ? de.reduce((a, b) => a + b, 0) / de.length : 0 };
        }).sort((a, b) => a.quiere - b.quiere);
        let ultimo = -Infinity;
        for (const n of fila) { ultimo = Math.max(n.quiere, ultimo + ANCHO + HUECO); local[n.id] = { x: ultimo, y: nivel * FILA }; }
      }
      const xs = Object.values(local).map((p) => p.x), min = Math.min(...xs);
      for (const [id, p] of Object.entries(local)) r[id] = { x: p.x - min + inicioX, y: p.y };
      inicioX += Math.max(...xs) - min + ANCHO + HUECO * 2;
    };
    // Se dibuja un recorrido a la vez. Las cajitas sueltas (sin flecha que llegue) salen en el primero.
    arbol(f.entradas[cual]);
    if (cual === 'inicio') {
      const alcanzadas = new Set();
      const marca = (id) => { const x = f.nodos[id]; if (!x || alcanzadas.has(id)) return; alcanzadas.add(id); for (const [k] of salidasDe(x)) marca(destino(x, k)); };
      for (const [k] of ENTRADAS) marca(f.entradas[k]);
      let y = 0;
      for (const id of Object.keys(f.nodos)) if (!alcanzadas.has(id) && !aparte.has(id)) { r[id] = { x: inicioX, y }; y += FILA; }
    }
    return r;
  }
  const guardados = () => (D.flujo.posiciones ||= {});
  function colocar() {
    const auto = acomodo(borrador(), flujoVisto);
    lugares = Object.fromEntries(Object.entries(auto).map(([id, p]) => [id, { ...(guardados()[id] || p) }]));
  }

  // ---------- dibujo ----------
  function marcas() {
    const e = prueba().clientes[0].flujo;
    return { medida: F().medir(D), visitados: new Set(pestana === 'probar' ? e?.visitados || [] : []), actual: pestana === 'probar' && e?.esperando ? e.nodo : null };
  }
  const textoDe = (x) => (x.tipo === 'condicion' ? F().CONDICIONES[x.que] : x.tipo === 'accion' ? F().ACCIONES[x.que] : x.tipo === 'espera' ? `Esperar ${x.horas} h` : CRM.reglas.conEspecialista(x.texto, D.ajustes.especialista));
  function cajas() {
    const f = borrador(), m = marcas();
    return Object.entries(lugares).map(([id, p]) => {
      const x = f.nodos[id], med = m.medida[id];
      const clase = ['nodo', 'nodo-' + x.tipo, m.visitados.has(id) && 'paso', m.actual === id && 'actual', elegido === id && 'elegido'].filter(Boolean).join(' ');
      const entrada = ENTRADAS.find(([k]) => f.entradas[k] === id);
      return `<div class="${clase}" data-nodo="${id}" tabindex="0" role="button" style="left:${p.x}px;top:${p.y}px">
        ${entrada ? `<b class="disparador">${entrada[1]}</b>` : ''}
        <small>${ICONO[x.tipo]} ${F().TIPOS[x.tipo]}${x.tipo === 'pregunta' ? ' · ' + F().DATOS[x.dato] : ''}</small>
        <span>${esc(textoDe(x))}</span>
        ${med ? `<em>${med.llegaron} ${med.llegaron === 1 ? 'llegó' : 'llegaron'}${med.parados ? ` · ${med.parados} aquí` : ''}</em>` : x.tipo === 'pregunta' && x.recordatorio ? '<em>Con recordatorio si no contesta</em>' : ''}</div>`;
    }).join('');
  }
  // Flechas, puntos de salida y botones «+». Se rehacen al mover, con la altura real de cada cajita.
  function flechas(provisional) {
    const mundo = q('.mundo'), capa = q('.lineas');
    if (!mundo || !capa) return;
    const f = borrador(), alto = (id) => mundo.querySelector(`[data-nodo="${id}"]`)?.offsetHeight || ALTO;
    let lineas = '', puntos = '';
    for (const [id, p] of Object.entries(lugares)) {
      const x = f.nodos[id], salidas = salidasDe(x);
      salidas.forEach(([k, etiqueta], i) => {
        const x1 = p.x + (ANCHO * (i + 1)) / (salidas.length + 1), y1 = p.y + alto(id), d = destino(x, k), h = d && lugares[d];
        let cx = x1, cy = y1 + 40;
        if (h) {
          const x2 = h.x + ANCHO / 2, y2 = h.y, atras = y2 < y1 + 20, tira = atras ? 110 : Math.max(40, (y2 - y1) / 2);
          lineas += `<path class="linea ${atras ? 'atras' : ''}" d="M${x1},${y1} C${x1},${y1 + tira} ${x2},${y2 - tira} ${x2},${y2 - 7}" marker-end="url(#punta)"/>`;
          cx = (x1 + x2) / 2; cy = (y1 + y2) / 2;
        } else lineas += `<path class="linea" d="M${x1},${y1} L${x1},${y1 + 28}"/>`;
        puntos += `<i class="puerto" data-puerto="${id}" data-salida="${k}" style="left:${x1}px;top:${y1}px" title="Arrastra hasta otra cajita para unirlas"></i>`
          + (etiqueta ? `<span class="rotulo" style="left:${x1}px;top:${y1 + 16}px">${esc(etiqueta)}</span>` : '')
          + `<button type="button" class="mas" data-f="mas" data-de="${id}" data-v="${k}" style="left:${cx}px;top:${cy}px" aria-label="Agregar un paso aquí">+</button>`;
      });
    }
    if (provisional) lineas += `<path class="linea uniendo" d="M${provisional.x1},${provisional.y1} L${provisional.x2},${provisional.y2}"/>`;
    capa.innerHTML = '<defs><marker id="punta" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z"/></marker></defs>' + lineas;
    q('.puntos').innerHTML = puntos;
  }
  function mover() {
    const mundo = q('.mundo'), lienzo = q('.lienzo');
    if (!mundo || !vista3) return;
    mundo.style.transform = `translate(${vista3.x}px, ${vista3.y}px) scale(${vista3.z})`;
    mundo.style.setProperty('--z', vista3.z);
    lienzo.style.backgroundPosition = `${vista3.x}px ${vista3.y}px`;
    lienzo.style.backgroundSize = `${24 * vista3.z}px ${24 * vista3.z}px`;
    q('.zoom-n').textContent = Math.round(vista3.z * 100) + '%';
  }
  const acotar = (z) => Math.min(1.6, Math.max(0.2, z));
  const medidas = () => { const p = Object.values(lugares); const x0 = Math.min(...p.map((n) => n.x)), y0 = Math.min(...p.map((n) => n.y)); return { x0, y0, w: Math.max(...p.map((n) => n.x)) - x0 + ANCHO, h: Math.max(...p.map((n) => n.y)) - y0 + ALTO + 40 }; };
  function acercar(factor, cx, cy) {
    const caja = q('.lienzo').getBoundingClientRect(), x = cx ?? caja.width / 2, y = cy ?? caja.height / 2, z = acotar(vista3.z * factor), k = z / vista3.z;
    vista3 = { z, x: x - (x - vista3.x) * k, y: y - (y - vista3.y) * k };
    mover();
  }
  // «Ver todo» nunca baja de un tamaño legible: si no cabe, se centra arriba y se recorre.
  function verTodo() {
    const caja = q('.lienzo');
    if (!Object.keys(lugares).length) return;
    const { x0, y0, w, h } = medidas(), z = Math.min(1, Math.max(0.5, Math.min((caja.clientWidth - 40) / w, (caja.clientHeight - 60) / h)));
    vista3 = { z, x: (caja.clientWidth - w * z) / 2 - x0 * z, y: 124 - y0 * z };
    mover();
  }
  // Al abrir: el recorrido a lo ancho (sin cortarlo si cabe) y el primer paso arriba.
  function centrar() {
    const caja = q('.lienzo'), { x0, y0, w } = medidas(), z = Math.min(0.9, Math.max(caja.clientWidth < 700 ? 0.6 : 0.65, (caja.clientWidth - 40) / w));
    const primero = lugares[borrador().entradas[flujoVisto]] || { x: x0 };
    const cabe = w * z <= caja.clientWidth - 24;
    vista3 = { z, x: cabe ? (caja.clientWidth - w * z) / 2 - x0 * z : caja.clientWidth / 2 - (primero.x + ANCHO / 2) * z, y: 124 - y0 * z };
    mover();
  }
  // Si al abrir el panel la cajita elegida quedó tapada, el lienzo se recorre para mostrarla.
  function asomar() {
    const p = elegido && lugares[elegido], caja = q('.lienzo');
    if (!p) return;
    const x = vista3.x + p.x * vista3.z, y = vista3.y + p.y * vista3.z, w = ANCHO * vista3.z, h = ALTO * vista3.z;
    if (x + w > caja.clientWidth - 16 || x < 16) vista3.x += (caja.clientWidth - w) / 2 - x;
    if (y + h > caja.clientHeight - 16 || y < 16) vista3.y += Math.max(16, (caja.clientHeight - h) / 2) - y;
  }
  function montar() {
    if (!q('.lienzo')) return;
    if (!vista3) centrar(); else { asomar(); mover(); }
    flechas();
  }

  // ---------- panel lateral ----------
  const opcionesNodo = (sel) => '<option value="">— Fin —</option>' + Object.values(borrador().nodos).filter((x) => !sueltos(borrador()).has(x.id)).map((x) => `<option value="${x.id}" ${x.id === sel ? 'selected' : ''}>${esc(F().titulo(x))}</option>`).join('');
  const lista = (obj, sel) => Object.entries(obj).map(([k, t]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${esc(t)}</option>`).join('');
  const cabeza = (titulo) => `<header><h2>${titulo}</h2><button type="button" class="boton chico" data-f="cerrar-panel" aria-label="Cerrar el panel">✕</button></header>`;
  function panelCaja(id) {
    const x = borrador().nodos[id];
    const sel = (campo, etiquetaCampo, valor) => `<label>${etiquetaCampo}<select data-campo="${campo}">${opcionesNodo(valor)}</select></label>`;
    const texto = `<label>Texto<textarea data-campo="texto" rows="5">${esc(x.texto)}</textarea></label><div class="sugerencias">${F().VARIABLES.map((k) => `<button type="button" class="chip" data-f="variable" data-v="${k}">${k}</button>`).join('')}</div>`;
    const opcion = (o, i) => `<fieldset><legend>Opción ${i + 1}</legend><label>Nombre<input data-op="${i}" data-k="t" value="${esc(o.t)}"></label><label>Otras palabras que cuentan (con comas)<input data-op="${i}" data-k="mas" value="${esc(/[\\^$|()[\]?*+]/.test(o.claves || '') ? '' : o.claves || '')}" placeholder="ej. sí, claro, adelante"></label><label>Lleva a<select data-op="${i}" data-k="sig">${opcionesNodo(o.sig)}</select></label></fieldset>`;
    let cuerpo;
    if (x.tipo === 'mensaje') cuerpo = texto + sel('sig', 'Después sigue', x.sig);
    else if (x.tipo === 'pregunta') {
      cuerpo = texto + `<label>Qué espera saber<select data-campo="dato">${lista(F().DATOS, x.dato)}</select></label>`
        + (x.dato === 'opcion' ? x.opciones.map(opcion).join('') + '<button type="button" class="boton chico" data-f="opcion">Agregar opción</button>' : sel('sig', 'Al contestar sigue', x.sig))
        + `<label>Si no contesta: recordatorio (dentro de 24 h)<textarea data-campo="recordatorio" rows="2">${esc(borrador().nodos[x.recordatorio]?.texto || '')}</textarea></label><label>Si no contesta: plantilla (a los 3 días, solo WhatsApp)<textarea data-campo="plantilla" rows="2">${esc(borrador().nodos[x.plantilla]?.texto || '')}</textarea></label><p class="tenue chica">Cuándo salen y cuántos son lo deciden las reglas; aquí solo cambia el texto.</p>`;
    } else if (x.tipo === 'condicion') cuerpo = `<label>Condición<select data-campo="que">${lista(F().CONDICIONES, x.que)}</select></label>${sel('si', 'Si es que sí', x.si)}${sel('no', 'Si es que no', x.no)}`;
    else if (x.tipo === 'accion') cuerpo = `<label>Acción<select data-campo="que">${lista(F().ACCIONES, x.que)}</select></label>${sel('sig', 'Después sigue', x.sig)}
      <fieldset><legend>Solo para «Programar seguimiento»</legend><label>Horas hasta el recordatorio (de 1 a 23)<input type="number" min="1" max="23" data-campo="horas" value="${x.horas || 20}"></label>
      <label>Texto del recordatorio<textarea data-campo="texto" rows="3">${esc(x.texto || '')}</textarea></label><p class="tenue chica">Sale dentro de la ventana de 24 horas de WhatsApp. Máximo dos recordatorios por conversación; BAJA lo detiene.</p></fieldset>`;
    else cuerpo = `<label>Horas de espera<input type="number" min="1" data-campo="horas" value="${x.horas}"></label>${sel('sig', 'Después sigue', x.sig)}`;
    return `${cabeza(`${ICONO[x.tipo]} ${F().TIPOS[x.tipo]}`)}<div class="cuerpo" data-editando="${id}">${cuerpo}</div>
      <footer><button type="button" class="boton peligro" data-f="eliminar">Eliminar</button><button type="button" class="boton primario" data-f="guardar">Guardar en el borrador</button></footer>`;
  }
  const PASOS = [['mensaje', 'La IA dice algo'], ['pregunta', 'La IA pregunta y espera respuesta'], ['condicion', 'Toma un camino u otro'], ['accion', 'Crear, avisar o cambiar etapa'], ['espera', 'Esperar unas horas']];
  const panelNuevo = () => `${cabeza('Agregar un paso')}<div class="cuerpo">${PASOS.map(([t, d]) => `<button type="button" class="paso-nuevo nodo-${t}" data-f="insertar" data-v="${t}"><b>${ICONO[t]} ${F().TIPOS[t]}</b><span>${d}</span></button>`).join('')}</div>`;
  function panelProbar() {
    const x = prueba(), c = x.clientes[0], quien = { cliente: 'Tú (cliente)', ia: 'IA (simulada)', persona: 'Equipo' };
    return `${cabeza('Probar el borrador')}<div class="cuerpo">
      <p class="tenue chica">Escribe como si fueras el cliente. No toca a los clientes; en el lienzo se marca por dónde va.</p>
      <div class="fila"><select data-canal aria-label="Canal de la prueba">${['WhatsApp', 'Instagram', 'Facebook'].map((n) => `<option ${n === canal ? 'selected' : ''}>${n}</option>`).join('')}</select><button type="button" class="boton chico" data-f="reiniciar">Empezar de nuevo</button></div>
      <div class="charla charla-sim">${x.mensajes.map((m) => `<div class="msg ${m.de}">${m.de === 'nota' ? '' : `<small>${quien[m.de]}${m.como === 'plantilla' ? ' · plantilla' : ''}</small>`}${esc(m.texto)}</div>`).join('') || '<p class="tenue">Escribe el primer mensaje.</p>'}</div>
      <form class="escribir" data-sim><input name="t" placeholder="Escribir como el cliente" autocomplete="off"><button class="boton primario">Enviar</button></form>
      <div class="sugerencias">${sugerencias().map((s) => `<button type="button" class="chip" data-f="decir" data-v="${esc(s)}">${esc(s)}</button>`).join('')}</div>
      <div class="fila separa"><span class="chica">Adelantar el reloj:</span>${[[13, '+13 h'], [24, '+1 día'], [72, '+3 días']].map(([h, t]) => `<button type="button" class="boton chico" data-f="reloj" data-v="${h}">${t}</button>`).join('')}<span class="tenue chica">${CRM.reloj.texto(CRM.reloj.ahora(x))}</span></div>
      ${c.flujo?.visitados.length ? `<p class="tenue chica">Pasa por: ${c.flujo.visitados.map((id) => esc(F().titulo(borrador().nodos[id]))).join(' → ')}</p>` : ''}
      ${x.tareas.filter((t) => !t.hecha).map((t) => `<p class="alerta chica">Tarea para el equipo: ${esc(t.texto)}</p>`).join('')}</div>`;
  }
  function panelVersiones() {
    const v = F().versionPublicada(D), hayAnterior = D.flujo.versiones.length > 1;
    return `${cabeza('Versiones')}<div class="cuerpo"><p><button type="button" class="boton" data-f="regresar" ${hayAnterior ? '' : 'disabled'}>Regresar a la versión anterior</button></p>
      ${D.flujo.versiones.slice().reverse().map((k) => `<div class="opcion"><span><b>Versión ${k.n}</b>${k.restauro ? ` <span class="tenue chica">copia de la ${k.restauro}</span>` : ''}<br><span class="tenue chica">${esc(k.quien)} · ${CRM.reloj.texto(k.en)}</span></span>${k.n === D.flujo.publicado ? '<span class="pastilla si">Publicada</span>' : `<button type="button" class="boton chico" data-f="restaurar" data-v="${k.n}">Restaurar</button>`}</div>`).join('')}</div>`;
  }
  const panel = () => (pestana === 'probar' ? panelProbar() : pestana === 'versiones' ? panelVersiones() : nuevoEn ? panelNuevo() : elegido && borrador().nodos[elegido] ? panelCaja(elegido) : '');

  function vista() {
    if (!puedeEditar()) return '<h1>Automatización</h1><div class="panel vacio">Solo el administrador puede ver y editar el flujo.</div>';
    const cambios = F().hayCambios(D), lado = panel();
    colocar();
    queueMicrotask(montar);
    return `<div class="estudio">
      <header class="estudio-barra">
        <a href="#/" class="boton chico">← Salir</a>
        <h1 class="titulo">Automatización</h1>
        <span class="estado-flujo">Versión ${D.flujo.publicado} publicada${cambios ? ' · <u>cambios sin publicar</u>' : ''}</span>
        <nav>${[['diagrama', 'Diagrama'], ['probar', 'Probar'], ['versiones', 'Versiones']].map(([k, t]) => `<button type="button" class="${pestana === k ? 'activo' : ''}" data-f="pestana" data-v="${k}">${t}</button>`).join('')}</nav>
        <span class="espacio"></span>
        <button type="button" class="boton chico" data-f="descartar" ${cambios ? '' : 'disabled'}>Descartar</button>
        <button type="button" class="boton chico publicar" data-f="publicar" ${cambios ? '' : 'disabled'}>Publicar</button>
      </header>
      <div class="estudio-cuerpo ${lado ? 'con-panel' : ''}">
        <div class="lienzo" aria-label="Diagrama. Arrastra para moverte, usa la rueda para acercar.">
          <div class="mundo"><svg class="lineas" width="1" height="1"></svg>${cajas()}<div class="puntos"></div></div>
          <div class="reglas-globales" title="Estas reglas se aplican en cualquier punto del diagrama y no se pueden saltar.">Siempre activo: BAJA detiene todo · pedir a una persona la pasa a {especialista} · enojo, garantía, descuento o pieza fuera de catálogo también</div>
          <div class="cual-flujo">${ENTRADAS.map(([k, t]) => `<button type="button" class="${flujoVisto === k ? 'activo' : ''}" data-f="flujo" data-v="${k}">${t}</button>`).join('')}</div>
          <div class="controles">
            <button type="button" data-f="menos" aria-label="Alejar">−</button><span class="zoom-n">100%</span><button type="button" data-f="acercar" aria-label="Acercar">+</button>
            <button type="button" data-f="todo">Ver todo</button><button type="button" data-f="ordenar" title="Vuelve a acomodar las cajitas solas">Ordenar</button>
          </div>
          ${errores.length ? `<div class="alerta errores"><b>No se publicó:</b><ul>${errores.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>` : ''}
        </div>
        ${lado ? `<aside class="estudio-panel">${lado}</aside>` : ''}
      </div></div>`;
  }

  // ---------- cambios al flujo ----------
  const nuevoId = () => 'n' + Date.now().toString(36) + Math.floor(Math.random() * 1000);
  function guardarCaja(caja) {
    const n = borrador().nodos, x = n[caja.dataset.editando];
    for (const el of caja.querySelectorAll('[data-campo]')) {
      const k = el.dataset.campo, val = el.value;
      if (k === 'recordatorio' || k === 'plantilla') {
        // Cambiar el texto crea una cajita propia: otras preguntas que compartían la anterior no cambian.
        if (!val.trim()) x[k] = null;
        else if (n[x[k]]?.texto !== val) { const id = nuevoId(); n[id] = { id, tipo: 'mensaje', texto: val, sig: null }; x[k] = id; }
      } else if (k === 'horas') x.horas = x.tipo === 'accion' ? Math.min(23, Math.max(1, Number(val) || 20)) : Math.max(1, Number(val) || 1);
      else if (['sig', 'si', 'no'].includes(k)) x[k] = val || null;
      else x[k] = val;
    }
    for (const el of caja.querySelectorAll('[data-op]')) {
      const o = x.opciones[el.dataset.op], k = el.dataset.k;
      if (k === 'sig') o.sig = el.value || null;
      else if (k === 't') o.t = el.value.trim() || o.t;
      else {
        // Palabras con comas (se comparan sin acentos y como palabras completas). Un valor antiguo con símbolos solo se reemplaza si se escribe algo.
        const mas = el.value.split(',').map((w) => w.trim()).filter(Boolean).join(', ');
        if (mas || !/[\\^$|()[\]?*+]/.test(o.claves || '')) o.claves = mas;
      }
    }
    if (x.tipo === 'pregunta') x.opciones ||= [];
  }
  function insertar(tipo) {
    const n = borrador().nodos, { de, salida } = nuevoEn, x = n[de], sigue = destino(x, salida), id = nuevoId();
    n[id] = tipo === 'mensaje' ? { id, tipo, texto: 'Escribe aquí el mensaje', sig: sigue }
      : tipo === 'pregunta' ? { id, tipo, dato: 'opcion', texto: 'Escribe aquí la pregunta', sig: sigue, recordatorio: null, plantilla: null, opciones: [{ t: 'Sí', claves: '^s[ií]|claro', sig: sigue }, { t: 'No', claves: '^no\\b', sig: sigue }] }
        : tipo === 'condicion' ? { id, tipo, que: 'tiene_fotos', si: sigue, no: sigue }
          : tipo === 'accion' ? { id, tipo, que: 'recordatorio', sig: sigue }
            : { id, tipo, horas: 1, sig: sigue };
    unir(x, salida, id);
    // Si acomodaste cajitas a mano, la nueva aparece junto a la de arriba y no en el otro extremo.
    if (Object.keys(guardados()).length) guardados()[id] = { x: lugares[de].x + 40, y: lugares[de].y + FILA * 0.8 };
    nuevoEn = null; elegido = id;
  }
  function eliminar(id) {
    const f = borrador(), x = f.nodos[id];
    const reemplazo = x.sig ?? x.si ?? x.opciones?.[0]?.sig ?? null;
    if (Object.values(f.entradas).includes(id) && !reemplazo) return avisar('Es la única cajita de ese recorrido.');
    for (const y of Object.values(f.nodos)) {
      for (const k of ['sig', 'si', 'no']) if (y[k] === id) y[k] = reemplazo;
      for (const o of y.opciones || []) if (o.sig === id) o.sig = reemplazo;
    }
    for (const k of Object.keys(f.entradas)) if (f.entradas[k] === id) f.entradas[k] = reemplazo;
    delete f.nodos[id]; delete guardados()[id];
    elegido = null; listo();
  }
  function elegir(id) { elegido = id; nuevoEn = null; pestana = 'diagrama'; pintar(); }

  // ---------- arrastrar el lienzo, las cajitas y las uniones; acercar con rueda o dos dedos ----------
  const enLienzo = (ev) => { const r = q('.lienzo').getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; };
  const enMundo = (ev) => { const p = enLienzo(ev); return { x: (p.x - vista3.x) / vista3.z, y: (p.y - vista3.y) / vista3.z }; };
  document.addEventListener('pointerdown', (ev) => {
    if (!ev.target.closest?.('.lienzo') || ev.target.closest('button, .errores') || ev.button > 0) return;
    ev.preventDefault();
    dedos.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (dedos.size === 2) { const [a, b] = [...dedos.values()]; gesto = { tipo: 'pellizco', antes: Math.hypot(a.x - b.x, a.y - b.y) }; return; }
    const puerto = ev.target.closest('.puerto'), nodo = ev.target.closest('.nodo'), ini = { x: ev.clientX, y: ev.clientY };
    if (puerto) {
      const p = enMundo(ev);
      gesto = { tipo: 'unir', de: puerto.dataset.puerto, salida: puerto.dataset.salida, ini, x1: p.x, y1: p.y };
    } else if (nodo) gesto = { tipo: 'nodo', id: nodo.dataset.nodo, el: nodo, ini, desde: { ...lugares[nodo.dataset.nodo] }, movido: false };
    else gesto = { tipo: 'lienzo', ini, desde: { ...vista3 }, movido: false };
  });
  document.addEventListener('pointermove', (ev) => {
    if (!gesto || !dedos.has(ev.pointerId) || !q('.lienzo')) return;
    dedos.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (gesto.tipo === 'pellizco') {
      if (dedos.size < 2) return;
      const [a, b] = [...dedos.values()], largo = Math.hypot(a.x - b.x, a.y - b.y), medio = enLienzo({ clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 });
      acercar(largo / gesto.antes, medio.x, medio.y);
      gesto.antes = largo;
      return;
    }
    const dx = ev.clientX - gesto.ini.x, dy = ev.clientY - gesto.ini.y;
    if (Math.abs(dx) + Math.abs(dy) > 5) gesto.movido = true;
    if (gesto.tipo === 'lienzo') { vista3 = { ...gesto.desde, x: gesto.desde.x + dx, y: gesto.desde.y + dy }; mover(); }
    else if (gesto.tipo === 'unir') { const p = enMundo(ev); flechas({ x1: gesto.x1, y1: gesto.y1, x2: p.x, y2: p.y }); }
    else if (gesto.movido) {
      const p = { x: Math.round(gesto.desde.x + dx / vista3.z), y: Math.round(gesto.desde.y + dy / vista3.z) };
      lugares[gesto.id] = p;
      gesto.el.style.left = p.x + 'px'; gesto.el.style.top = p.y + 'px';
      flechas();
    }
  });
  function soltar(ev) {
    dedos.delete(ev.pointerId);
    const g = gesto;
    if (!g || dedos.size) return;
    gesto = null;
    if (ev.type === 'pointercancel' || !q('.lienzo')) return flechas();
    if (g.tipo === 'nodo') {
      if (!g.movido) return elegir(g.id);
      guardados()[g.id] = lugares[g.id];
      guardar();
    } else if (g.tipo === 'unir') {
      const sobre = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.nodo')?.dataset.nodo;
      if (sobre && sobre !== g.de && puedeEditar()) { unir(borrador().nodos[g.de], g.salida, sobre); errores = []; listo(); return avisar('Unidas en el borrador.'); }
      flechas();
    } else if (g.tipo === 'lienzo' && !g.movido && (elegido || nuevoEn)) { elegido = null; nuevoEn = null; pintar(); }
  }
  document.addEventListener('pointerup', soltar);
  document.addEventListener('pointercancel', soltar);
  document.addEventListener('wheel', (ev) => {
    if (!ev.target.closest?.('.lienzo')) return;
    ev.preventDefault();
    const p = enLienzo(ev);
    acercar(Math.exp(-ev.deltaY * 0.0015), p.x, p.y);
  }, { passive: false });
  document.addEventListener('keydown', (ev) => {
    const nodo = ev.target.closest?.('.nodo');
    if (nodo && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); elegir(nodo.dataset.nodo); q('[data-f="cerrar-panel"]')?.focus(); }
    else if (ev.key === 'Escape' && q('.estudio') && (elegido || nuevoEn)) { const de = elegido || nuevoEn.de; elegido = null; nuevoEn = null; pintar(); q(`[data-nodo="${de}"]`)?.focus(); }
  });

  document.addEventListener('click', (ev) => {
    const t = ev.target.closest('[data-f]');
    if (!t || !puedeEditar()) return;
    const que = t.dataset.f, v = t.dataset.v, caja = q('[data-editando]');
    if (que === 'flujo') { flujoVisto = v; elegido = null; nuevoEn = null; vista3 = null; return pintar(); }
    if (que === 'menos') return acercar(1 / 1.2);
    if (que === 'acercar') return acercar(1.2);
    if (que === 'todo') return verTodo();
    if (que === 'ordenar') { D.flujo.posiciones = {}; listo(); return setTimeout(verTodo, 0); }
    if (que === 'pestana') { pestana = v; nuevoEn = null; if (v !== 'diagrama') elegido = null; return pintar(); }
    if (que === 'cerrar-panel') { elegido = null; nuevoEn = null; pestana = 'diagrama'; return pintar(); }
    if (que === 'mas') { nuevoEn = { de: t.dataset.de, salida: v }; elegido = null; pestana = 'diagrama'; pintar(); if (!ev.detail) q('[data-f="cerrar-panel"]')?.focus(); return; }
    if (que === 'insertar') { insertar(v); errores = []; return listo(); }
    if (que === 'decir') return decir(v);
    if (que === 'reiniciar') { S = null; return pintar(); }
    if (que === 'reloj') { CRM.motor.avanzarReloj(prueba(), Number(v)); return pintar(); }
    if (que === 'variable') { const a = caja.querySelector('[data-campo="texto"]'); a.setRangeText(v, a.selectionStart, a.selectionEnd, 'end'); return a.focus(); }
    if (que === 'opcion') { guardarCaja(caja); borrador().nodos[caja.dataset.editando].opciones.push({ t: 'Otra', claves: 'otra', sig: null }); return listo(); }
    if (que === 'guardar') { guardarCaja(caja); errores = []; listo(); return avisar('Guardado en el borrador. Falta publicar.'); }
    if (que === 'eliminar') return eliminar(caja.dataset.editando);
    if (que === 'publicar') { const r = F().publicar(D, CRM.reloj.ahora(D), D.rol || 'Administrador'); errores = r.errores || []; listo(); return avisar(r.ok ? `Publicada la versión ${r.n}.` : 'Hay algo que corregir antes de publicar.'); }
    if (que === 'descartar') { D.flujo.borrador = structuredClone(F().versionPublicada(D).flujo); errores = []; S = null; elegido = null; return listo(); }
    if (que === 'restaurar') { const r = F().restaurar(D, Number(v), CRM.reloj.ahora(D), D.rol || 'Administrador'); S = null; errores = []; elegido = null; listo(); return avisar(r.ok ? `Se restauró la versión ${r.de} (ahora es la ${r.n}).` : 'Esa versión ya es la publicada.'); }
    if (que === 'regresar') { const r = F().regresar(D, CRM.reloj.ahora(D), D.rol || 'Administrador'); S = null; errores = []; elegido = null; listo(); return avisar(r.ok ? `Regresó a la versión ${r.de} (ahora es la ${r.n}).` : 'No hay una versión anterior.'); }
  });
  document.addEventListener('change', (ev) => {
    if (ev.target.hasAttribute('data-canal')) { canal = ev.target.value; S = null; pintar(); }
  });
  document.addEventListener('submit', (ev) => {
    if (!ev.target.hasAttribute('data-sim')) return;
    ev.preventDefault();
    const texto = ev.target.t.value.trim();
    if (texto) { ev.target.t.value = ''; decir(texto); }
  });

  CRM.editor = { vista, acomodo, reiniciar: () => { S = null; errores = []; elegido = null; nuevoEn = null; vista3 = null; pestana = 'diagrama'; flujoVisto = 'inicio'; } };
})();

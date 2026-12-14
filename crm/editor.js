// Pantalla «Automatización»: el diagrama del flujo, su edición, las versiones y el simulador.
// Las cajitas se acomodan solas; el simulador corre el borrador en una copia aparte (no toca a los clientes).
'use strict';
globalThis.CRM = globalThis.CRM || {};
(() => {
  const SUGERENCIAS = ['Hola', 'Se le gastaron las asas a mi Gucci', '📷 Foto', 'Sí', 'Todavía no', '55 1234 5678', 'El sábado a las 11', '¿Cuánto cuesta?', '¿Eres un bot?', '¿Arreglan el forro?', 'Estoy muy molesta', 'BAJA'];
  let S = null, canal = 'WhatsApp', pestana = 'diagrama', errores = [];
  const F = () => CRM.flujo;
  const puedeEditar = () => CRM.operacion.puede(D.rol || 'Jose', 'automatizar');
  const borrador = () => D.flujo.borrador;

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

  // ---------- diagrama ----------
  // Camino en línea recta desde una cajita (para saber dónde vuelven a juntarse dos ramas).
  function camino(f, id) {
    const r = [];
    for (let x = f.nodos[id]; x && !r.includes(x.id); x = f.nodos[x.sig]) {
      r.push(x.id);
      if (x.tipo === 'condicion' || (x.tipo === 'pregunta' && x.dato === 'opcion')) break;
    }
    return r;
  }
  function dibujar(f, id, vistos, hasta, marcas) {
    if (hasta && id === hasta) return '';
    const x = f.nodos[id];
    if (!x) return '<div class="caja-fin">Fin</div>';
    if (vistos.has(id)) return `<button type="button" class="salto" data-caja="${id}">↪ sigue en «${esc(F().titulo(x))}»</button>`;
    vistos.add(id);
    const rama = (etiquetaRama, contenido) => `<div class="rama"><span class="rama-nombre">${esc(etiquetaRama)}</span>${contenido}</div>`;
    const m = marcas.medida[id], clase = [`caja caja-${x.tipo}`, marcas.visitados.has(id) && 'paso', marcas.actual === id && 'actual'].filter(Boolean).join(' ');
    const cuerpo = x.tipo === 'condicion' ? F().CONDICIONES[x.que] : x.tipo === 'accion' ? F().ACCIONES[x.que] : x.tipo === 'espera' ? `Esperar ${x.horas} h` : x.texto;
    let html = `<button type="button" class="${clase}" data-caja="${id}"><small>${F().TIPOS[x.tipo]}${x.tipo === 'pregunta' ? ' · ' + F().DATOS[x.dato] : ''}</small><span>${esc(cuerpo)}</span>${m ? `<em>${m.llegaron} llegaron${m.parados ? ` · ${m.parados} parados aquí` : ''}</em>` : ''}</button>`;
    const sigue = (sig) => '<div class="flecha">↓</div>' + dibujar(f, sig, vistos, hasta, marcas);
    if (x.tipo === 'pregunta' && x.recordatorio) html += `<div class="sin-respuesta">Si no contesta: <button type="button" class="salto" data-caja="${id}">recordatorio y plantilla</button></div>`;
    if (x.tipo === 'condicion') {
      const a = camino(f, x.si), b = camino(f, x.no), une = a.find((n) => b.includes(n));
      const abajo = '<div class="caja-fin">sigue abajo</div>';
      if (une) return html + rama('Sí', dibujar(f, x.si, vistos, une, marcas) || abajo) + rama('No', dibujar(f, x.no, vistos, une, marcas) || abajo) + sigue(une);
      // Sin punto de unión: la rama que termina pronto va a un lado y la otra sigue abajo.
      const corta = !f.nodos[f.nodos[a.at(-1)]?.sig] && a.length <= b.length ? 'si' : 'no';
      const otra = corta === 'si' ? 'no' : 'si';
      return html + rama(corta === 'si' ? 'Sí' : 'No', dibujar(f, x[corta], vistos, hasta, marcas)) + `<div class="flecha">↓ ${otra === 'si' ? 'Sí' : 'No'}</div>` + dibujar(f, x[otra], vistos, hasta, marcas);
    }
    if (x.tipo === 'pregunta' && x.dato === 'opcion') return html + x.opciones.map((o) => rama(o.t, dibujar(f, o.sig, vistos, hasta, marcas))).join('');
    return html + sigue(x.sig);
  }

  function vista() {
    if (!puedeEditar()) return '<h1>Automatización</h1><div class="panel vacio">Solo Jose y el administrador pueden ver y editar el flujo.</div>';
    const x = prueba(), c = x.clientes[0], e = c.flujo, f = borrador(), cambios = F().hayCambios(D), v = F().versionPublicada(D);
    const marcas = { medida: F().medir(D), visitados: new Set(e?.visitados || []), actual: e?.esperando ? e.nodo : null };
    const vistos = new Set();
    const hayAnterior = D.flujo.versiones.some((k) => !k.restauro && k.n < (v.restauro ?? v.n));
    const quien = { cliente: 'Tú (cliente)', ia: 'IA (simulada)', persona: 'Jose' };
    return `<h1>Automatización</h1>
      <section class="panel separa"><p><b>Publicado: versión ${v.n}</b> <span class="tenue chica">· ${esc(v.quien)} · ${CRM.reloj.texto(v.en)}${v.restauro ? ` · copia de la versión ${v.restauro}` : ''}</span><br>${cambios ? '<span class="pastilla pend">Borrador con cambios sin publicar</span>' : '<span class="pastilla si">El borrador es igual a lo publicado</span>'}</p>
        <div class="fila"><button type="button" class="boton primario" data-f="publicar" ${cambios ? '' : 'disabled'}>Publicar</button>
        <button type="button" class="boton" data-f="descartar" ${cambios ? '' : 'disabled'}>Descartar cambios</button>
        <button type="button" class="boton" data-f="regresar" ${hayAnterior ? '' : 'disabled'}>Regresar a la versión anterior</button></div>
        ${errores.length ? `<div class="alerta separa"><b>No se publicó:</b><ul>${errores.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>` : ''}</section>
      <div class="fila separa auto-pestanas">${[['diagrama', 'Diagrama'], ['probar', 'Probar']].map(([k, t]) => `<button type="button" class="boton ${pestana === k ? 'primario' : ''}" data-f="pestana" data-v="${k}">${t}</button>`).join('')}</div>
      <div class="auto separa ver-${pestana}">
        <section class="diagrama"><p class="tenue chica">Toca una cajita para cambiarla. Los números son de los clientes de la demostración.</p>
          <h2>Cuando llega un mensaje</h2>${dibujar(f, f.entradas.inicio, vistos, null, marcas)}
          <h2 class="separa">Cuando aceptan la cotización</h2>${dibujar(f, f.entradas.aceptar, vistos, null, marcas)}
          <h2 class="separa">Cuando se entrega la pieza</h2>${dibujar(f, f.entradas.entregar, vistos, null, marcas)}</section>
        <section class="panel simulador"><h2>Simulador</h2><p class="tenue chica">Prueba el borrador como si fueras el cliente. No toca a los clientes.</p>
          <div class="fila"><select data-canal>${['WhatsApp', 'Instagram', 'Facebook'].map((n) => `<option ${n === canal ? 'selected' : ''}>${n}</option>`).join('')}</select><button type="button" class="boton chico" data-f="reiniciar">Empezar de nuevo</button></div>
          <div class="charla charla-sim">${x.mensajes.map((m) => `<div class="msg ${m.de}">${m.de === 'nota' ? '' : `<small>${quien[m.de]}</small>`}${esc(m.texto)}</div>`).join('') || '<p class="tenue">Escribe el primer mensaje.</p>'}</div>
          <form class="escribir" data-sim><input name="t" placeholder="Escribir como el cliente" autocomplete="off"><button class="boton primario">Enviar</button></form>
          <div class="sugerencias">${SUGERENCIAS.map((s) => `<button type="button" class="chip" data-f="decir" data-v="${esc(s)}">${esc(s)}</button>`).join('')}</div>
          <div class="fila separa">${[[13, '+13 h'], [24, '+1 día'], [72, '+3 días']].map(([h, t]) => `<button type="button" class="boton chico" data-f="reloj" data-v="${h}">${t}</button>`).join('')}<span class="tenue chica">${CRM.reloj.texto(CRM.reloj.ahora(x))}</span></div>
          <p class="tenue chica">Pasa por: ${(e?.visitados || []).map((id) => esc(F().titulo(f.nodos[id]))).join(' → ') || '—'}</p>
          ${x.tareas.filter((t) => !t.hecha).map((t) => `<p class="alerta chica">Tarea para Jose: ${esc(t.texto)}</p>`).join('')}</section>
      </div>`;
  }

  // ---------- editar una cajita ----------
  const opcionesNodo = (sel) => '<option value="">— Fin —</option>' + Object.values(borrador().nodos).map((x) => `<option value="${x.id}" ${x.id === sel ? 'selected' : ''}>${esc(F().titulo(x))}</option>`).join('');
  const lista = (obj, sel) => Object.entries(obj).map(([k, t]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${esc(t)}</option>`).join('');
  const salidasDe = (x) => (x.tipo === 'condicion' ? [['si', 'Sí'], ['no', 'No']] : x.tipo === 'pregunta' && x.dato === 'opcion' ? x.opciones.map((o, i) => [`op${i}`, o.t]) : [['sig', 'Siguiente']]);
  function editar(id) {
    const x = borrador().nodos[id];
    if (!x || !puedeEditar()) return;
    const sel = (campo, etiquetaCampo, valor) => `<label>${etiquetaCampo}<select data-campo="${campo}">${opcionesNodo(valor)}</select></label>`;
    const texto = `<label>Texto<textarea data-campo="texto" rows="4">${esc(x.texto)}</textarea></label><div class="sugerencias">${F().VARIABLES.map((k) => `<button type="button" class="chip" data-f="variable" data-v="${k}">${k}</button>`).join('')}</div>`;
    const opcion = (o, i) => `<fieldset><legend>Opción ${i + 1}</legend><label>Nombre<input data-op="${i}" data-k="t" value="${esc(o.t)}"></label><label>Otras palabras que la eligen (separadas por coma)<input data-op="${i}" data-k="mas" placeholder="ej. me interesa, adelante"></label><label>Lleva a<select data-op="${i}" data-k="sig">${opcionesNodo(o.sig)}</select></label></fieldset>`;
    let cuerpo;
    if (x.tipo === 'mensaje') cuerpo = texto + sel('sig', 'Después sigue', x.sig);
    else if (x.tipo === 'pregunta') {
      cuerpo = texto + `<label>Qué espera saber<select data-campo="dato">${lista(F().DATOS, x.dato)}</select></label>`
        + (x.dato === 'opcion' ? x.opciones.map(opcion).join('') + '<button type="button" class="boton chico" data-f="opcion">Agregar opción</button>' : sel('sig', 'Al contestar sigue', x.sig))
        + `<label>Si no contesta: recordatorio (dentro de 24 h)<textarea data-campo="recordatorio" rows="2">${esc(borrador().nodos[x.recordatorio]?.texto || '')}</textarea></label><label>Si no contesta: plantilla (a los 3 días, solo WhatsApp)<textarea data-campo="plantilla" rows="2">${esc(borrador().nodos[x.plantilla]?.texto || '')}</textarea></label><p class="tenue chica">Cuándo salen y cuántos son lo deciden las reglas; aquí solo cambia el texto.</p>`;
    } else if (x.tipo === 'condicion') cuerpo = `<label>Condición<select data-campo="que">${lista(F().CONDICIONES, x.que)}</select></label>${sel('si', 'Si es que sí', x.si)}${sel('no', 'Si es que no', x.no)}`;
    else if (x.tipo === 'accion') cuerpo = `<label>Acción<select data-campo="que">${lista(F().ACCIONES, x.que)}</select></label>${sel('sig', 'Después sigue', x.sig)}`;
    else cuerpo = `<label>Horas de espera<input type="number" min="1" data-campo="horas" value="${x.horas}"></label>${sel('sig', 'Después sigue', x.sig)}`;
    const m = abrirCaja(`<h2>${F().TIPOS[x.tipo]}</h2>${cuerpo}
      <div class="fila fin separa"><button type="button" class="boton" data-f="cerrar">Cancelar</button><button type="button" class="boton primario" data-f="guardar">Guardar en el borrador</button></div>
      <hr><fieldset><legend>Agregar una cajita después</legend><label>En la salida<select data-nueva="salida">${salidasDe(x).map(([k, t]) => `<option value="${k}">${esc(t)}</option>`).join('')}</select></label><label>Tipo<select data-nueva="tipo">${lista(F().TIPOS, 'mensaje')}</select></label><button type="button" class="boton chico" data-f="insertar">Agregar</button></fieldset>
      <button type="button" class="boton peligro separa" data-f="eliminar">Eliminar esta cajita</button>`);
    m.dataset.nodo = id;
  }
  function abrirCaja(html) {
    const m = document.getElementById('modal');
    m.innerHTML = html;
    if (!m.open) m.showModal();
    return m;
  }
  const cerrar = () => { const m = document.getElementById('modal'); if (m.open) m.close(); };
  const nuevoId = () => 'n' + Date.now().toString(36) + Math.floor(Math.random() * 1000);
  function guardarCaja(m) {
    const n = borrador().nodos, x = n[m.dataset.nodo];
    for (const el of m.querySelectorAll('[data-campo]')) {
      const k = el.dataset.campo, val = el.value;
      if (k === 'recordatorio' || k === 'plantilla') {
        // Cambiar el texto crea una cajita propia: otras preguntas que compartían la anterior no cambian.
        if (!val.trim()) x[k] = null;
        else if (n[x[k]]?.texto !== val) { const id = nuevoId(); n[id] = { id, tipo: 'mensaje', texto: val, sig: null }; x[k] = id; }
      } else if (k === 'horas') x.horas = Math.max(1, Number(val) || 1);
      else if (['sig', 'si', 'no'].includes(k)) x[k] = val || null;
      else x[k] = val;
    }
    for (const el of m.querySelectorAll('[data-op]')) {
      const o = x.opciones[el.dataset.op], k = el.dataset.k;
      if (k === 'sig') o.sig = el.value || null;
      else if (k === 't') o.t = el.value.trim() || o.t;
      else {
        const mas = el.value.split(',').map((w) => w.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).filter(Boolean);
        if (mas.length) o.claves = [o.claves, ...mas].filter(Boolean).join('|');
      }
    }
    if (x.tipo === 'pregunta') x.opciones ||= [];
  }
  function insertar(m) {
    const n = borrador().nodos, x = n[m.dataset.nodo];
    const salida = m.querySelector('[data-nueva="salida"]').value, tipo = m.querySelector('[data-nueva="tipo"]').value;
    const op = salida.startsWith('op') ? x.opciones[Number(salida.slice(2))] : null;
    const destino = op ? op.sig : x[salida];
    const id = nuevoId();
    n[id] = tipo === 'mensaje' ? { id, tipo, texto: 'Escribe aquí el mensaje', sig: destino }
      : tipo === 'pregunta' ? { id, tipo, dato: 'opcion', texto: 'Escribe aquí la pregunta', sig: destino, recordatorio: null, plantilla: null, opciones: [{ t: 'Sí', claves: '^s[ií]|claro', sig: destino }, { t: 'No', claves: '^no\\b', sig: destino }] }
        : tipo === 'condicion' ? { id, tipo, que: 'tiene_fotos', si: destino, no: destino }
          : tipo === 'accion' ? { id, tipo, que: 'recordatorio', sig: destino }
            : { id, tipo, horas: 1, sig: destino };
    if (op) op.sig = id; else x[salida] = id;
    return id;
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
    delete f.nodos[id];
    cerrar(); listo();
  }

  document.addEventListener('click', (ev) => {
    const caja = ev.target.closest('[data-caja]');
    if (caja) return editar(caja.dataset.caja);
    const t = ev.target.closest('[data-f]');
    if (!t) return;
    const m = document.getElementById('modal'), que = t.dataset.f, v = t.dataset.v;
    if (que === 'cerrar') return cerrar();
    if (que === 'pestana') { pestana = v; return pintar(); }
    if (que === 'decir') return decir(v);
    if (que === 'reiniciar') { S = null; return pintar(); }
    if (que === 'reloj') { CRM.motor.avanzarReloj(prueba(), Number(v)); return pintar(); }
    if (!puedeEditar()) return;
    if (que === 'variable') { const a = m.querySelector('[data-campo="texto"]'); a.setRangeText(v, a.selectionStart, a.selectionEnd, 'end'); return a.focus(); }
    if (que === 'opcion') { guardarCaja(m); const x = borrador().nodos[m.dataset.nodo]; x.opciones.push({ t: 'Otra', claves: 'otra', sig: null }); guardar(); return editar(x.id); }
    if (que === 'guardar') { guardarCaja(m); errores = []; cerrar(); listo(); return avisar('Guardado en el borrador. Falta publicar.'); }
    if (que === 'insertar') { guardarCaja(m); const id = insertar(m); listo(); return editar(id); }
    if (que === 'eliminar') return eliminar(m.dataset.nodo);
    if (que === 'publicar') { const r = F().publicar(D, CRM.reloj.ahora(D), D.rol || 'Jose'); errores = r.errores || []; listo(); return avisar(r.ok ? `Publicada la versión ${r.n}.` : 'Hay algo que corregir antes de publicar.'); }
    if (que === 'descartar') { D.flujo.borrador = structuredClone(F().versionPublicada(D).flujo); errores = []; S = null; return listo(); }
    if (que === 'regresar') { const r = F().regresar(D, CRM.reloj.ahora(D), D.rol || 'Jose'); S = null; errores = []; listo(); return avisar(r.ok ? `Regresó a la versión ${r.de} (ahora es la ${r.n}).` : 'No hay una versión anterior.'); }
  });
  document.addEventListener('change', (ev) => {
    const t = ev.target;
    if (t.hasAttribute('data-canal')) { canal = t.value; S = null; return pintar(); }
  });
  document.addEventListener('submit', (ev) => {
    if (!ev.target.hasAttribute('data-sim')) return;
    ev.preventDefault();
    const texto = ev.target.t.value.trim();
    if (texto) { ev.target.t.value = ''; decir(texto); }
  });

  CRM.editor = { vista, reiniciar: () => { S = null; errores = []; } };
})();

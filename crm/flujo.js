// El diagrama de flujo de la IA: el flujo de fábrica, el motor que lo recorre, su revisión y sus versiones.
// El flujo decide qué pregunta y en qué orden. Los candados (reglas.js) quedan fuera: ninguna cajita los salta.
'use strict';
globalThis.CRM = globalThis.CRM || {};
(() => {
  const TIPOS = { mensaje: 'Mensaje de la IA', pregunta: 'Pregunta', condicion: 'Condición', accion: 'Acción', espera: 'Espera' };
  const DATOS = { servicio: 'Qué pieza y servicio', pieza: 'Marca y modelo', fotos: 'Fotos', horario: 'Horario preferido', telefono: 'Teléfono', calificacion: 'Calificación del 1 al 5', opcion: 'Escoger una opción' };
  const CONDICIONES = { cliente_conocido: '¿Ya es cliente?', en_catalogo: '¿El servicio está en el catálogo?', tiene_pieza: '¿Ya sabemos qué pieza es?', tiene_fotos: '¿Ya mandó fotos?', tiene_telefono: '¿Ya tenemos su teléfono?', fuera_de_horario: '¿Es fuera de horario?', buena_calificacion: '¿Calificó 4 o 5?' };
  const ACCIONES = { crear_prospecto: 'Crear prospecto', calificar: 'Cambiar etapa a «Calificado»', avisar_cotizar: 'Entregar el paquete para cotizar', avisar_jose: 'Pasar la conversación a una persona', tarea_cita: 'Pedir que confirmen el día (la IA sigue)', crear_pieza: 'Crear la pieza en el taller', recordatorio: 'Programar seguimiento' };
  const VARIABLES = ['{nombre}', '{negocio}', '{pieza}', '{servicio}', '{precio_desde}', '{folio}', '{especialista}'];

  function inicial() {
    const n = {};
    const m = (id, texto, sig = null) => { n[id] = { id, tipo: 'mensaje', texto, sig }; };
    const p = (id, dato, texto, sig, extra = {}) => { n[id] = { id, tipo: 'pregunta', dato, texto, sig, opciones: [], recordatorio: null, plantilla: null, ...extra }; };
    const c = (id, que, si, no) => { n[id] = { id, tipo: 'condicion', que, si, no }; };
    const a = (id, que, sig = null) => { n[id] = { id, tipo: 'accion', que, sig }; };
    a('crear', 'crear_prospecto', 'conocido');
    c('conocido', 'cliente_conocido', 'saludo_vuelta', 'saludo');
    m('saludo_vuelta', '¡Qué gusto saludarte de nuevo, {nombre}! Te escribe el equipo de {negocio}, soy su asistente automático.', 'necesidad');
    m('saludo', '¡Hola, {nombre}! Te escribe el equipo de {negocio}, soy su asistente automático.', 'necesidad');
    p('necesidad', 'servicio', '¿En qué podemos ayudarte? Cuéntanos qué pieza es y qué le pasó.', 'catalogo', { recordatorio: 'rec', plantilla: 'plant' });
    c('catalogo', 'en_catalogo', 'hay_pieza', 'fuera_msg');
    m('fuera_msg', 'Déjame revisarlo con {especialista} para darte una respuesta correcta.', 'fuera');
    a('fuera', 'avisar_jose');
    c('hay_pieza', 'tiene_pieza', 'fotos', 'pieza');
    p('pieza', 'pieza', '¿Qué marca y modelo es?', 'fotos', { recordatorio: 'rec', plantilla: 'plant' });
    p('fotos', 'fotos', 'Para revisarla necesitamos fotos: frente, atrás, detalle del daño y herrajes o cierres.', 'precio', { recordatorio: 'rec_fotos', plantilla: 'plant' });
    m('precio', 'Gracias, ya las tenemos. {servicio} desde {precio_desde}. El precio real lo confirma {especialista} al revisar tu pieza.', 'agendar');
    p('agendar', 'opcion', '¿Quieres agendar?', null, { opciones: [{ t: 'Sí', claves: '^s[ií]|claro|quiero|agend|va\\b|ok|dale', sig: 'hay_tel' }, { t: 'Todavía no', claves: '^no\\b|todav|despu[eé]s|luego|pensar', sig: 'calificar' }] });
    c('hay_tel', 'tiene_telefono', 'horario', 'telefono');
    p('telefono', 'telefono', '¿A qué número de WhatsApp te podemos contactar?', 'horario');
    p('horario', 'horario', '¿Qué día y horario te queda mejor? {especialista} te lo confirma.', 'listo');
    m('listo', '¡Listo! Le paso tus fotos a {especialista}, que revisa tu pieza y te manda la cotización.', 'paquete');
    a('paquete', 'avisar_cotizar');
    a('calificar', 'calificar', 'seguimiento');
    a('seguimiento', 'recordatorio', 'despues');
    p('despues', 'opcion', 'Sin problema. Cuando quieras agendar, escríbenos «agendar».', null, { recordatorio: 'rec', plantilla: 'plant', opciones: [{ t: 'Agendar', claves: 'agend|cita|^s[ií]', sig: 'hay_tel' }] });
    m('rec', '{nombre}, ¿pudiste ver nuestro mensaje? Aquí seguimos para ayudarte.');
    m('rec_fotos', '{nombre}, cuando puedas mándanos las fotos de tu {pieza} para poder revisarla.');
    m('plant', 'Hola {nombre}, seguimos pendientes de tu {pieza}. ¿Quieres que continuemos? Responde BAJA para no recibir más.');
    m('al_crear_msg', '¡Gracias, {nombre}! Tu pieza quedó registrada con el folio {folio}.', 'entrega');
    a('al_crear', 'crear_pieza', 'al_crear_msg');
    p('entrega', 'opcion', '¿La traes al local o la envías por paquetería?', null, { opciones: [{ t: 'Al local', claves: 'local|traigo|llevo|voy', sig: 'al_local' }, { t: 'Paquetería', claves: 'paquet|env[ií]|mand', sig: 'por_envio' }] });
    m('al_local', 'Perfecto, te esperamos. {especialista} te confirma el día.', 'avisa_entrega');
    m('por_envio', 'Perfecto. {especialista} te comparte los datos para el envío.', 'avisa_entrega');
    a('avisa_entrega', 'tarea_cita');
    p('encuesta', 'calificacion', 'Gracias por confiar en nosotros. Tu pieza {folio} quedó entregada. Del 1 al 5, ¿cómo quedaste?', 'resena');
    c('califica', 'buena_calificacion', null, 'reclamo_msg');
    m('resena', '¡Gracias por tu respuesta! Si puedes, déjanos tu reseña; nos ayuda mucho.', 'califica');
    m('reclamo_msg', 'Lamentamos que no quedaras a gusto. Te paso con {especialista} para revisarlo.', 'reclamo');
    a('reclamo', 'avisar_jose');
    return { entradas: { inicio: 'crear', aceptar: 'al_crear', entregar: 'encuesta' }, nodos: n };
  }

  // ---------- versiones ----------
  const copia = (f) => structuredClone(f);
  const nuevoRegistro = (ahora) => { const f = inicial(); return { borrador: f, publicado: 1, versiones: [{ n: 1, en: ahora, quien: 'Flujo de fábrica', flujo: copia(f) }] }; };
  const versionPublicada = (D) => D.flujo.versiones.find((v) => v.n === D.flujo.publicado);
  const activo = (D) => (D.probar_borrador ? D.flujo.borrador : versionPublicada(D).flujo);
  const hayCambios = (D) => JSON.stringify(D.flujo.borrador) !== JSON.stringify(versionPublicada(D).flujo);
  function publicar(D, ahora, quien) {
    const errores = revisar(D.flujo.borrador, D);
    if (errores.length) return { ok: false, errores };
    const n = D.flujo.versiones.at(-1).n + 1;
    D.flujo.versiones.push({ n, en: ahora, quien, flujo: copia(D.flujo.borrador) });
    D.flujo.publicado = n;
    return { ok: true, n };
  }
  // Restaurar no borra nada: la versión elegida se vuelve a publicar con un número nuevo.
  function restaurar(D, numero, ahora, quien) {
    const base = D.flujo.versiones.find((v) => v.n === numero);
    if (!base || numero === D.flujo.publicado) return { ok: false };
    const n = D.flujo.versiones.at(-1).n + 1;
    D.flujo.versiones.push({ n, en: ahora, quien, restauro: base.restauro ?? base.n, flujo: copia(base.flujo) });
    D.flujo.publicado = n;
    D.flujo.borrador = copia(base.flujo);
    return { ok: true, n, de: base.n };
  }
  function regresar(D, ahora, quien) {
    const v = versionPublicada(D), origen = v.restauro ?? v.n, i = D.flujo.versiones.indexOf(v);
    const base = D.flujo.versiones.filter((x) => !x.restauro && x.n < origen).at(-1) || D.flujo.versiones[i - 1];
    return base ? restaurar(D, base.n, ahora, quien) : { ok: false };
  }

  // ---------- revisión antes de publicar ----------
  const salidas = (x) => (x.tipo === 'condicion' ? [x.si, x.no] : x.tipo === 'pregunta' ? (x.dato === 'opcion' ? x.opciones.map((o) => o.sig) : [x.sig]) : [x.sig]);
  function revisar(f, D) {
    const errores = [], n = f.nodos, nombre = (x) => `«${titulo(x)}»`;
    const min = D.catalogo[0] || { nombre: 'Servicio', desde: 0 };
    for (const x of Object.values(n)) {
      if (['mensaje', 'pregunta'].includes(x.tipo)) {
        if (!String(x.texto || '').trim()) errores.push(`Una cajita de ${TIPOS[x.tipo]} no tiene texto.`);
        const muestra = x.texto.replace(/\{precio_desde\}/g, CRM.reglas.pesos(min.desde)).replace(/\{servicio\}/g, min.nombre).replace(/\{\w+\}/g, 'x');
        const v = CRM.reglas.revisarMensajeIA(muestra, { desde: D.catalogo.map((s) => s.desde) });
        if (!v.ok) errores.push(`${nombre(x)}: ${v.motivos.join('; ')}.`);
        const raras = (x.texto.match(/\{[^}]*\}/g) || []).filter((t) => !VARIABLES.includes(t));
        if (raras.length) errores.push(`${nombre(x)}: variable que no existe ${raras.join(', ')}.`);
      }
      if (x.tipo === 'pregunta' && x.dato === 'opcion' && !x.opciones.length) errores.push(`${nombre(x)} no tiene opciones.`);
      for (const s of salidas(x)) if (s && !n[s]) errores.push(`${nombre(x)} apunta a una cajita que ya no existe.`);
    }
    for (const s of Object.values(f.entradas)) if (!n[s]) errores.push('Falta la primera cajita de un recorrido.');
    // Una vuelta sin ninguna pregunta ni espera mandaría mensajes sin parar.
    const visto = {};
    const vuelta = (id) => {
      const x = n[id];
      if (!x || x.tipo === 'pregunta' || x.tipo === 'espera') return false;
      if (visto[id] === 1) return true;
      if (visto[id] === 2) return false;
      visto[id] = 1;
      const hay = salidas(x).some(vuelta);
      visto[id] = 2;
      return hay;
    };
    if (Object.keys(n).some(vuelta)) errores.push('Hay un círculo sin preguntas ni esperas: la IA mandaría mensajes sin parar.');
    return errores;
  }
  const corto = (t) => (t.length > 46 ? t.slice(0, 44) + '…' : t);
  function titulo(x) {
    if (!x) return '—';
    if (x.tipo === 'condicion') return CONDICIONES[x.que];
    if (x.tipo === 'accion') return ACCIONES[x.que];
    if (x.tipo === 'espera') return `Esperar ${x.horas} h`;
    return corto(x.texto || TIPOS[x.tipo]);
  }

  // ---------- variables ----------
  function rellenar(D, c, texto) {
    const M = CRM.motor, o = M.oportunidad(D, c.id), s = D.catalogo.find((x) => x.nombre === o.dano), u = o.unidad_id && M.unidad(D, o.unidad_id);
    const valores = { nombre: c.nombre.split(' ')[0] === 'Cliente' ? '' : c.nombre.split(' ')[0], negocio: D.negocio, pieza: o.pieza || 'pieza', servicio: s?.nombre || '', precio_desde: s ? CRM.reglas.pesos(s.desde) : '', folio: u?.folio || '', especialista: '{especialista}' };
    const faltan = [];
    let t = String(texto);
    if (!valores.nombre) t = t.replace(/, \{nombre\}/g, '').replace(/^\{nombre\}, ?([¿¡]*)(.)/, (_, signo, l) => signo + l.toUpperCase());
    t = t.replace(/\{(\w+)\}/g, (_, k) => { if (!valores[k] && k !== 'nombre') faltan.push(k); return valores[k] ?? ''; });
    return { texto: t.replace(/\s+([,.!?])/g, '$1'), faltan };
  }

  // ---------- el motor ----------
  const estado = (c) => (c.flujo ||= { nodo: null, esperando: false, iniciado: false, visitados: [], intentos: 0, hasta: null });
  function decir(D, c, texto) {
    const r = rellenar(D, c, texto);
    // Sin el dato real no se manda un texto a medias ni inventado: lo atiende una persona.
    if (r.faltan.length) { CRM.motor.pasarAPersona(D, c.id, `Falta un dato para contestar (${r.faltan.join(', ')})`); return false; }
    return ['libre', 'plantilla'].includes(CRM.motor.enviar(D, c.id, r.texto, { categoria: estado(c).categoria || 'respuesta' }));
  }
  const yaSabe = (D, c, x) => {
    const o = CRM.motor.oportunidad(D, c.id);
    return x.dato === 'servicio' ? !!o.dano : x.dato === 'pieza' ? !!o.pieza : x.dato === 'fotos' ? (c.fotos || 0) > 0 : x.dato === 'telefono' ? !!c.tel : false;
  };
  function condicion(D, c, que) {
    const o = CRM.motor.oportunidad(D, c.id);
    if (que === 'cliente_conocido') return D.unidades.some((u) => u.cliente_id === c.id);
    if (que === 'en_catalogo') return D.catalogo.some((s) => s.nombre === o.dano);
    if (que === 'tiene_pieza') return !!o.pieza;
    if (que === 'tiene_fotos') return (c.fotos || 0) > 0;
    if (que === 'tiene_telefono') return !!c.tel;
    if (que === 'buena_calificacion') return c.calificacion >= 4;
    return !CRM.reloj.habil(CRM.reloj.ahora(D), D.ajustes.horario);
  }
  function accion(D, c, que) {
    const M = CRM.motor, E = CRM.datos.E, o = M.oportunidad(D, c.id);
    if (que === 'crear_prospecto') M.anota(D, c.id, `Prospecto nuevo por ${c.canal}`);
    else if (que === 'calificar') { if (o.etapa < E.calificado) { o.etapa = E.calificado; M.anota(D, c.id, 'Pasó a «Calificado»'); } }
    else if (que === 'avisar_cotizar') M.paquete(D, c.id);
    else if (que === 'avisar_jose') M.pasarAPersona(D, c.id, 'Lo pide el flujo');
    else if (que === 'tarea_cita') M.tarea(D, c.id, 'cita', `Confirmar el día de recepción. ${c.entrega || ''}`.trim());
    else if (que === 'recordatorio') M.anota(D, c.id, 'Queda en seguimiento');
    // Crear la pieza exige una cotización aceptada: el flujo no puede saltarse a la persona que cotiza.
    else if (que === 'crear_pieza') { if (D.cotizaciones.some((q) => q.cliente_id === c.id && q.estado === 'aceptada' && q.oportunidad_id === o.id)) M.crearPieza(D, c.id); else M.pasarAPersona(D, c.id, 'No hay cotización aceptada'); }
  }
  function correr(D, c) {
    const f = activo(D), e = estado(c);
    for (let i = 0; i < 40 && e.nodo && !e.esperando && !c.persona; i++) {
      const x = f.nodos[e.nodo];
      if (!x) { e.nodo = null; CRM.motor.pasarAPersona(D, c.id, 'El flujo cambió y no sé por dónde seguir'); return; }
      e.visitados.push(x.id);
      if (x.tipo === 'mensaje') { if (!decir(D, c, x.texto)) return; e.nodo = x.sig; }
      else if (x.tipo === 'pregunta') {
        if (yaSabe(D, c, x)) { e.nodo = x.sig; continue; }
        if (!decir(D, c, x.texto)) return;
        e.esperando = true; e.intentos = 0;
      } else if (x.tipo === 'condicion') e.nodo = condicion(D, c, x.que) ? x.si : x.no;
      else if (x.tipo === 'accion') { accion(D, c, x.que); e.nodo = x.sig; }
      else { e.esperando = true; e.hasta = CRM.reloj.ahora(D) + x.horas * CRM.reloj.HORA; }
    }
  }
  function empezar(D, c, entrada = 'inicio', categoria = 'respuesta') {
    const e = estado(c);
    Object.assign(e, { nodo: activo(D).entradas[entrada], esperando: false, iniciado: true, hasta: null, categoria });
    correr(D, c);
  }
  // Respuesta del cliente a la pregunta en curso. Devuelve falso si no había ninguna.
  function responder(D, c, texto) {
    const e = estado(c), x = e.nodo && activo(D).nodos[e.nodo];
    if (!x || !e.esperando) return false;
    const seguir = (sig) => { e.categoria = 'respuesta'; e.nodo = sig; e.esperando = false; e.hasta = null; correr(D, c); return true; };
    if (x.tipo === 'espera') return seguir(x.sig);
    const M = CRM.motor, o = M.oportunidad(D, c.id), repetir = (frase, motivo) => {
      if (e.intentos++ >= 1) M.pasarAPersona(D, c.id, motivo, 'Para ayudarte mejor, te paso con {especialista}.');
      else M.enviar(D, c.id, frase);
      return true;
    };
    if (x.dato === 'servicio') return o.dano ? seguir(x.sig) : repetir(o.pieza ? `¿Qué le pasó a tu ${o.pieza}?` : '¿Qué le pasó a tu pieza?', 'No identifiqué el servicio (puede estar fuera de catálogo)');
    if (x.dato === 'pieza') { o.pieza ||= texto.replace(/^es (un|una)? ?/i, '').slice(0, 40); return seguir(x.sig); }
    if (x.dato === 'fotos') return (c.fotos || 0) > 0 ? seguir(x.sig) : repetir('Claro. Cuando puedas, mándanos las fotos para revisarla.', 'No pudo mandar fotos');
    if (x.dato === 'telefono') {
      const d = texto.replace(/\D/g, '');
      if (d.length >= 8) { c.tel = texto.trim(); return seguir(x.sig); }
      return e.intentos++ >= 1 ? seguir(x.sig) : (M.enviar(D, c.id, '¿Me lo escribes con sus números, por favor?'), true);
    }
    if (x.dato === 'calificacion') {
      const n = Number(texto.match(/\b[1-5]\b/)?.[0]) || (/excelente|muy bien|encant|perfect/i.test(texto) ? 5 : /\bmal\b|p[eé]sim/i.test(texto) ? 1 : 0);
      if (!n) return repetir('¿Me das un número del 1 al 5?', 'No entendí su calificación');
      c.calificacion = n;
      M.anota(D, c.id, `Calificó ${n} de 5`);
      return seguir(x.sig);
    }
    if (x.dato === 'opcion' && /paquet|local|traigo|llevo|env[ií]|mand/i.test(texto)) c.entrega = texto.slice(0, 80);
    if (x.dato === 'horario') { c.horario = texto.slice(0, 80); return seguir(x.sig); }
    const op = x.opciones.find((k) => new RegExp(k.claves || k.t, 'i').test(texto.trim()));
    return op ? seguir(op.sig) : repetir(`${x.opciones.map((k) => k.t).join(' o ')}: ¿cuál prefieres?`, 'No entendí su respuesta');
  }

  // Cuántos clientes llegaron a cada cajita y cuántos siguen parados ahí.
  function medir(D) {
    const r = {};
    const de = (id) => (r[id] ||= { llegaron: 0, parados: 0 });
    for (const c of D.clientes) {
      if (!c.flujo) continue;
      for (const id of new Set(c.flujo.visitados)) de(id).llegaron++;
      if (c.flujo.nodo && c.flujo.esperando) de(c.flujo.nodo).parados++;
    }
    return r;
  }

  CRM.flujo = { TIPOS, DATOS, CONDICIONES, ACCIONES, VARIABLES, inicial, nuevoRegistro, versionPublicada, activo, hayCambios, publicar, regresar, restaurar, revisar, salidas, titulo, rellenar, estado, correr, empezar, responder, medir };
})();

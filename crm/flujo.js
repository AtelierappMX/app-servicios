// El diagrama de flujo de la IA: el flujo de fábrica, el motor que lo recorre, su revisión y sus versiones.
// El flujo decide qué pregunta y en qué orden. Los candados (reglas.js) quedan fuera: ninguna cajita los salta.
'use strict';
globalThis.CRM = globalThis.CRM || {};
(() => {
  const TIPOS = { mensaje: 'Mensaje de la IA', pregunta: 'Pregunta', condicion: 'Condición', accion: 'Acción', espera: 'Espera' };
  const DATOS = { nombre: 'Su nombre', servicio: 'Qué pieza y servicio', pieza: 'Marca y modelo', fotos: 'Fotos', horario: 'Horario preferido', telefono: 'Teléfono', calificacion: 'Calificación del 1 al 5', opcion: 'Escoger una opción' };
  const CONDICIONES = { cliente_conocido: '¿Ya es cliente?', en_catalogo: '¿El servicio está en el catálogo?', tiene_pieza: '¿Ya sabemos qué pieza es?', tiene_fotos: '¿Ya mandó fotos?', tiene_telefono: '¿Ya tenemos su teléfono?', fuera_de_horario: '¿Es fuera de horario?', buena_calificacion: '¿Calificó 4 o 5?', nombre_claro: '¿Ya conocemos su nombre?', tiene_modo: '¿Ya eligió cómo entregará su pieza?', quiere_envio: '¿Eligió enviar su pieza?', estado_recibida: '¿La pieza acaba de recibirse?', estado_lista: '¿La pieza está lista?', estado_enviada: '¿La pieza se envió de regreso?' };
  const ACCIONES = { crear_prospecto: 'Crear prospecto', calificar: 'Cambiar etapa a «Calificado»', avisar_cotizar: 'Entregar el paquete para cotizar', avisar_jose: 'Pasar la conversación a una persona', tarea_cita: 'Pedir que confirmen el día (la IA sigue)', crear_pieza: 'Crear la pieza en el taller', recordatorio: 'Programar seguimiento', avisar_envio: 'Pasar a {especialista} para coordinar el envío' };
  const VARIABLES = ['{nombre}', '{negocio}', '{pieza}', '{servicio}', '{precio_desde}', '{folio}', '{especialista}', '{saludo_hora}', '{horario}'];

  function inicial() {
    const n = {};
    const m = (id, texto, sig = null) => { n[id] = { id, tipo: 'mensaje', texto, sig }; };
    const p = (id, dato, texto, sig, extra = {}) => { n[id] = { id, tipo: 'pregunta', dato, texto, sig, opciones: [], recordatorio: null, plantilla: null, ...extra }; };
    const c = (id, que, si, no) => { n[id] = { id, tipo: 'condicion', que, si, no }; };
    const a = (id, que, sig = null, extra = {}) => { n[id] = { id, tipo: 'accion', que, sig, ...extra }; };
    // Palabras que eligen cada opción (con comas). Se comparan sin acentos y como palabras completas.
    const SI = 'sí, claro, va, ok, agendar, adelante, por favor, quiero', NO = 'todavía no, luego, después, lo pienso, pensarlo, más adelante, por ahora no';
    const LOCAL = 'local, atelier, la traigo, traigo, voy, paso, llevo, personalmente', ENVIO = 'paquetería, envío, enviarla, la envío, mando, mensajería';

    // ----- cuando llega un mensaje -----
    a('crear', 'crear_prospecto', 'conocido');
    c('conocido', 'cliente_conocido', 'saludo_vuelta', 'saludo');
    m('saludo_vuelta', 'Qué gusto saludarle de nuevo, {nombre}. Le escribe el equipo de {negocio}, con el apoyo de nuestro asistente virtual.', 'hora');
    m('saludo', '{saludo_hora}, {nombre}. Le escribe el equipo de {negocio}, con el apoyo de nuestro asistente virtual.', 'hora');
    c('hora', 'fuera_de_horario', 'msg_horario', 'alta');
    m('msg_horario', 'Nuestro horario de atención es {horario}. Con gusto continuamos por este medio; {especialista} le responderá dentro de ese horario.', 'alta');
    c('alta', 'cliente_conocido', 'necesidad', 'nombre_ok');
    c('nombre_ok', 'nombre_claro', 'necesidad', 'quien');
    p('quien', 'nombre', '¿Con quién tenemos el gusto de hablar?', 'mucho_gusto', { recordatorio: 'rec_nombre', plantilla: 'plant' });
    m('mucho_gusto', 'Mucho gusto, {nombre}.', 'necesidad');
    p('necesidad', 'servicio', '¿En qué podemos atenderle? Cuéntenos, por favor, qué pieza es y qué le ocurrió.', 'catalogo', { recordatorio: 'rec', plantilla: 'plant' });
    c('catalogo', 'en_catalogo', 'hay_pieza', 'fuera_msg');
    m('fuera_msg', 'Permítame consultarlo con {especialista}, para ofrecerle una respuesta precisa.', 'fuera');
    a('fuera', 'avisar_jose');
    c('hay_pieza', 'tiene_pieza', 'hay_fotos', 'pieza');
    p('pieza', 'pieza', '¿Podría indicarnos la marca y el modelo de su pieza?', 'hay_fotos', { recordatorio: 'rec_pieza', plantilla: 'plant' });
    c('hay_fotos', 'tiene_fotos', 'precio', 'fotos');
    p('fotos', 'fotos', 'Para realizar la valoración de su pieza, le agradeceremos algunas fotografías: frente, reverso, detalle del daño y herrajes o cierres. Puede enviarlas por este medio.', 'precio', { recordatorio: 'rec_fotos', plantilla: 'plant' });
    m('precio', 'Agradecemos sus fotografías. {servicio} desde {precio_desde}. El precio final lo confirmará {especialista} tras la valoración de su pieza.', 'agendar');
    p('agendar', 'opcion', '¿Desea que agendemos la recepción de su pieza?', null, { recordatorio: 'rec_agendar', plantilla: 'plant', opciones: [{ t: 'Sí', claves: SI, sig: 'hay_tel' }, { t: 'Todavía no', claves: NO, sig: 'calificar' }] });
    c('hay_tel', 'tiene_telefono', 'modo', 'telefono');
    p('telefono', 'telefono', '¿Nos permite un número de WhatsApp para poder contactarle?', 'modo', { recordatorio: 'rec_tel', plantilla: 'plant' });
    p('modo', 'opcion', '¿Le resulta más cómodo traer su pieza a nuestro atelier o prefiere enviarla?', null, { recordatorio: 'rec_modo', plantilla: 'plant', opciones: [{ t: 'La traigo', claves: LOCAL, sig: 'horario' }, { t: 'La envío', claves: ENVIO, sig: 'msg_envio' }] });
    p('horario', 'horario', '¿Qué día y en qué horario le resultaría conveniente? {especialista} se lo confirmará.', 'listo', { recordatorio: 'rec_horario', plantilla: 'plant' });
    m('listo', 'Gracias. Hemos hecho llegar sus fotografías a {especialista}, quien realizará la valoración de su pieza y le enviará la cotización.', 'paquete');
    a('paquete', 'avisar_cotizar');
    // Envío: lo coordina una persona. El asistente confirma la opción y le pasa la conversación con el resumen.
    m('msg_envio', 'Con mucho gusto. {especialista} coordinará personalmente con usted los detalles del envío: dirección, empaque y guías de ida y de regreso.', 'envio_paquete');
    a('envio_paquete', 'avisar_cotizar', 'envio_pasa');
    a('envio_pasa', 'avisar_envio');
    a('calificar', 'calificar', 'seguimiento');
    a('seguimiento', 'recordatorio', 'despues', { horas: 20, texto: '{nombre}, quedamos atentos para agendar la recepción de su pieza cuando usted lo desee.' });
    p('despues', 'opcion', 'Con gusto. Cuando desee agendar, bastará con escribirnos «agendar».', null, { plantilla: 'plant', opciones: [{ t: 'Agendar', claves: 'agendar, cita, sí, ahora', sig: 'hay_tel' }] });
    // ----- recordatorios (dentro de 24 h) y plantilla (a los 3 días, solo WhatsApp) -----
    m('rec', '{nombre}, quedamos a sus órdenes para continuar con su pieza cuando usted lo disponga.');
    m('rec_nombre', 'Quedamos atentos, cuando lo desee con gusto continuamos. ¿Nos permite su nombre?');
    m('rec_pieza', '{nombre}, cuando le resulte conveniente, ¿nos indicaría la marca y el modelo de su pieza para continuar?');
    m('rec_fotos', '{nombre}, cuando le resulte conveniente, le agradeceremos las fotografías de su {pieza} para realizar su valoración.');
    m('rec_agendar', '{nombre}, ¿desea que agendemos la recepción de su {pieza}? Quedamos a sus órdenes.');
    m('rec_tel', '{nombre}, para continuar con su pieza, ¿nos permitiría un número de contacto? Quedamos a sus órdenes.');
    m('rec_modo', '{nombre}, ¿prefiere traer su {pieza} a nuestro atelier o enviarla? Quedamos a sus órdenes.');
    m('rec_horario', '{nombre}, ¿qué día y horario le resultarían convenientes para atender su pieza? {especialista} se lo confirmará.');
    m('rec_calif', '{nombre}, nos permitimos preguntarle: del 1 al 5, ¿cómo valora su experiencia con nosotros? Se lo agradeceremos mucho.');
    m('plant', 'Buenas tardes, {nombre}. Le escribimos de {negocio} para saber si desea continuar con su {pieza}. Responda BAJA si prefiere no recibir más mensajes.');

    // ----- cuando aceptan la cotización -----
    m('al_crear_msg', 'Gracias, {nombre}. Su pieza quedó registrada con el folio {folio}.', 'tiene_modo');
    a('al_crear', 'crear_pieza', 'al_crear_msg');
    c('tiene_modo', 'tiene_modo', 'quiere_envio', 'entrega');
    c('quiere_envio', 'quiere_envio', 'por_envio', 'al_local');
    p('entrega', 'opcion', '¿Le resulta más cómodo traer su pieza a nuestro atelier o prefiere enviarla?', null, { recordatorio: 'rec_modo', plantilla: 'plant', opciones: [{ t: 'La traigo', claves: LOCAL, sig: 'al_local' }, { t: 'La envío', claves: ENVIO, sig: 'por_envio' }] });
    m('al_local', 'Perfecto, le esperamos en nuestro atelier. {especialista} le confirmará el día.', 'avisa_entrega');
    m('por_envio', 'Con mucho gusto. {especialista} coordinará personalmente con usted dirección, empaque y guías de envío.', 'envio_pasa2');
    a('envio_pasa2', 'avisar_envio');
    a('avisa_entrega', 'tarea_cita');

    // ----- cuando cambia el estado de la pieza o se envía -----
    c('est_in', 'estado_recibida', 'est_recibida', 'est_l');
    m('est_recibida', '{saludo_hora}, {nombre}. Le confirmamos que hemos recibido su {pieza} en nuestro atelier, con el folio {folio}. Le mantendremos al tanto de cada etapa.');
    c('est_l', 'estado_lista', 'est_lista', 'est_e');
    m('est_lista', '{nombre}, su {pieza}, folio {folio}, se encuentra lista. {especialista} coordinará con usted la entrega.');
    c('est_e', 'estado_enviada', 'est_enviada', null);
    m('est_enviada', '{nombre}, su {pieza}, folio {folio}, ha sido enviada de regreso. {especialista} le compartirá la guía de rastreo.');

    // ----- cuando se entrega la pieza -----
    p('encuesta', 'calificacion', 'Agradecemos que nos haya confiado su pieza {folio}, ya entregada. Del 1 al 5, ¿cómo valora su experiencia con nosotros?', 'califica', { recordatorio: 'rec_calif', plantilla: 'plant' });
    c('califica', 'buena_calificacion', 'resena', 'reclamo_msg');
    m('resena', 'Muchas gracias por su valoración. Si lo desea, nos honraría con una reseña: para nosotros es muy valiosa.');
    m('reclamo_msg', 'Lamentamos que su experiencia no haya sido la esperada. {especialista} atenderá personalmente su caso.', 'reclamo');
    a('reclamo', 'avisar_jose');
    return { entradas: { inicio: 'crear', aceptar: 'al_crear', estado: 'est_in', entregar: 'encuesta' }, nodos: n };
  }

  // Un flujo guardado antes de que existiera un recorrido recibe los pasos de fábrica que le faltan (no toca lo que ya editó).
  function completar(f) {
    const base = inicial();
    for (const k of Object.keys(base.entradas)) {
      if (f.entradas[k] && f.nodos[f.entradas[k]]) continue;
      const visto = new Set(), ir = (id) => {
        if (!id || visto.has(id) || !base.nodos[id]) return;
        visto.add(id);
        const x = base.nodos[id];
        if (!f.nodos[id]) f.nodos[id] = structuredClone(x);
        for (const s of [...salidas(x), x.recordatorio, x.plantilla]) ir(s);
      };
      ir(base.entradas[k]); f.entradas[k] = base.entradas[k];
    }
    return f;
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
      if (x.tipo === 'accion' && x.que === 'recordatorio') {
        if (!(Number(x.horas) >= 1 && Number(x.horas) <= 23)) errores.push(`${nombre(x)}: las horas del seguimiento van de 1 a 23 (dentro de la ventana de 24 horas).`);
        const v = CRM.reglas.revisarMensajeIA(String(x.texto || '').replace(/\{\w+\}/g, 'x'), { desde: D.catalogo.map((s) => s.desde) });
        if (!v.ok) errores.push(`${nombre(x)}: ${v.motivos.join('; ')}.`);
      }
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
    if (x.tipo === 'accion') return x.que === 'recordatorio' ? `Programar seguimiento a las ${x.horas || 20} h` : ACCIONES[x.que];
    if (x.tipo === 'espera') return `Esperar ${x.horas} h`;
    return corto(x.texto || TIPOS[x.tipo]);
  }

  // ---------- variables ----------
  function rellenar(D, c, texto) {
    const M = CRM.motor, R = CRM.reglas, o = M.oportunidad(D, c.id), s = D.catalogo.find((x) => x.nombre === o.dano);
    const u = c.estadoUnidad ? M.unidad(D, c.estadoUnidad) : o.unidad_id && M.unidad(D, o.unidad_id);
    const valores = { nombre: R.nombreClaro(c.nombre) ? R.primerNombre(c.nombre) : '', negocio: D.negocio, pieza: (c.estadoUnidad && u?.marca_modelo) || o.pieza || 'pieza', servicio: s?.nombre || '', precio_desde: s ? R.pesos(s.desde) : '', folio: u?.folio || '',
      especialista: '{especialista}', saludo_hora: R.saludoHora(CRM.reloj.ahora(D)), horario: D.ajustes.horario.definido ? R.horarioTexto(D.ajustes.horario) : '' };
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
    if (r.faltan.length) {
      // Sin precio de catálogo no se inventa: se dice quién lo confirma y la captura sigue.
      if (r.faltan.every((k) => k === 'precio_desde' || k === 'servicio')) return ['libre', 'plantilla'].includes(CRM.motor.enviar(D, c.id, 'Agradecemos la información. El precio lo confirmará {especialista} tras la valoración de su pieza.', { categoria: estado(c).categoria || 'respuesta' }));
      CRM.motor.pasarAPersona(D, c.id, `Falta un dato para contestar (${r.faltan.join(', ')})`); return false;
    }
    return ['libre', 'plantilla'].includes(CRM.motor.enviar(D, c.id, r.texto, { categoria: estado(c).categoria || 'respuesta' }));
  }
  const yaSabe = (D, c, x) => {
    const o = CRM.motor.oportunidad(D, c.id);
    return x.dato === 'servicio' ? !!o.dano : x.dato === 'pieza' ? !!(o.modelo || (!o.marca && o.pieza)) : x.dato === 'fotos' ? (c.fotos || 0) > 0 : x.dato === 'telefono' ? !!c.tel : x.dato === 'nombre' ? CRM.reglas.nombreClaro(c.nombre) || !!c.nombrePedido : false;
  };
  function condicion(D, c, que) {
    const o = CRM.motor.oportunidad(D, c.id);
    if (que === 'cliente_conocido') return D.unidades.some((u) => u.cliente_id === c.id);
    if (que === 'en_catalogo') return D.catalogo.some((s) => s.nombre === o.dano);
    // Si solo se sabe la marca, todavía falta el modelo: se pregunta antes de pasar el paquete.
    if (que === 'tiene_pieza') return !!(o.modelo || (!o.marca && o.pieza));
    if (que === 'tiene_fotos') return (c.fotos || 0) > 0;
    if (que === 'tiene_telefono') return !!c.tel;
    if (que === 'buena_calificacion') return c.calificacion >= 4;
    if (que === 'nombre_claro') return CRM.reglas.nombreClaro(c.nombre) || !!c.nombrePedido;
    if (que === 'tiene_modo') return !!c.entrega || !!o.envio;
    if (que === 'quiere_envio') return !!o.envio || /env[ií]|paquet/i.test(c.entrega || '');
    if (que.startsWith('estado_')) return c.estadoNuevo === que.slice(7);
    return !CRM.reloj.habil(CRM.reloj.ahora(D), D.ajustes.horario);
  }
  function accion(D, c, que, x = {}) {
    const M = CRM.motor, E = CRM.datos.E, o = M.oportunidad(D, c.id);
    if (que === 'crear_prospecto') M.anota(D, c.id, `Prospecto nuevo por ${c.canal}`);
    else if (que === 'calificar') { if (o.etapa < E.calificado) { o.etapa = E.calificado; M.anota(D, c.id, 'Pasó a «Calificado»'); } }
    else if (que === 'avisar_cotizar') M.paquete(D, c.id);
    else if (que === 'avisar_jose') { if (x.id === 'fuera') M.tarea(D, c.id, 'duda', `Servicio fuera de catálogo: ${o.dano || 'ver conversación'}`); else M.pasarAPersona(D, c.id, 'Lo pide el flujo'); }
    else if (que === 'tarea_cita') M.tarea(D, c.id, 'cita', `Confirmar el día de recepción. ${c.entrega || ''}`.trim());
    else if (que === 'recordatorio') { c.seguimiento = { horas: Math.min(23, Math.max(1, Number(x.horas) || 20)), texto: String(x.texto || '') }; M.anota(D, c.id, `Queda en seguimiento (recordatorio a las ${c.seguimiento.horas} h)`); }
    else if (que === 'avisar_envio') { o.envio = true; c.entrega = 'La envío'; M.tarea(D, c.id, 'envio', `Coordinar envío: dirección, empaque, guía de ida, recepción y guía de regreso. ${M.resumen(D, c.id)}`); }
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
      else if (x.tipo === 'accion') { accion(D, c, x.que, x); e.nodo = x.id === 'fuera' && !c.persona && f.nodos.hay_pieza ? 'hay_pieza' : x.sig; }
      else { e.esperando = true; e.hasta = CRM.reloj.ahora(D) + x.horas * CRM.reloj.HORA; }
    }
  }
  function empezar(D, c, entrada = 'inicio', categoria = 'respuesta') {
    const e = estado(c);
    if (!activo(D).entradas[entrada]) return;
    Object.assign(e, { nodo: activo(D).entradas[entrada], esperando: false, iniciado: true, hasta: null, categoria });
    correr(D, c);
  }
  // ¿La respuesta elige esta opción? Palabras con comas (sin acentos, palabra completa); un valor con símbolos de expresión regular sigue valiendo.
  function opcionCoincide(o, texto) {
    const claves = String(o.claves || '');
    if (/[\\^$|()[\]?*+]/.test(claves)) return new RegExp(claves, 'i').test(texto.trim());
    const sa = CRM.reglas.sinAcentos, palabras = [o.t, ...claves.split(',')].map((w) => sa(w).trim()).filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    return !!palabras.length && new RegExp(`(?<![a-z0-9ñ])(${palabras.join('|')})(?![a-z0-9ñ])`).test(sa(texto));
  }
  // Respuesta del cliente a la pregunta en curso. Devuelve falso si no había ninguna.
  function responder(D, c, texto) {
    const e = estado(c), x = e.nodo && activo(D).nodos[e.nodo];
    if (!x || !e.esperando) return false;
    const seguir = (sig) => { e.categoria = 'respuesta'; e.nodo = sig; e.esperando = false; e.hasta = null; correr(D, c); return true; };
    if (x.tipo === 'espera') return seguir(x.sig);
    const M = CRM.motor, o = M.oportunidad(D, c.id), repetir = (frase, motivo) => {
      // A la segunda no se atora ni se abandona: queda anotado y la conversación sigue.
      if (e.intentos++ >= 1) { M.tarea(D, c.id, 'duda', `${motivo}. Respondió: «${texto.slice(0, 120)}»`); if (x.dato === 'servicio') o.dano = texto.slice(0, 60); return seguir(x.sig); }
      M.enviar(D, c.id, frase);
      return true;
    };
    if (x.dato === 'servicio') return o.dano ? seguir(x.sig) : repetir(o.pieza ? `¿Qué le ocurrió a su ${o.pieza}?` : '¿Qué le ocurrió a su pieza?', 'No identifiqué el servicio (puede estar fuera de catálogo)');
    if (x.dato === 'pieza') {
      const p = CRM.reglas.pieza(texto, true);
      for (const k of ['marca', 'modelo', 'tipo']) if (p[k] && !o[k]) o[k] = p[k];
      o.pieza ||= [p.marca, p.modelo].filter(Boolean).join(' ') || texto.replace(/^es (un|una)? ?/i, '').slice(0, 40);
      return seguir(x.sig);
    }
    if (x.dato === 'fotos') return (c.fotos || 0) > 0 ? seguir(x.sig) : repetir('Con gusto. Cuando le resulte conveniente, puede enviarnos las fotografías para realizar la valoración.', 'No pudo mandar fotos');
    if (x.dato === 'telefono') {
      const d = texto.replace(/\D/g, '');
      if (d.length >= 8) { c.tel = texto.trim(); return seguir(x.sig); }
      return e.intentos++ >= 1 ? seguir(x.sig) : (M.enviar(D, c.id, '¿Me lo escribe con sus números, por favor?'), true);
    }
    if (x.dato === 'calificacion') {
      const n = Number(texto.match(/\b[1-5]\b/)?.[0]) || (/excelente|muy bien|encant|perfect/i.test(texto) ? 5 : /\bmal\b|p[eé]sim/i.test(texto) ? 1 : 0);
      if (!n) return repetir('¿Podría indicarme un número del 1 al 5?', 'No entendí su calificación');
      c.calificacion = n;
      M.anota(D, c.id, `Calificó ${n} de 5`);
      return seguir(x.sig);
    }
    if (x.dato === 'nombre') {
      const dado = texto.trim().replace(/^(hola|buen\w+)[,.!\s]+/i, '').replace(/^(soy|me llamo|mi nombre es|habla|le habla|con|es)\s+/i, '').replace(/[.,!¡¿?]+$/, '').trim().split(/\s+/).slice(0, 4).join(' ');
      if (CRM.reglas.nombreClaro(dado)) {
        c.nombre = dado.split(' ').map((w) => (w === w.toLowerCase() ? w.charAt(0).toUpperCase() + w.slice(1) : w)).join(' ');
        c.nombrePedido = true; c.nombreNuevo = true;
        M.anota(D, c.id, `Dio su nombre: ${c.nombre}`);
        return seguir(x.sig);
      }
      if (e.intentos++ >= 1) { c.nombrePedido = true; return seguir(x.sig); }
      M.enviar(D, c.id, '¿Me permite su nombre, por favor?');
      return true;
    }
    if (x.dato === 'horario') { c.horario = texto.slice(0, 80); return seguir(x.sig); }
    const op = x.opciones.find((k) => opcionCoincide(k, texto));
    if (op && /traigo|env[ií]o/i.test(op.t)) c.entrega = op.t;
    return op ? seguir(op.sig) : repetir(`${x.opciones.map((k) => k.t).join(' o ')}: ¿cuál prefiere?`, 'No entendí su respuesta');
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

  CRM.flujo = { completar, opcionCoincide, TIPOS, DATOS, CONDICIONES, ACCIONES, VARIABLES, inicial, nuevoRegistro, versionPublicada, activo, hayCambios, publicar, regresar, restaurar, revisar, salidas, titulo, rellenar, estado, correr, empezar, responder, medir };
})();

// Mensajes, agente simulado, cotizaciones y taller de prueba. No toca la pantalla.
// Todo lo que sale pasa por las reglas (reglas.js). El orden de las preguntas lo pone el flujo (flujo.js).
// El agente entiende por palabras clave: no es inteligencia artificial real.
'use strict';
globalThis.CRM = globalThis.CRM || {};
(() => {
  const R = CRM.reglas, F = () => CRM.flujo, { HORA, DIA, habil, ahora: reloj, texto: fechaTexto } = CRM.reloj;
  const { E, ESTATUS, estatusDe, estatusTipo } = CRM.datos;

  const cliente = (D, id) => D.clientes.find((c) => c.id === id);
  const oportunidad = (D, id) => D.oportunidades.filter((o) => o.cliente_id === id).at(-1);
  const unidad = (D, id) => D.unidades.find((u) => u.id === id);
  const chat = (D, id) => D.mensajes.filter((m) => m.cliente_id === id);
  const ultimoDelCliente = (D, id) => chat(D, id).filter((m) => m.de === 'cliente').at(-1)?.en || null;
  const cotizacionDe = (D, id) => D.cotizaciones.filter((q) => q.cliente_id === id && q.oportunidad_id === oportunidad(D, id).id).at(-1) || null;
  const vigente = (D, q) => !!q && q.estado === 'enviada' && reloj(D) < q.vence_en;
  const anota = (D, id, que) => D.eventos.push({ cliente_id: id, que, en: reloj(D) });
  const nota = (D, id, texto) => D.mensajes.push({ cliente_id: id, de: 'nota', texto, en: reloj(D) });
  const registrar = (D, id, clase, texto, motivo) => D.envios.push({ en: reloj(D), cliente_id: id, canal: cliente(D, id).canal, clase, texto, motivo });
  function tarea(D, id, tipo, texto) {
    const ya = D.tareas.find((t) => !t.hecha && t.cliente_id === id && t.tipo === tipo);
    if (ya) return ya;
    // Lo delicado va primero en la lista del equipo.
    const alta = tipo === 'garantia' || /molesto|reclam|autenticidad|negociaci|alto valor/i.test(texto.split('.')[0]);
    const t = { id: 't' + (D.tareas.length + 1), cliente_id: id, tipo, texto, en: reloj(D), hecha: false, prioridad: alta ? 'alta' : 'normal' };
    D.tareas.push(t);
    return t;
  }
  const cerrarTareas = (D, id, tipo) => D.tareas.filter((t) => t.cliente_id === id && (!tipo || t.tipo === tipo)).forEach((t) => { t.hecha = true; });

  // Única puerta de salida. Devuelve 'libre', 'plantilla', 'tarea' o 'no'.
  function enviar(D, id, texto, { quien = 'ia', categoria = 'respuesta', importes = [], fechaDelSistema = false } = {}) {
    const c = cliente(D, id);
    texto = R.conEspecialista(texto, D.ajustes.especialista);
    if (quien === 'ia') {
      // Candado: el primer mensaje siempre dice que es un asistente automático, aunque alguien edite el saludo.
      if (!chat(D, id).some((m) => m.de === 'ia') && !/asistente autom[aá]tico/i.test(texto)) texto = `Soy el asistente automático de ${D.negocio}. ${texto}`;
      const v = R.revisarMensajeIA(texto, { desde: D.catalogo.map((s) => s.desde), importes, fechaDelSistema });
      if (!v.ok) { registrar(D, id, 'bloqueado', texto, v.motivos.join('; ')); pasarAPersona(D, id, 'Mensaje bloqueado por las reglas'); return 'no'; }
    }
    const p = R.politica({ canal: c.canal, ultimoClienteEn: ultimoDelCliente(D, id), ahora: reloj(D), quien, categoria, consentimiento: c.consentimiento, baja: c.baja });
    if (p.como === 'libre' || p.como === 'plantilla') {
      D.mensajes.push({ cliente_id: id, de: quien, texto, en: reloj(D), como: p.como });
      registrar(D, id, p.como, texto, p.motivo);
    } else {
      registrar(D, id, p.como === 'tarea' ? 'tarea' : 'no enviado', texto, p.motivo);
      if (p.como === 'tarea') tarea(D, id, 'avisar', `Avisarle tú (${p.motivo}): ${texto}`);
      nota(D, id, `No se envió: ${p.motivo}`);
    }
    return p.como;
  }

  function pasarAPersona(D, id, motivo, frase) {
    const c = cliente(D, id);
    if (frase) enviar(D, id, frase + (habil(reloj(D), D.ajustes.horario) ? '' : ' {especialista} te confirma en horario laboral.'));
    if (c.persona) return;
    c.persona = true;
    nota(D, id, 'La IA dejó de responder: ' + motivo);
    anota(D, id, 'Pasó a una persona: ' + motivo);
    tarea(D, id, 'responder', `Responder: ${motivo}. ${resumen(D, id)}`);
  }

  // Lo que necesita saber quien atiende, sin leer toda la conversación.
  function resumen(D, id) {
    const c = cliente(D, id), o = oportunidad(D, id), s = D.catalogo.find((x) => x.nombre === o.dano);
    const piezas = D.unidades.filter((u) => u.cliente_id === id).map((u) => `${u.folio} ${u.marca_modelo} (${estatusDe(u).nombre})`);
    return [`Pieza: ${o.pieza || 'sin saber'}`, `Servicio: ${o.dano || 'sin saber'}`, s && `Precio «desde» del catálogo: ${R.pesos(s.desde)}`,
      `Fotos: ${c.fotos || 0}`, c.horario && `Prefiere: ${c.horario}`, `Contacto: ${c.tel || 'sin teléfono'} (${c.canal})`, piezas.length && `Historial: ${piezas.join(', ')}`].filter(Boolean).join(' · ');
  }
  // Paquete para cotizar: la IA sigue contestando lo sencillo mientras alguien lo revisa.
  function paquete(D, id) {
    const o = oportunidad(D, id);
    o.etapa = E.porCotizar;
    o.paquete = resumen(D, id);
    cerrarTareas(D, id, 'cotizar');
    tarea(D, id, 'cotizar', `Cotizar. ${o.paquete}`);
    anota(D, id, 'Paquete entregado para cotizar');
    nota(D, id, 'Paquete para cotizar: ' + o.paquete);
  }

  // ---------- cotización: la envía una persona ----------
  function cotizar(D, id, { total, servicios, dias_trabajo, vigencia_dias }) {
    const o = oportunidad(D, id), dias = Number(vigencia_dias) || D.ajustes.vigencia_dias;
    const anticipo = R.anticipoDe(total, D.ajustes.anticipo), vence = reloj(D) + dias * DIA;
    const hasta = new Date(vence).toLocaleDateString('es-MX', { day: 'numeric', month: 'long' });
    const como = enviar(D, id, `Tu cotización: ${servicios.join(', ')}. Total ${R.pesos(total)}${anticipo === null ? '' : `, anticipo ${R.pesos(anticipo)}`}.${dias_trabajo ? ` Tiempo estimado: ${dias_trabajo} días.` : ''} Vigente hasta el ${hasta}.`, { quien: 'persona', categoria: 'utilidad' });
    if (como !== 'libre' && como !== 'plantilla') return como;
    D.cotizaciones.filter((q) => q.cliente_id === id && q.estado === 'enviada').forEach((q) => { q.estado = 'reemplazada'; });
    D.cotizaciones.push({ id: 'q' + (D.cotizaciones.length + 1), cliente_id: id, oportunidad_id: o.id, total, servicios, dias_trabajo: dias_trabajo || null, creada_en: reloj(D), vence_en: vence, estado: 'enviada' });
    Object.assign(o, { total, servicios, etapa: E.cotizado });
    cerrarTareas(D, id, 'cotizar'); cerrarTareas(D, id, 'vencida');
    anota(D, id, `Cotización enviada: ${R.pesos(total)}, vigente ${dias} días`);
    return como;
  }
  function extender(D, id, dias) {
    const q = cotizacionDe(D, id);
    if (!q || !['enviada', 'vencida'].includes(q.estado) || !(dias > 0)) return false;
    q.vence_en = Math.max(q.vence_en, reloj(D)) + dias * DIA;
    q.estado = 'enviada';
    cerrarTareas(D, id, 'vencida');
    anota(D, id, `Cotización extendida ${dias} días`);
    return true;
  }
  function aceptar(D, id) {
    const q = cotizacionDe(D, id), c = cliente(D, id), o = oportunidad(D, id);
    if (!vigente(D, q)) return false;
    q.estado = 'aceptada';
    o.total = q.total; o.servicios = q.servicios;
    c.persona = false;
    cerrarTareas(D, id);
    F().empezar(D, c, 'aceptar');
    // Si el flujo editado no crea la pieza, se crea de todos modos: aceptar siempre deja folio.
    if (!o.unidad_id) crearPieza(D, id);
    return true;
  }
  function rechazar(D, id, motivo) {
    const q = cotizacionDe(D, id), o = oportunidad(D, id);
    if (q && q.estado !== 'aceptada') { q.estado = 'rechazada'; q.motivo = motivo; }
    o.perdido = motivo;
    cerrarTareas(D, id);
    anota(D, id, 'No compró: ' + motivo);
  }

  const MARCAS = /louis|vuitton|chanel|gucci|prada|fendi|dior|coach|speedy|neverfull|michael kors|herm[eè]s|birkin|kelly/i;
  function contestar(D, id, texto) {
    const c = cliente(D, id), motor = F();
    let o = oportunidad(D, id);
    const e = motor.estado(c), nodo = e.esperando && motor.activo(D).nodos[e.nodo];
    const decir = (t, extra) => enviar(D, id, t, extra);
    if (R.esBaja(texto)) {
      c.baja = true; anota(D, id, 'Pidió no recibir mensajes (BAJA)'); registrar(D, id, 'baja', texto, 'El cliente pidió la baja');
      if (c.persona) return tarea(D, id, 'responder', 'Pidió la BAJA');
      return decir('Listo, ya no te mandaremos recordatorios ni promociones. Si tienes una pieza con nosotros, solo te avisaremos de su avance.');
    }
    // Con la conversación en manos de una persona, la IA no contesta nada más.
    if (c.persona) return tarea(D, id, 'responder', 'Sigue esperando respuesta');
    if (R.preguntaSiEsBot(texto)) return decir(`Te responde el asistente automático del equipo de ${D.negocio}. Si prefieres, te atiende {especialista}.`);
    const s = R.semaforo(texto, D.ajustes);
    // Un día u hora como respuesta a «¿cuándo te queda?» no es una «fecha especial».
    const lista = o.unidad_id && estatusDe(unidad(D, o.unidad_id)).tipo === 'lista';
    if (s.pasar && !(s.motivo === 'Fecha especial' && (nodo?.dato === 'horario' || lista))) {
      const frase = s.motivo.startsWith('Cliente molesto') ? 'Lamento el inconveniente. Te paso ahora mismo con {especialista}.' : s.motivo === 'Duda de autenticidad' ? 'No certificamos autenticidad por mensaje. Te paso con {especialista}.' : 'Para eso te paso con {especialista}.';
      return pasarAPersona(D, id, s.motivo, frase);
    }
    const q = cotizacionDe(D, id);
    if (o.etapa === E.cotizado && q) {
      if (/\bacepto\b|^s[ií],? (acepto|la quiero|adelante)|^adelante\b/i.test(texto)) return aceptar(D, id) || pasarAPersona(D, id, 'Aceptó una cotización que ya venció', 'Déjame confirmarlo con {especialista}.');
      if (/pensar|luego (te )?(aviso|digo)|lo veo/i.test(texto) && vigente(D, q)) {
        anota(D, id, 'Lo va a pensar');
        return decir(`Claro, sin problema. Tu cotización está vigente hasta el ${new Date(q.vence_en).toLocaleDateString('es-MX', { day: 'numeric', month: 'long' })}.`, { fechaDelSistema: true });
      }
    }
    const u = o.unidad_id && unidad(D, o.unidad_id);
    if (u && /\bsaldo\b|cu[aá]nto (debo|me falta|resta)/i.test(texto)) {
      const saldo = CRM.motor.saldoDe(CRM.motor.cobroDe(D, u.id));
      return decir(saldo ? `Tu saldo pendiente del folio ${u.folio} es de ${R.pesos(saldo)}.` : `No tienes saldo pendiente en el folio ${u.folio}.`, { importes: [saldo] });
    }
    // Pieza lista: lo que diga sobre cuándo pasa queda anotado para que alguien lo confirme.
    if (u && estatusDe(u).tipo === 'lista' && /lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|mañana|\bhoy\b|a las|paso|voy|env[ií]/i.test(texto)) {
      c.entrega = texto.slice(0, 80);
      tarea(D, id, 'entrega', `Confirmar la entrega del folio ${u.folio}: «${c.entrega}»`);
      return decir('Anotado. {especialista} te lo confirma.');
    }
    if (/c[oó]mo va|estatus|avance|ya (est[aá]|qued)|mi (bolsa|pieza)\?/i.test(texto)) {
      if (!u) return pasarAPersona(D, id, 'Pregunta por una pieza que no está en el taller', 'Déjame confirmarlo con {especialista}.');
      return decir(`Tu ${u.marca_modelo} (folio ${u.folio}) está en «${estatusDe(u).nombre}». Puedes verla en tu enlace de seguimiento.`);
    }
    const servicio = D.catalogo.find((x) => new RegExp(x.claves, 'i').test(texto));
    const marca = texto.match(MARCAS)?.[0].replace(/^./, (x) => x.toUpperCase());
    // Ya se entregó y pide otro trabajo: es una venta nueva del mismo cliente (no se duplica el cliente).
    // Contestando la encuesta, «quiero...» u «otra...» abre venta nueva; un número o un comentario es la calificación.
    const pideOtra = nodo?.dato === 'calificacion' && /quiero|necesito|otra|ahora/i.test(texto);
    if (o.etapa >= E.entregado && servicio && (!nodo || pideOtra)) {
      o = { id: `o${id}-${D.oportunidades.length}`, cliente_id: id, etapa: E.nuevo, pieza: '', dano: '', servicios: [], total: 0, envio: false, perdido: '', unidad_id: null };
      D.oportunidades.push(o);
      Object.assign(c, { recordatorios: [], fotos: 0, flujo: null });
    }
    if (marca && !o.pieza) o.pieza = marca;
    if (servicio && !o.dano) o.dano = servicio.nombre;
    const arranca = !motor.estado(c).iniciado && o.etapa <= E.calificado;
    if (arranca) motor.empezar(D, c);
    if (c.persona) return;
    // Preguntas sueltas: se contestan y el flujo se queda donde estaba.
    const suelta = nodo?.dato === 'horario' ? null
      : /precio|cu[aá]nto|costo|cotiz/i.test(texto) ? () => { const min = D.catalogo.reduce((a, b) => (b.desde < a.desde ? b : a)); return decir(servicio ? R.frasePrecio(servicio) : `Nuestros servicios van desde ${R.pesos(min.desde)}. El precio real lo confirma {especialista} al revisar tu pieza.`); }
        : /env[ií]an|hacen env|paqueter|domicilio|otra ciudad|recogen/i.test(texto) && nodo?.dato !== 'opcion' ? () => decir(D.ajustes.envios === 'no' ? 'Por ahora recibimos las piezas en el local.' : 'Sí, recibimos por paquetería y también puedes traerla al local.')
          : /horario|a qu[eé] hora/i.test(texto) ? () => decir(`Atendemos ${['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'].filter((_, i) => D.ajustes.horario.dias.includes(i)).join(', ')}, de ${D.ajustes.horario.desde}:00 a ${D.ajustes.horario.hasta}:00.`)
            : /d[oó]nde (est[aá]n|quedan)|ubicaci|direcci/i.test(texto) ? () => pasarAPersona(D, id, 'Pregunta la dirección (no está en el catálogo)', '{especialista} te comparte la dirección.')
              : null;
    if (suelta) return suelta();
    if (arranca) return;
    if (motor.responder(D, c, texto)) return;
    if (/^(\s*)(ok|gracias|muchas gracias|perfecto|va|sale|listo)\b/i.test(texto)) return decir('¡A ti! Aquí estamos.');
    if (/📷/.test(texto)) { tarea(D, id, 'responder', `Mandó una foto nueva. ${resumen(D, id)}`); return decir('Gracias, se la paso a {especialista}.'); }
    if (/hola|buen[oa]s/i.test(texto)) return decir(`¡Hola! Te escribe el equipo de ${D.negocio}, soy su asistente automático. ¿En qué podemos ayudarte?`);
    return pasarAPersona(D, id, 'Pregunta que la IA no sabe contestar', 'Déjame confirmarlo con {especialista}.');
  }

  // Llega un mensaje del cliente: reinicia la ventana de 24 horas.
  function llega(D, id, texto) {
    const c = cliente(D, id);
    D.mensajes.push({ cliente_id: id, de: 'cliente', texto, en: reloj(D) });
    if (/📷/.test(texto)) c.fotos = (c.fotos || 0) + 1;
    c.tareaSeguimiento = false;
  }

  // ---------- seguimiento de quien no contesta ----------
  function planDe(D, c) {
    const o = oportunidad(D, c.id), ultimo = chat(D, c.id).filter((m) => m.de !== 'nota').at(-1);
    if (c.persona) return { accion: 'nada', motivo: 'La atiende una persona' };
    if (o.perdido || o.etapa > E.cotizado || o.etapa === E.porCotizar) return { accion: 'nada', motivo: 'No está esperando respuesta' };
    if (!ultimo || ultimo.de === 'cliente') return { accion: 'nada', motivo: 'No está esperando respuesta' };
    return R.siguienteSeguimiento({ canal: c.canal, ultimoClienteEn: ultimoDelCliente(D, c.id), ahora: reloj(D), enviados: c.recordatorios, consentimiento: c.consentimiento, baja: c.baja, tareaHecha: c.tareaSeguimiento, cotizado: o.etapa === E.cotizado }, D.ajustes);
  }
  // El texto sale de la cajita «si no contesta» de la pregunta en curso.
  function textoSeguimiento(D, c, clase) {
    const motor = F(), e = motor.estado(c), o = oportunidad(D, c.id), flujo = motor.activo(D);
    const nodo = e.esperando ? flujo.nodos[e.nodo] : null;
    const propio = o.etapa !== E.cotizado && flujo.nodos[nodo?.[clase === 'plantilla' ? 'plantilla' : 'recordatorio']]?.texto;
    const fabrica = o.etapa === E.cotizado
      ? (clase === 'plantilla' ? D.ajustes.plantillas.cot_plantilla : D.ajustes.plantillas.cot_recordatorio)
      : (clase === 'plantilla' ? 'Hola {nombre}, seguimos pendientes de tu {pieza}. ¿Quieres que continuemos? Responde BAJA para no recibir más.' : '{nombre}, ¿pudiste ver nuestro mensaje? Aquí seguimos para ayudarte.');
    return motor.rellenar(D, c, propio || fabrica).texto;
  }
  function procesarSeguimientos(D) {
    CRM.motor.revisarFechas?.(D);
    CRM.operacion?.guardarResumen(D);
    for (const q of D.cotizaciones) {
      if (q.estado !== 'enviada' || reloj(D) < q.vence_en) continue;
      q.estado = 'vencida';
      tarea(D, q.cliente_id, 'vencida', `Cotización de ${R.pesos(q.total)} vencida: extenderla o cerrar`);
      anota(D, q.cliente_id, 'La cotización venció');
    }
    for (const c of D.clientes) {
      const e = F().estado(c), x = e.esperando && F().activo(D).nodos[e.nodo];
      if (x?.tipo === 'espera' && reloj(D) >= e.hasta && !c.persona) { Object.assign(e, { nodo: x.sig, esperando: false, hasta: null }); F().correr(D, c); }
      const plan = planDe(D, c);
      // Solo lo que toca ahora: no dispara atrasados de conversaciones antiguas.
      if (plan.accion === 'nada' || reloj(D) < plan.cuando || reloj(D) - plan.cuando > 24 * HORA) continue;
      if (plan.accion === 'tarea') { c.tareaSeguimiento = true; tarea(D, c.id, 'seguimiento', `Dar seguimiento en ${c.canal} (sin promociones)`); registrar(D, c.id, 'tarea', 'Seguimiento', plan.motivo); continue; }
      const como = enviar(D, c.id, textoSeguimiento(D, c, plan.accion), { categoria: plan.accion === 'plantilla' ? plan.categoria : 'recordatorio' });
      if (como === 'libre' || como === 'plantilla') c.recordatorios.push({ clase: como, en: reloj(D) });
    }
  }
  // El reloj avanza de hora en hora para que todo salga cuando le toca.
  function avanzarReloj(D, horas) {
    for (let i = 0; i < horas; i++) { D.desfase += HORA; procesarSeguimientos(D); }
  }

  // ---------- taller de prueba ----------
  function crearPieza(D, id) {
    const o = oportunidad(D, id);
    if (o.unidad_id) return unidad(D, o.unidad_id);
    const est = estatusTipo('por_ingresar'), folio = String(D.siguienteFolio++).padStart(4, '0');
    const u = { id: 'u' + folio, folio, cliente_id: id, marca_modelo: o.pieza || 'Pieza', trabajo: o.servicios.join(', '), estatus_id: est.id, asignado_a: null, creado_en: reloj(D) };
    D.unidades.push(u);
    D.cobros.push({ unidad_id: u.id, precio: o.total, anticipo: null, liquidado: false });
    D.historial.push({ unidad_id: u.id, estatus_id: est.id, estatus_nombre: est.nombre, en: reloj(D), comentario: '' });
    o.unidad_id = u.id; o.etapa = E.aceptado;
    anota(D, id, `Aceptó: pieza ${folio} por ingresar`);
    return u;
  }
  const siguienteEstatus = (u) => { const e = estatusDe(u); return ['entregada', 'garantia'].includes(e.tipo) ? null : ESTATUS[e.orden + 1]; };
  function avanzarPieza(D, unidadId) {
    const u = unidad(D, unidadId), e = siguienteEstatus(u);
    if (!e) return null;
    const o = D.oportunidades.find((x) => x.unidad_id === u.id);
    u.estatus_id = e.id;
    D.historial.push({ unidad_id: u.id, estatus_id: e.id, estatus_nombre: e.nombre, en: reloj(D), comentario: '' });
    anota(D, u.cliente_id, `Taller: ${e.nombre}`);
    if (e.tipo === 'inicio') o.etapa = E.taller;
    if (e.tipo === 'entregada') { o.etapa = E.entregado; u.fecha_entrega = reloj(D); }
    const c = cliente(D, u.cliente_id), cb = D.cobros.find((x) => x.unidad_id === u.id), saldo = CRM.motor.saldoDe(cb);
    // Al entregar, la encuesta y la reseña las lleva el flujo (si la conversación la tiene una persona, solo el aviso).
    if (e.tipo === 'entregada' && D.modulos.postventa && !c.persona) { F().empezar(D, c, 'entregar', 'utilidad'); return e; }
    if (e.tipo === 'lista') c.entrega = '';
    const frase = e.tipo === 'inicio' ? `Ya recibimos tu ${u.marca_modelo} con el folio ${u.folio}.${cb.anticipo ? ` Anticipo recibido: ${R.pesos(cb.anticipo)}. Saldo: ${R.pesos(saldo)}.` : ''}`
      : e.tipo === 'lista' ? `¡Tu ${u.marca_modelo} ya está lista!${saldo ? ` Saldo pendiente: ${R.pesos(saldo)}.` : ''} ${o.envio ? '¿Qué día te la enviamos?' : '¿Qué día pasas por ella?'}`
        : e.tipo === 'entregada' ? `Gracias por confiar en nosotros. Tu pieza ${u.folio} quedó entregada.`
          : `Aviso: tu pieza ${u.folio} está en «${e.nombre}».`;
    enviar(D, u.cliente_id, frase, { categoria: 'utilidad', importes: [cb.anticipo, saldo] });
    return e;
  }

  CRM.motor = { cliente, oportunidad, unidad, chat, ultimoDelCliente, cotizacionDe, vigente, anota, tarea, cerrarTareas, enviar, pasarAPersona, resumen, paquete, cotizar, extender, aceptar, rechazar, contestar, llega, planDe, procesarSeguimientos, avanzarReloj, crearPieza, siguienteEstatus, avanzarPieza, fechaTexto };
})();

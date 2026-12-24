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
    if (quien === 'ia' && D.ajustes.sin_piezas) texto = R.sinPieza(texto);
    if (quien === 'ia') {
      // Candado: el primer mensaje siempre deja claro que hay un asistente virtual, aunque alguien edite el saludo.
      if (!chat(D, id).some((m) => m.de === 'ia') && !/asistente (virtual|autom[aá]tico)|apoyo (digital|automatizado)/i.test(texto)) texto = `Con el apoyo de nuestro asistente virtual, le escribe el equipo de ${D.negocio}. ${texto}`;
      const v = R.revisarMensajeIA(texto, { desde: D.catalogo.map((s) => s.desde), importes, fechaDelSistema });
      if (!v.ok) { registrar(D, id, 'bloqueado', texto, v.motivos.join('; ')); pasarAPersona(D, id, 'Mensaje bloqueado por las reglas'); return 'no'; }
    }
    const p = R.politica({ canal: c.canal, ultimoClienteEn: ultimoDelCliente(D, id), ahora: reloj(D), quien, categoria, consentimiento: c.consentimiento, baja: c.baja });
    if (p.como === 'libre' || p.como === 'plantilla') {
      D.mensajes.push({ cliente_id: id, de: quien, texto, en: reloj(D), como: p.como, categoria });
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
    if (frase) enviar(D, id, frase + (habil(reloj(D), D.ajustes.horario) ? '' : ' Le confirmaremos dentro de nuestro horario de atención.'));
    if (c.persona) return;
    c.persona = true;
    nota(D, id, 'La IA dejó de responder: ' + motivo);
    anota(D, id, 'Pasó a una persona: ' + motivo);
    tarea(D, id, 'responder', `Responder: ${motivo}. ${resumen(D, id)}`);
  }

  // Una duda que no se puede comprobar no detiene la conversación: queda de tarea para {especialista} y se sigue.
  function consultar(D, id, motivo, pregunta) {
    const c = cliente(D, id);
    if (c.persona) return;
    enviar(D, id, 'Permítame confirmar ese dato con {especialista}; mientras tanto, continuamos con su solicitud.');
    anota(D, id, 'Duda por confirmar: ' + motivo);
    tarea(D, id, 'duda', `Contestar una duda: ${motivo}. Preguntó: «${String(pregunta || '').slice(0, 160)}»`);
    const e = F().estado(c), x = e.esperando && F().activo(D).nodos[e.nodo];
    if (x && x.tipo === 'pregunta') { const r = F().rellenar(D, c, x.texto); if (!r.faltan.length) enviar(D, id, r.texto); }
  }

  // Lo que necesita saber quien atiende, sin leer toda la conversación.
  function resumen(D, id) {
    const c = cliente(D, id), o = oportunidad(D, id), s = D.catalogo.find((x) => x.nombre === o.dano);
    const piezas = D.unidades.filter((u) => u.cliente_id === id).map((u) => `${u.folio} ${u.marca_modelo} (${estatusDe(u).nombre})`);
    const entrega = o.envio || /env[ií]/i.test(c.entrega || '') ? 'La envía (coordinar envío)' : c.entrega ? 'La trae al atelier' : 'sin definir';
    return [`Cliente: ${c.nombre || 'sin nombre'}`, `Origen: ${c.origen || c.canal}`, `Tipo: ${o.tipo || 'sin saber'}`, `Marca: ${o.marca || 'sin saber'}`, `Modelo: ${o.modelo || 'sin saber'}`, `Entrega o envío: ${entrega}`, `Servicio o daño: ${o.dano || 'sin saber'}`, s && `Precio «desde» del catálogo: ${R.pesos(s.desde)}`,
      `Fotos: ${c.fotos || 0}`, c.horario && `Prefiere: ${c.horario}`, c.urgencia && `Prisa o fecha: ${c.urgencia}`, `Contacto: ${c.tel || 'sin teléfono'} (${c.canal})`, piezas.length && `Historial: ${piezas.join(', ')}`].filter(Boolean).join(' · ');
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
    const como = enviar(D, id, `Su cotización: ${servicios.join(', ')}. Total ${R.pesos(total)}${anticipo === null ? '' : `, anticipo ${R.pesos(anticipo)}`}.${dias_trabajo ? ` Tiempo estimado: ${dias_trabajo} días.` : ''} Vigente hasta el ${hasta}.`, { quien: 'persona', categoria: 'utilidad' });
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

  // Cómo se llama el estado de una pieza cuando se le dice a la clienta (los mismos de su enlace de seguimiento).
  const ETIQUETA = { por_ingresar: 'Por recibir', por_recibir: 'Por recibir', inicio: 'Recibida', proceso: 'En proceso', bunker: 'En control de calidad', lista: 'Lista', entregada: 'Entregada', garantia: 'En garantía' };
  const etiquetaEstado = (u) => { const t = estatusDe(u)?.tipo; return u.enviada && t !== 'entregada' ? 'Enviada' : ETIQUETA[t] || estatusDe(u)?.nombre || 'En proceso'; };
  function contestar(D, id, texto) {
    const c = cliente(D, id), motor = F();
    let o = oportunidad(D, id);
    const e = motor.estado(c), nodo = e.esperando && motor.activo(D).nodos[e.nodo];
    const decir = (t, extra) => enviar(D, id, t, extra);
    if (R.esBaja(texto)) {
      c.baja = true; anota(D, id, 'Pidió no recibir mensajes (BAJA)'); registrar(D, id, 'baja', texto, 'El cliente pidió la baja');
      if (c.persona) return tarea(D, id, 'responder', 'Pidió la BAJA');
      return decir('Queda registrado: no volveremos a enviarle recordatorios ni promociones. Si tiene una pieza con nosotros, solo le informaremos de su avance.');
    }
    // Con la conversación en manos de una persona, la IA no contesta nada más.
    if (c.persona) return tarea(D, id, 'responder', 'Sigue esperando respuesta');
    // Varias fotos seguidas (o fotos cuando ya se le preguntó otra cosa) no repiten preguntas ni pasan a una persona.
    if (/^📷/.test(texto) && nodo?.dato !== 'fotos' && (c.fotos || 0) > 1) {
      if (!chat(D, id).some((m) => m.de === 'ia' && reloj(D) - m.en < 3 * 60e3)) decir('Gracias, recibimos su fotografía. La hacemos llegar a {especialista}.');
      return;
    }
    if (R.preguntaSiEsBot(texto)) return decir(`Le atiende el asistente virtual del equipo de ${D.negocio}. Si lo prefiere, {especialista} le atenderá personalmente.`);
    const s = R.semaforo(texto, D.ajustes);
    // Un día u hora como respuesta a «¿cuándo te queda?» no es una «fecha especial».
    const lista = o.unidad_id && estatusDe(unidad(D, o.unidad_id)).tipo === 'lista';
    if (s.pasar) {
      const frase = s.motivo.startsWith('Cliente molesto') ? 'Lamentamos sinceramente el inconveniente. {especialista} atenderá personalmente su caso.' : s.motivo === 'Duda de autenticidad' ? 'No certificamos autenticidad por mensaje. Permítame comunicarle con {especialista}.' : s.motivo === 'Pide hablar con una persona' ? 'Con mucho gusto. {especialista} continuará personalmente con usted; le hacemos llegar desde ahora el resumen de su caso.' : 'Para ello, permítame comunicarle con {especialista}.';
      return pasarAPersona(D, id, s.motivo, frase);
    }
    const q = cotizacionDe(D, id);
    if (o.etapa === E.cotizado && q) {
      if (/\bacepto\b|^s[ií],? (acepto|la quiero|adelante)|^adelante\b/i.test(texto)) return aceptar(D, id) || pasarAPersona(D, id, 'Aceptó una cotización que ya venció', 'Permítame confirmarlo con {especialista}.');
      if (/pensar|luego (te )?(aviso|digo)|lo veo/i.test(texto) && vigente(D, q)) {
        anota(D, id, 'Lo va a pensar');
        return decir(`Por supuesto, sin ninguna prisa. Su cotización sigue vigente hasta el ${new Date(q.vence_en).toLocaleDateString('es-MX', { day: 'numeric', month: 'long' })}.`, { fechaDelSistema: true });
      }
    }
    const u = o.unidad_id && unidad(D, o.unidad_id);
    if (u && /\bsaldo\b|cu[aá]nto (debo|me falta|resta)/i.test(texto)) {
      const saldo = CRM.motor.saldoDe(CRM.motor.cobroDe(D, u.id));
      return decir(saldo ? `El saldo pendiente de su folio ${u.folio} es de ${R.pesos(saldo)}.` : `Su folio ${u.folio} no presenta saldo pendiente.`, { importes: [saldo] });
    }
    // Pedir descuento o tener prisa no detiene la conversación: se contesta y se anota para la cotización.
    if (/descuento|rebaja|promoci[oó]n/i.test(texto)) { tarea(D, id, 'duda', `Pregunta por descuento: «${texto.slice(0, 120)}»`); return decir('El precio final lo confirmará {especialista} al valorar su pieza. Con gusto continuamos.'); }
    if (/urge|para una fecha|boda/i.test(texto) && !lista && nodo?.dato !== 'horario') { c.urgencia = texto.slice(0, 80); tarea(D, id, 'duda', `Tiene fecha o prisa: «${c.urgencia}»`); return decir('Tomamos nota. {especialista} le confirmará si es posible para esa fecha.'); }
    // Pieza lista: lo que diga sobre cuándo pasa queda anotado para que alguien lo confirme.
    if (u && estatusDe(u).tipo === 'lista' && /lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|mañana|\bhoy\b|a las|paso|voy|env[ií]/i.test(texto)) {
      c.entrega = texto.slice(0, 80);
      tarea(D, id, 'entrega', `Confirmar la entrega del folio ${u.folio}: «${c.entrega}»`);
      return decir('Anotado, gracias. {especialista} se lo confirmará.');
    }
    // «¿Y mi bolsa?» pregunta por su pieza; «¿cuánto cuesta cambiar las asas de mi bolsa?» pregunta un precio o un servicio.
    const porSuPieza = /mi (bolsa|pieza)\?/i.test(texto) && !/precio|costo|cotiz|cu[aá]nto (cuesta|cuestan|cobran|sale|vale|es)\b/i.test(texto) && !D.catalogo.some((x) => new RegExp(x.claves, 'i').test(texto));
    const sinPiezas = D.ajustes.sin_piezas && !D.unidades.some((x) => x.cliente_id === id);
    if (!sinPiezas && (porSuPieza || /c[oó]mo va|estatus|estado de|avance|en qu[eé] (va|est[aá])|ya (est[aá]|qued)|folio/i.test(texto))) {
      // Solo se habla de las piezas de esta clienta. Un folio que no es suyo no se confirma ni se niega: lo ve una persona.
      const propias = D.unidades.filter((x) => x.cliente_id === id), folios = texto.match(/\b\d{4,6}\b/g) || [];
      const activas = propias.filter((x) => estatusDe(x)?.tipo !== 'entregada');
      const lista = folios.length ? propias.filter((x) => folios.includes(String(x.folio))) : activas.length ? activas : propias.slice(-1);
      if (!lista.length || (folios.length && lista.length < new Set(folios).size)) return pasarAPersona(D, id, 'Pregunta por una pieza que no encuentro con su teléfono o folio', 'Permítame confirmarlo con {especialista}.');
      const uno = (x) => `su ${x.marca_modelo || 'pieza'} (folio ${x.folio}) se encuentra en estado: ${etiquetaEstado(x)}`;
      return decir(lista.length === 1 ? `Con gusto. Le informo que ${uno(lista[0])}. {especialista} le dará más detalles cuando usted lo desee.` : `Con gusto. Sus piezas: ${lista.slice(0, 5).map((x) => `folio ${x.folio}, ${x.marca_modelo || 'pieza'}: ${etiquetaEstado(x)}`).join('; ')}.`);
    }
    const servicio = D.catalogo.find((x) => new RegExp(x.claves, 'i').test(texto));
    const dicha = R.pieza(texto);
    // Ya se entregó y pide otro trabajo: es una venta nueva del mismo cliente (no se duplica el cliente).
    // Contestando la encuesta, «quiero...» u «otra...» abre venta nueva; un número o un comentario es la calificación.
    const pideOtra = nodo?.dato === 'calificacion' && /quiero|necesito|otra|ahora/i.test(texto);
    if (o.etapa >= E.entregado && servicio && (!nodo || pideOtra)) {
      o = { id: `o${id}-${D.oportunidades.length}`, cliente_id: id, etapa: E.nuevo, pieza: '', dano: '', servicios: [], total: 0, envio: false, perdido: '', unidad_id: null };
      D.oportunidades.push(o);
      Object.assign(c, { recordatorios: [], fotos: 0, flujo: null });
    }
    for (const k of ['marca', 'modelo', 'tipo']) if (dicha[k] && !o[k]) o[k] = dicha[k];
    if (!o.pieza && (o.marca || o.modelo)) o.pieza = [o.marca, o.modelo].filter(Boolean).join(' ');
    if (servicio && !o.dano) o.dano = servicio.nombre;
    const arranca = !motor.estado(c).iniciado && o.etapa <= E.calificado;
    if (arranca) motor.empezar(D, c);
    if (c.persona) return;
    // Preguntas sueltas: se contestan y el flujo se queda donde estaba.
    const suelta = nodo?.dato === 'horario' ? null
      : /precio|cu[aá]nto|costo|cotiz/i.test(texto) ? () => { const min = D.catalogo.reduce((a, b) => (b.desde < a.desde ? b : a), D.catalogo[0] || { desde: 0 }); decir(servicio ? R.frasePrecio(servicio) : `Nuestros servicios parten desde ${R.pesos(min.desde)}. El precio final lo confirmará {especialista} tras la valoración de su pieza.`); return pedirFotos(D, c); }
        : /env[ií]an|hacen env|paqueter|domicilio|otra ciudad|recogen/i.test(texto) && nodo?.dato !== 'opcion' ? () => decir(D.ajustes.envios === 'no' ? 'Por ahora recibimos las piezas únicamente en nuestro atelier.' : 'Sí, recibimos piezas por paquetería y también en nuestro atelier. {especialista} coordina personalmente cada envío.')
          : /horario|a qu[eé] hora/i.test(texto) ? () => decir(`Nuestro horario de atención es ${R.horarioTexto(D.ajustes.horario)}.`)
            : /d[oó]nde (est[aá]n|quedan)|ubicaci|direcci/i.test(texto) ? () => pasarAPersona(D, id, 'Pregunta la dirección (no está en el catálogo)', '{especialista} le compartirá la dirección.')
              : null;
    if (suelta) return suelta();
    if (arranca) return;
    if (motor.responder(D, c, texto)) return;
    if (/^(\s*)(ok|gracias|muchas gracias|perfecto|va|sale|listo)\b/i.test(texto)) return decir('Con gusto. Quedamos a sus órdenes.');
    if (/📷/.test(texto)) { tarea(D, id, 'responder', `Mandó una foto nueva. ${resumen(D, id)}`); return decir('Gracias. Se la hacemos llegar a {especialista}.'); }
    if (/hola|buen[oa]s/i.test(texto)) return decir(`${R.saludoHora(reloj(D))}. Le escribe el equipo de ${D.negocio}, con el apoyo de nuestro asistente virtual. ¿En qué podemos atenderle?`);
    return consultar(D, id, 'Pregunta que el asistente no sabe contestar', texto);
  }

  // Si pidió precio antes de mandar fotos: ya se le dio el «desde»; ahora se le piden las fotografías (con el texto del diagrama).
  function pedirFotos(D, c) {
    if ((c.fotos || 0) > 0) return;
    const f = F().activo(D), e = F().estado(c), pendiente = e.esperando && f.nodos[e.nodo]?.dato === 'fotos';
    const nodo = Object.values(f.nodos).find((x) => x.tipo === 'pregunta' && x.dato === 'fotos');
    if (!nodo || pendiente) return;
    const r = F().rellenar(D, c, nodo.texto);
    if (!r.faltan.length) enviar(D, c.id, r.texto);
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
    return R.siguienteSeguimiento({ canal: c.canal, ultimoClienteEn: ultimoDelCliente(D, c.id), ahora: reloj(D), enviados: c.recordatorios, consentimiento: c.consentimiento, baja: c.baja, tareaHecha: c.tareaSeguimiento, cotizado: o.etapa === E.cotizado }, c.seguimiento ? { ...D.ajustes, recordatorio_horas: c.seguimiento.horas } : D.ajustes);
  }
  // El texto sale de la cajita «si no contesta» de la pregunta en curso.
  function textoSeguimiento(D, c, clase) {
    const motor = F(), e = motor.estado(c), o = oportunidad(D, c.id), flujo = motor.activo(D);
    const nodo = e.esperando ? flujo.nodos[e.nodo] : null;
    const propio = o.etapa !== E.cotizado && ((clase !== 'plantilla' && c.seguimiento?.texto) || flujo.nodos[nodo?.[clase === 'plantilla' ? 'plantilla' : 'recordatorio']]?.texto);
    const fabrica = o.etapa === E.cotizado
      ? (clase === 'plantilla' ? D.ajustes.plantillas.cot_plantilla : D.ajustes.plantillas.cot_recordatorio)
      : (clase === 'plantilla' ? 'Buenas tardes, {nombre}. Le escribimos de {negocio} para saber si desea continuar con su {pieza}. Responda BAJA si prefiere no recibir más mensajes.' : '{nombre}, quedamos a sus órdenes para continuar con su pieza cuando usted lo disponga.');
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
    // Se avisa cuando la pieza se recibe y cuando está lista (el texto lo pone el diagrama). Los demás pasos no se avisan.
    if (['inicio', 'lista'].includes(e.tipo)) avisarEstado(D, c, e.tipo === 'inicio' ? 'recibida' : 'lista', u);
    return e;
  }

  // Corre el flujo «Cuando cambia el estado o se envía» para una pieza. Con la conversación en manos de una persona, solo deja la tarea.
  function avisarEstado(D, c, clave, u) {
    if (c.persona) return tarea(D, c.id, 'avisar', `Avisar al cliente: su pieza ${u.folio} está en estado «${clave}».`);
    Object.assign(c, { estadoNuevo: clave, estadoUnidad: u.id });
    F().empezar(D, c, 'estado', 'utilidad');
    c.estadoNuevo = c.estadoUnidad = null;
  }

  CRM.motor = { consultar, avisarEstado, etiquetaEstado, cliente, oportunidad, unidad, chat, ultimoDelCliente, cotizacionDe, vigente, anota, tarea, cerrarTareas, enviar, pasarAPersona, resumen, paquete, cotizar, extender, aceptar, rechazar, contestar, llega, planDe, procesarSeguimientos, avanzarReloj, crearPieza, siguienteEstatus, avanzarPieza, fechaTexto };
})();

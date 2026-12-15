// Puente entre el motor de la demostración (reloj, reglas, datos, agente, flujo) y las tablas reales. No toca pantalla
// ni red: recibe filas y devuelve qué hay que guardar. Lo usan la función «agente» del servidor y el editor de la app.
'use strict';
globalThis.CRM = globalThis.CRM || {};
(() => {
  const ETAPAS = ['nuevo', 'calificado', 'por_cotizar', 'cotizado', 'aceptado', 'en_taller', 'entregado', 'postventa'];
  const lista = (v) => String(v || '').split(',').map((x) => x.trim()).filter(Boolean);

  // Ajustes del negocio. Lo que no esté capturado no se inventa.
  function ajustes(config) {
    const dias = lista(config.crm_horario_dias).map(Number), desde = Number(config.crm_horario_desde), hasta = Number(config.crm_horario_hasta);
    const definido = dias.length > 0 && hasta > desde, fabrica = CRM.datos.inicial(Date.now()).ajustes.plantillas;
    return {
      horario: definido ? { dias, desde, hasta, definido } : { dias: [0, 1, 2, 3, 4, 5, 6], desde: 0, hasta: 24, definido },
      envios: config.crm_envios || '', especialista: config.crm_especialista || 'nuestra especialista en restauración',
      fuera_de_catalogo: lista(config.crm_fuera), marcas_alto_valor: lista(config.crm_alto_valor),
      anticipo: { tipo: config.crm_anticipo_tipo || '', valor: config.crm_anticipo_valor || '' },
      recordatorio_horas: Number(config.crm_recordatorio_horas) || 16, plantilla_dias: Number(config.crm_plantilla_dias) || 3,
      vigencia_dias: Number(config.crm_vigencia_dias) || 7, reactivar_dias: lista(config.crm_reactivar_dias).map(Number).filter((n) => n > 0),
      plantillas: { ...fabrica, reactivacion: config.crm_txt_reactivacion || fabrica.reactivacion },
    };
  }
  const catalogo = (filas) => filas.filter((s) => s.activo !== false).map((s) => ({ ...s, desde: Number(s.desde), claves: CRM.reglas.clavesDe(s.sinonimos?.length ? s.sinonimos : [s.nombre]) }));

  // Diagrama guardado en flujo_versiones: n = 0 es el borrador.
  function flujo(filas) {
    const fabrica = CRM.flujo.nuevoRegistro(Date.now()), borr = filas.find((f) => f.n === 0);
    const versiones = filas.filter((f) => f.n > 0).sort((a, b) => a.n - b.n).map((f) => ({ n: f.n, en: Date.parse(f.creado_en), quien: f.flujo.quien, restauro: f.flujo.restauro, flujo: f.flujo.flujo }));
    const posiciones = borr?.flujo.posiciones || undefined, C = CRM.flujo.completar;
    versiones.forEach((v) => C(v.flujo));
    if (!versiones.length) return { ...fabrica, borrador: C(borr?.flujo.flujo || fabrica.borrador), posiciones };
    const publicado = filas.find((f) => f.n > 0 && f.publicada)?.n || versiones.at(-1).n;
    return { versiones, publicado, borrador: C(borr?.flujo.flujo || structuredClone(versiones.find((v) => v.n === publicado).flujo)), posiciones };
  }

  // El mundo de un solo cliente, como lo entiende el motor. d.desfase ajusta el reloj del servidor a la hora del negocio.
  // d = { config, cliente, catalogo, flujo, estatus, unidades, cobros, pagos, cotizaciones, oportunidades, mensajes, desfase }
  function mundo(d) {
    const c = d.cliente, id = c.id, ag = c.agente || {}, desfase = d.desfase || 0, t = (x) => new Date(x).getTime() + desfase;
    const op = d.oportunidades.filter((o) => o.cliente_id === id).at(-1);
    const x = CRM.datos.inicial(Date.now());
    Object.assign(x, { negocio: d.config.nombre_taller || 'el negocio', ajustes: ajustes(d.config), catalogo: catalogo(d.catalogo), flujo: flujo(d.flujo), desfase, eventos: [], tareas: [], envios: [], garantias: [], resumenes: [], historial: [] });
    x.clientes = [{ id, nombre: c.nombre, tel: c.telefono || '', canal: c.origen === 'instagram' ? 'Instagram' : c.origen === 'facebook' ? 'Facebook' : 'WhatsApp', consentimiento: !!c.permiso_avisos, baja: !!c.baja,
      persona: !!c.con_persona, nombrePedido: !!ag.nombrePedido, seguimiento: ag.seguimiento || null, fotos: ag.fotos || 0, horario: ag.horario, calificacion: ag.calificacion, flujo: ag.flujo ? structuredClone(ag.flujo) : null, recordatorios: structuredClone(ag.recordatorios || []), tareaSeguimiento: !!ag.tareaSeguimiento }];
    x.oportunidades = [{ id: op?.id || 'nueva', cliente_id: id, etapa: Math.max(0, ETAPAS.indexOf(op?.etapa || 'nuevo')), pieza: ag.pieza || op?.pieza || '', dano: ag.dano || '', servicios: [], total: Number(op?.total) || 0, envio: false, perdido: op?.motivo_perdido || '', unidad_id: op?.unidad_id || null }];
    const tipo = (u) => d.estatus.find((e) => e.id === u.estatus_id)?.tipo || 'inicio';
    const suyas = d.unidades.filter((u) => u.cliente_id === id);
    x.unidades = suyas.map((u) => ({ id: u.id, folio: u.folio, cliente_id: id, marca_modelo: [u.tipo, u.marca, u.modelo].filter(Boolean).join(' '), trabajo: u.trabajo || '', asignado_a: null, enviada: d.oportunidades.some((o) => o.unidad_id === u.id && o.enviada_en), estatus_id: CRM.datos.estatusTipo(tipo(u) === 'por_recibir' ? 'por_ingresar' : tipo(u)).id }));
    const pagado = (uid) => d.pagos.filter((p) => p.unidad_id === uid).reduce((s, p) => s + Number(p.monto), 0);
    x.cobros = suyas.map((u) => { const precio = Number(d.cobros.find((k) => k.unidad_id === u.id)?.precio || 0); return { unidad_id: u.id, precio, anticipo: pagado(u.id) || null, liquidado: pagado(u.id) >= precio }; });
    x.cotizaciones = d.cotizaciones.filter((q) => q.oportunidad_id === op?.id).map((q) => ({ id: q.id, cliente_id: id, oportunidad_id: op.id, total: Number(q.total), servicios: q.servicios || [], estado: q.estado, vence_en: t(String(q.vigente_hasta).slice(0, 10) + 'T23:59:59Z') - desfase, creada_en: t(q.creado_en) }));
    x.mensajes = d.mensajes.filter((m) => m.cliente_id === id).map((m) => ({ cliente_id: id, de: m.de, texto: m.texto, en: t(m.creado_en) }));
    return { x, op, suyas, tipo };
  }

  const pendientes = (x) => new Set(x.cotizaciones.filter((q) => q.estado === 'enviada').map((q) => q.id));

  // Qué hay que guardar después de que el motor trabajó.
  function cambios({ x, op }, desde, antesCot) {
    const c = x.clientes[0], o = x.oportunidades.at(-1), dia = (mas = 0) => new Date(Date.now() + (x.desfase || 0) + mas * 864e5).toISOString().slice(0, 10);
    const r = {
      mensajes: x.mensajes.slice(desde).map((m) => ({ de: m.de, texto: m.texto, como: m.como || 'libre', categoria: m.categoria || null, ...(m.categoria === 'utilidad' && c.estadoUnidad ? { meta: { folio: x.unidades.find((u) => u.id === c.estadoUnidad)?.folio, estado: c.estadoNuevo } } : {}) })),
      cliente: { con_persona: !!c.persona, baja: !!c.baja, ...(c.nombreNuevo ? { nombre: c.nombre } : {}), agente: { nombrePedido: !!c.nombrePedido, seguimiento: c.seguimiento || null, flujo: c.flujo, fotos: c.fotos, horario: c.horario || null, calificacion: c.calificacion || null, recordatorios: c.recordatorios, tareaSeguimiento: !!c.tareaSeguimiento, pieza: o.pieza, dano: o.dano } },
      tareas: x.tareas.map((tarea) => ({ tipo: tarea.tipo, texto: tarea.texto })),
      oportunidad: null,
      vencidas: x.cotizaciones.filter((q) => q.estado === 'vencida' && antesCot.has(q.id)).map((q) => q.id),
    };
    // El trato avanza hasta «por cotizar»; cotizar y aceptar siempre los hace una persona.
    if (o.pieza || o.dano) {
      const hasta = Math.min(o.etapa, 2), abierta = op && !op.motivo_perdido && !['entregado', 'postventa'].includes(op.etapa);
      const datos = { pieza: [o.pieza, o.dano].filter(Boolean).join(' · '), ...(o.etapa === 2 ? { siguiente_accion: 'Cotizar: el paquete ya está listo', siguiente_fecha: dia() } : {}) };
      if (!abierta) r.oportunidad = { id: null, cambios: { etapa: ETAPAS[hasta], siguiente_accion: 'Dar seguimiento', siguiente_fecha: dia(1), ...datos } };
      else if (ETAPAS.indexOf(op.etapa) <= 2) r.oportunidad = { id: op.id, cambios: { ...datos, etapa: ETAPAS[Math.max(ETAPAS.indexOf(op.etapa), hasta)] } };
    }
    return r;
  }

  // Contestar un mensaje que acaba de llegar (ya está incluido en d.mensajes).
  function contestar(d, texto, plan = { ruta: 'diagrama' }) {
    const m = mundo(d), { x } = m, id = d.cliente.id, c = x.clientes[0], antes = x.mensajes.length, cot = pendientes(x);
    if (/📷/.test(texto)) c.fotos += 1;
    c.tareaSeguimiento = false; c.recordatorios = []; // ya contestó: se reinicia la cuenta de recordatorios
    const sinDato = (/horario|a qu[eé] hora/i.test(texto) && !x.ajustes.horario.definido) ? 'Pregunta el horario y no está capturado'
      : (/env[ií]an|hacen env|paqueter|domicilio|otra ciudad|recogen/i.test(texto) && !x.ajustes.envios) ? 'Pregunta por envíos y no está capturado'
        : !x.catalogo.length && !CRM.reglas.esBaja(texto) ? 'El catálogo todavía no tiene precios' : '';
    const atendia = !c.persona, pasar = (motivo) => CRM.motor.pasarAPersona(x, id, motivo, 'Permítame confirmarlo con {especialista}.');
    let fuente = 'diagrama';
    if (atendia && plan.ruta === 'humano') { pasar(plan.motivo); fuente = 'reglas'; }
    else if (atendia && plan.respuesta) { CRM.motor.enviar(x, id, plan.respuesta); fuente = plan.ruta; }
    else if (sinDato && atendia) { pasar(sinDato); fuente = 'reglas'; }
    else CRM.motor.contestar(x, id, texto);
    const r = cambios(m, antes, cot), paso = atendia && c.persona, contesto = r.mensajes.some((q) => q.de === 'ia');
    const motivo = paso ? (x.tareas.at(-1)?.texto || '').split('.')[0] : '';
    r.log = atendia ? [{ fuente: paso && fuente === 'diagrama' ? 'reglas' : fuente, accion: paso ? 'Pasó a una persona' : contesto ? 'Contestó' : 'No contestó', detalle: paso ? `${motivo}. Preguntó: «${texto.slice(0, 160)}»` : `«${texto.slice(0, 80)}» → ${(r.mensajes.find((q) => q.de === 'ia')?.texto || '').slice(0, 160)}` }] : [];
    // Lo que resolvió la IA o no se pudo contestar queda para que la especialista lo apruebe.
    r.duda = !atendia || !CRM.ia.esDuda(texto) ? null
      : fuente === 'gemini' ? { pregunta: texto, propuesta: plan.respuesta, motivo: 'La contestó la IA', origen: 'gemini' }
        : paso ? { pregunta: texto, propuesta: plan.propuesta || null, motivo: plan.motivo || motivo, origen: 'sin_respuesta' } : null;
    return r;
  }

  // Lo que toca con el paso del tiempo: recordatorios, cotizaciones vencidas y reactivación.
  function seguir(d) {
    const m = mundo(d), { x, suyas, tipo } = m, c = d.cliente, antes = x.mensajes.length, cot = pendientes(x);
    CRM.motor.procesarSeguimientos(x);
    // Cambió el estado de una pieza (lo cambia el taller) o se marcó como enviada: se avisa con el diagrama.
    const ESTADO = (u, mu) => (mu.enviada && tipo(u) !== 'entregada' ? 'enviada' : { por_recibir: 'por_recibir', inicio: 'recibida', proceso: 'proceso', bunker: 'control', lista: 'lista', entregada: 'entregada', garantia: 'garantia' }[tipo(u)] || tipo(u));
    const previos = c.agente?.estados || {}, estados = {};
    for (const u of suyas) {
      const mu = x.unidades.find((y) => y.id === u.id), k = estados[u.id] = ESTADO(u, mu);
      // La primera vez que se ve una pieza solo se anota: no se avisa de lo que ya pasó.
      if (previos[u.id] !== undefined && previos[u.id] !== k && ['recibida', 'lista', 'enviada'].includes(k)) CRM.motor.avisarEstado(x, x.clientes[0], k, { ...mu, folio: u.folio });
    }
    const r = cambios(m, antes, cot), ag = r.cliente.agente;
    ag.estados = estados;
    ag.reactivados = [...(c.agente?.reactivados || [])];
    r.oportunidad = null; // el tiempo no mueve etapas
    if (!c.baja && c.permiso_promos && !c.con_persona) {
      for (const u of suyas) {
        if (tipo(u) !== 'entregada' || !u.fecha_entrega) continue;
        const dias = Math.floor((Date.now() - Date.parse(String(u.fecha_entrega).slice(0, 10) + 'T12:00:00Z')) / 864e5);
        const toca = x.ajustes.reactivar_dias.find((n) => dias >= n && dias <= n + 1), clave = `${u.id}:${toca}`;
        if (!toca || ag.reactivados.includes(clave)) continue;
        const pieza = [u.tipo, u.marca, u.modelo].filter(Boolean).join(' ') || 'pieza';
        const texto = CRM.reglas.conEspecialista(x.ajustes.plantillas.reactivacion.replaceAll('{nombre}', (CRM.reglas.nombreClaro(c.nombre) ? CRM.reglas.primerNombre(c.nombre) : '')).replaceAll('{dias}', toca).replaceAll('{pieza}', pieza), x.ajustes.especialista);
        ag.reactivados.push(clave);
        r.mensajes.push({ de: 'ia', texto, como: 'plantilla', reactivacion: true });
      }
    }
    return r;
  }
  // Los recordatorios ya enviados no deben olvidar las reactivaciones hechas.
  const conReactivados = (cambio, cliente) => { cambio.cliente.agente.reactivados ||= cliente.agente?.reactivados || []; return cambio; };

  // Qué camino toca antes de contestar: diagrama, conocimiento aprobado, Gemini o una persona.
  function planear(d, texto) {
    const { x } = mundo(d), c = x.clientes[0], e = c.flujo, nodo = e?.esperando && CRM.flujo.activo(x).nodos[e.nodo];
    if (c.persona) return { ruta: 'diagrama', ajustes: x.ajustes };
    const R = CRM.reglas;
    return { ...CRM.ia.plan({ texto, ajustes: x.ajustes, conocimiento: d.conocimiento, esperaDato: nodo?.dato, semaforo: R.semaforo(texto, x.ajustes), servicio: x.catalogo.some((s) => new RegExp(s.claves, 'i').test(texto)), esBaja: R.esBaja(texto), esBot: R.preguntaSiEsBot(texto) }), ajustes: x.ajustes };
  }

  CRM.puente = { planear, ETAPAS, ajustes, catalogo, flujo, mundo, contestar: (d, texto, plan) => conReactivados(contestar(d, texto, plan), d.cliente), seguir };
})();

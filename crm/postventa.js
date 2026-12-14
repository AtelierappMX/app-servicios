// Cobros, recepción, entrega, garantía y postventa. Imita al taller: un anticipo, liquidar saldo y, en garantía,
// recepción registra, el administrador decide y, si cubre, se asigna sin volver a cobrar. No toca la pantalla.
'use strict';
globalThis.CRM = globalThis.CRM || {};
(() => {
  const M = CRM.motor, R = CRM.reglas, { DIA, ahora: reloj, siguienteHabil } = CRM.reloj;
  const { estatusDe, estatusTipo } = CRM.datos;

  const cobroDe = (D, unidadId) => D.cobros.find((x) => x.unidad_id === unidadId);
  const saldoDe = (cb) => (!cb || cb.liquidado ? 0 : Math.max(0, Number(cb.precio || 0) - Number(cb.anticipo || 0)));
  const no = (error) => ({ ok: false, error });
  const historial = (D, u, est, nombre, comentario = '') => D.historial.push({ unidad_id: u.id, estatus_id: est?.id || null, estatus_nombre: nombre || est?.nombre, en: reloj(D), comentario });
  const garantiaDe = (D, unidadId) => D.garantias.filter((g) => g.unidad_id === unidadId).at(-1) || null;
  const garantiaPendiente = (D, u) => estatusDe(u).tipo === 'garantia' && garantiaDe(D, u.id)?.cubre === null;

  // Recepción confirma que la pieza llegó: con fotos, y el anticipo si lo hubo (se captura una sola vez).
  function recibir(D, unidadId, { fotos, anticipo, forma, comprobante } = {}) {
    const u = M.unidad(D, unidadId), cb = cobroDe(D, unidadId);
    if (!u || estatusDe(u).tipo !== 'por_ingresar') return no('Esa pieza ya estaba recibida.');
    if (!(fotos > 0)) return no('Registra al menos una foto de cómo llega.');
    const monto = Number(anticipo) || 0;
    if (monto < 0 || monto > cb.precio) return no('El anticipo no puede ser mayor que el precio.');
    if (monto && !forma) return no('Escoge la forma de pago del anticipo.');
    u.fotos_ingreso = fotos;
    if (monto) Object.assign(cb, { anticipo: monto, fecha_anticipo: reloj(D), forma_pago: forma, comprobante: comprobante || '' });
    const q = D.cotizaciones.filter((x) => x.cliente_id === u.cliente_id && x.estado === 'aceptada').at(-1);
    if (q?.dias_trabajo) u.fecha_promesa = reloj(D) + q.dias_trabajo * DIA;
    M.avanzarPieza(D, unidadId);
    return { ok: true };
  }
  function liquidar(D, unidadId, { forma, comprobante } = {}) {
    const u = M.unidad(D, unidadId), cb = cobroDe(D, unidadId), saldo = saldoDe(cb);
    if (!saldo) return no('No hay saldo pendiente.');
    if (!forma) return no('Escoge la forma de pago.');
    Object.assign(cb, { liquidado: true, fecha_liquidado: reloj(D), forma_liquidacion: forma, comprobante_liquidacion: comprobante || '' });
    M.anota(D, u.cliente_id, `Liquidó ${R.pesos(saldo)} (${forma}) · folio ${u.folio}`);
    return { ok: true, saldo };
  }
  function entregar(D, unidadId, { fotos = 0, conSaldo = false } = {}) {
    const u = M.unidad(D, unidadId);
    if (!u || estatusDe(u).tipo !== 'lista') return no('Solo se entrega una pieza que está lista.');
    if (saldoDe(cobroDe(D, unidadId)) && !conSaldo) return no('Tiene saldo pendiente: regístralo o marca «Entregar con saldo».');
    u.fotos_entrega = fotos;
    M.cerrarTareas(D, u.cliente_id, 'entrega');
    M.avanzarPieza(D, unidadId);
    return { ok: true };
  }

  // ---------- garantía ----------
  function registrarGarantia(D, unidadId, { motivo, fotos = 0 } = {}) {
    const u = M.unidad(D, unidadId), est = estatusTipo('garantia');
    if (!u || estatusDe(u).tipo !== 'entregada') return no('Solo regresa por garantía una pieza ya entregada.');
    if (!String(motivo || '').trim()) return no('Escribe el motivo de la garantía.');
    u.estatus_id = est.id;
    D.garantias.push({ id: 'g' + (D.garantias.length + 1), unidad_id: u.id, en: reloj(D), motivo: motivo.trim(), fotos, cubre: null, nota: '' });
    historial(D, u, est, null, 'Motivo: ' + motivo.trim());
    M.anota(D, u.cliente_id, `Regresó por garantía (folio ${u.folio}): ${motivo.trim()}`);
    M.tarea(D, u.cliente_id, 'garantia', `Decidir si cubre la garantía del folio ${u.folio}: ${motivo.trim()}. ${M.resumen(D, u.cliente_id)}`);
    M.enviar(D, u.cliente_id, `Recibimos tu pieza ${u.folio} para revisar la garantía. Te avisamos la respuesta.`, { categoria: 'utilidad' });
    return { ok: true };
  }
  function decidirGarantia(D, unidadId, cubre, nota = '') {
    const u = M.unidad(D, unidadId), g = garantiaDe(D, unidadId);
    if (!u || !garantiaPendiente(D, u)) return no('No hay una garantía por decidir.');
    if (!cubre && !nota.trim()) return no('Escribe por qué no cubre.');
    g.cubre = cubre;
    g.nota = nota.trim();
    historial(D, u, null, cubre ? 'Garantía cubierta' : 'Garantía no cubierta', g.nota);
    M.cerrarTareas(D, u.cliente_id, 'garantia');
    M.anota(D, u.cliente_id, `${cubre ? 'Garantía cubierta' : 'Garantía no cubierta'} (folio ${u.folio})`);
    if (cubre) M.enviar(D, u.cliente_id, `Tu garantía sí procede: atendemos tu pieza ${u.folio} sin costo.`, { categoria: 'utilidad' });
    else {
      // Explicar un «no» es cosa de una persona: la IA no lo manda sola.
      const est = estatusTipo('entregada');
      u.estatus_id = est.id;
      historial(D, u, est, null, 'Regresa a Entregada: la garantía no cubre');
      M.tarea(D, u.cliente_id, 'responder', `Explicarle por qué no cubre la garantía del folio ${u.folio}: ${g.nota}`);
    }
    return { ok: true };
  }
  function asignarGarantia(D, unidadId, artesana) {
    const u = M.unidad(D, unidadId), g = garantiaDe(D, unidadId);
    if (!u || estatusDe(u).tipo !== 'garantia' || g?.cubre !== true) return no('Primero el administrador debe aprobar la garantía.');
    if (!artesana) return no('Elige a la artesana.');
    u.asignado_a = artesana;
    const est = CRM.datos.ESTATUS.find((e) => e.nombre === 'En reparación');
    u.estatus_id = est.id;
    historial(D, u, est, null, `Garantía asignada a ${artesana}`);
    M.anota(D, u.cliente_id, `Garantía asignada a ${artesana} (folio ${u.folio})`);
    M.enviar(D, u.cliente_id, `Aviso: tu pieza ${u.folio} está en «${est.nombre}» por garantía.`, { categoria: 'utilidad' });
    return { ok: true };
  }

  // ---------- lo que toca con el paso del tiempo ----------
  function revisarFechas(D) {
    const t = reloj(D);
    for (const u of D.unidades) {
      const tipo = estatusDe(u).tipo;
      // Entrega próxima o vencida: tarea para el equipo, una sola vez cada una.
      if (u.fecha_promesa && ['inicio', 'proceso', 'bunker'].includes(tipo)) {
        if (t > u.fecha_promesa && !u.aviso_vencida) { u.aviso_vencida = true; M.tarea(D, u.cliente_id, 'atrasada', `Entrega vencida: folio ${u.folio}`); }
        else if (t > u.fecha_promesa - 2 * DIA && t <= u.fecha_promesa && !u.aviso_proxima) { u.aviso_proxima = true; M.tarea(D, u.cliente_id, 'proxima', `Entrega próxima: folio ${u.folio}`); }
      }
      if (tipo !== 'entregada' || !u.fecha_entrega || !D.modulos.postventa) continue;
      const c = M.cliente(D, u.cliente_id), o = M.oportunidad(D, c.id);
      u.reactivaciones ||= [];
      for (const dias of D.ajustes.reactivacion_dias) {
        const toca = siguienteHabil(u.fecha_entrega + dias * DIA, D.ajustes.horario);
        if (u.reactivaciones.includes(dias) || t < toca) continue;
        u.reactivaciones.push(dias);
        // Es promoción: solo WhatsApp con permiso. No si pidió la baja, la atiende una persona o ya volvió a comprar.
        if (c.canal !== 'WhatsApp' || !c.consentimiento || c.baja || c.persona || o.unidad_id !== u.id) continue;
        const valores = { nombre: c.nombre.split(' ')[0], dias, pieza: u.marca_modelo };
        M.enviar(D, c.id, D.ajustes.plantillas.reactivacion.replace(/\{(\w+)\}/g, (_, k) => valores[k] ?? ''), { categoria: 'mercadotecnia' });
        M.anota(D, c.id, `Reactivación a los ${dias} días`);
      }
    }
  }

  Object.assign(M, { cobroDe, saldoDe, recibir, liquidar, entregar, garantiaDe, garantiaPendiente, registrarGarantia, decidirGarantia, asignarGarantia, revisarFechas });
})();

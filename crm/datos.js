// Datos inventados. Imitan las tablas del taller (unidades, estatus, historial, cobros) más las del CRM:
// un solo cliente, una sola pieza y un solo folio.
'use strict';
globalThis.CRM = globalThis.CRM || {};
(() => {
  const { HORA, DIA } = CRM.reloj;
  const VERSION = 6;
  const ETAPAS = ['Nuevo', 'Calificado', 'Por cotizar (humano)', 'Cotizado', 'Aceptado', 'En taller', 'Entregado', 'Postventa'];
  const COLOR_ETAPA = ['#c9b896', '#b5a17d', '#b7791f', '#a08b67', '#8a7655', '#5d4f39', '#2b2620', '#7a1f2b'];
  const E = { nuevo: 0, calificado: 1, porCotizar: 2, cotizado: 3, aceptado: 4, taller: 5, entregado: 6, postventa: 7 };
  // Los mismos tipos que el taller, más «Por ingresar»: aceptó la cotización y la pieza aún no llega.
  const ESTATUS = [['por_ingresar', 'Por ingresar', '#c9b896'], ['inicio', 'Recibida', '#a08b67'], ['proceso', 'En limpieza', '#8a7655'], ['proceso', 'En reparación', '#736246'], ['bunker', 'Control de calidad', '#463c2d'], ['lista', 'Lista para entregar', '#2b2620'], ['entregada', 'Entregada', '#151515'], ['garantia', 'Garantía', '#b7791f']]
    .map(([tipo, nombre, color], i) => ({ id: 'e' + i, tipo, nombre, color, orden: i }));
  const estatusDe = (u) => ESTATUS.find((e) => e.id === u.estatus_id);
  const estatusTipo = (tipo) => ESTATUS.find((e) => e.tipo === tipo);
  const AJUSTES = {
    horario: { dias: [1, 2, 3, 4, 5, 6], desde: 10, hasta: 19 },
    anticipo: { tipo: '', valor: null }, // todavía sin decidir
    recordatorio_horas: 16, plantilla_dias: 3, vigencia_dias: 7, reactivacion_dias: [30, 90],
    artesanas: ['Lucía', 'Carmen'],
    plantillas: {
      cot_recordatorio: '{nombre}, ¿tuvo oportunidad de revisar su cotización? Si tiene alguna duda, {especialista} con gusto le atenderá.',
      cot_plantilla: 'Buenas tardes, {nombre}. Su cotización sigue vigente. ¿Desea que continuemos? Responda BAJA si prefiere no recibir más mensajes.',
      reactivacion: 'Buenas tardes, {nombre}. Han pasado {dias} días desde la entrega de su {pieza}. Si desea una revisión de cuidado, con gusto le atendemos. Responda BAJA si prefiere no recibir más mensajes.',
    },
    especialista: 'nuestra especialista en restauración',
    marcas_alto_valor: ['Hermès', 'Hermes', 'Birkin', 'Kelly'],
    fuera_de_catalogo: ['forro', 'zapato', 'chamarra', 'ropa', 'cinturón', 'grabado', 'iniciales', 'cambiar de color'],
  };
  const CATALOGO = [
    ['Limpieza profunda', 850, ['limpieza', 'limpiar', 'mancha', 'manchada', 'manchado', 'sucia', 'sucio']],
    ['Restauración de color', 1800, ['color', 'tinte', 'teñir', 'pintura', 'pintar', 'decolorada', 'decolorado']],
    ['Cambio de asas', 2200, ['asa', 'correa']],
    ['Costura y refuerzo', 900, ['costura', 'descosido', 'descosida', 'descosió', 'roto', 'rota', 'hilo']],
    ['Cambio de cierre', 700, ['cierre', 'zíper', 'zipper']],
    ['Hidratación de piel', 550, ['reseca', 'reseco', 'resequedad', 'hidratar', 'hidratación', 'rayón', 'rayones', 'raspón', 'raspones']],
  ].map(([nombre, desde, sinonimos], i) => ({ id: 's' + i, nombre, desde, sinonimos, claves: CRM.reglas.clavesDe(sinonimos) }));

  function inicial(ahora) {
    const D = {
      version: VERSION, desfase: 0, negocio: 'Olga Haeberli', color: '#7a1f2b', modulos: { pagos: true, envios: true, postventa: true },
      ajustes: structuredClone(AJUSTES), catalogo: structuredClone(CATALOGO), siguienteFolio: 214,
      clientes: [], oportunidades: [], unidades: [], historial: [], cobros: [], mensajes: [], eventos: [], tareas: [], envios: [], cotizaciones: [], garantias: [], resumenes: [], flujo: CRM.flujo.nuevoRegistro(ahora),
    };
    const alta = (id, nombre, tel, canal, etapa, pieza, dano, horas, chat, extra = {}) => {
      const t = ahora - horas * HORA;
      D.clientes.push({ id, nombre, tel, canal, consentimiento: canal === 'WhatsApp', baja: false, persona: false, recordatorios: [], tareaSeguimiento: false, ...extra.cliente });
      D.oportunidades.push({ id: 'o' + id, cliente_id: id, etapa, pieza, dano, servicios: [], total: 0, envio: false, perdido: '', unidad_id: null, ...extra.op });
      chat.forEach(([de, texto], i) => D.mensajes.push({ cliente_id: id, de, texto, en: t - (chat.length - 1 - i) * 60e3, como: 'libre' }));
      D.eventos.push({ cliente_id: id, que: 'Escribió por ' + canal, en: t - 2 * DIA });
    };
    const pieza = (opId, folio, tipoEstatus, trabajo, asignado, precio) => {
      const op = D.oportunidades.find((o) => o.id === opId), est = ESTATUS.filter((e) => e.tipo === tipoEstatus).pop();
      const u = { id: 'u' + folio, folio, cliente_id: op.cliente_id, marca_modelo: op.pieza, trabajo, estatus_id: est.id, asignado_a: asignado || null, creado_en: ahora - 6 * DIA };
      D.unidades.push(u);
      D.cobros.push({ unidad_id: u.id, precio, anticipo: null, liquidado: tipoEstatus === 'entregada' });
      D.historial.push({ unidad_id: u.id, estatus_id: est.id, estatus_nombre: est.nombre, en: ahora - DIA, comentario: '' });
      op.unidad_id = u.id; op.total = precio; op.servicios = [trabajo];
    };
    alta('c1', 'Mariana López', '55 1111 2233', 'Instagram', E.calificado, 'Louis Vuitton Speedy 30', 'Color gastado en las asas', 3,
      [['cliente', 'Hola, se le gastaron las asas a mi Speedy 30, ¿la arreglan?'], ['ia', '¡Hola, Mariana! Sí trabajamos las asas. ¿Me mandas dos fotos?']]);
    alta('c2', 'Fernanda Ruiz', '81 4455 8899', 'WhatsApp', E.cotizado, 'Chanel Classic Flap', 'Rayones y piel reseca', 20,
      [['cliente', 'Mi Chanel tiene rayones'], ['cliente', '📷 Foto'], ['persona', 'Fernanda, te mando la cotización: $2,350.']], { op: { servicios: ['Hidratación de piel', 'Restauración de color'], total: 2350 } });
    alta('c3', 'Paola Méndez', '33 2233 4455', 'Facebook', E.taller, 'Gucci Marmont', 'Cierre roto', 50, [['cliente', 'Perfecto, se las envío'], ['ia', 'Gracias, te avisamos en cuanto llegue.']], { op: { envio: true } });
    alta('c7', 'Regina Castro', '55 3030 4040', 'Instagram', E.taller, 'Coach Tabby', 'Manchas', 8, [['cliente', 'Gracias'], ['ia', '¡A ti!']]);
    alta('c8', 'Sofía Vargas', '81 7070 1212', 'WhatsApp', E.aceptado, 'Fendi Baguette', 'Asas', 30, [['cliente', 'Acepto, la llevo el lunes'], ['ia', '¡Gracias! Te esperamos.']]);
    alta('c4', 'Andrea Salas', '55 9988 7766', 'WhatsApp', E.entregado, 'Prada Galleria', 'Limpieza', 96, [['cliente', 'Ya la recogí, quedó muy bien']]);
    alta('c5', 'Ximena Torres', '55 6677 8800', 'Instagram', E.nuevo, '', '', 1,
      [['cliente', 'Compré una bolsa usada, ¿me dicen si es original?'], ['ia', 'No certificamos autenticidad por mensaje. Te paso con nuestra especialista.'], ['nota', 'La IA dejó de responder: Duda de autenticidad']], { cliente: { persona: true } });
    alta('c6', 'Lucía Herrera', '81 3344 1122', 'WhatsApp', E.postventa, 'Dior Saddle', 'Asas y costura', 200, [['cliente', 'Todo excelente, gracias']]);
    pieza('oc3', '0212', 'proceso', 'Cambio de cierre', 'Lucía', 700);
    pieza('oc7', '0213', 'inicio', 'Limpieza profunda', null, 850);
    pieza('oc8', '0211', 'por_ingresar', 'Cambio de asas', null, 2200);
    pieza('oc4', '0209', 'entregada', 'Limpieza profunda', 'Carmen', 850);
    pieza('oc6', '0198', 'entregada', 'Cambio de asas', 'Carmen', 3100);
    // Dónde va cada quien en el flujo (para la medición y para que la demostración siga la conversación).
    const enFlujo = (id, nodo, visitados, fotos = 0) => Object.assign(D.clientes.find((c) => c.id === id), { fotos, flujo: { nodo, esperando: !!nodo, iniciado: true, visitados, intentos: 0, hasta: null } });
    const inicio = ['crear', 'conocido', 'saludo', 'necesidad'];
    enFlujo('c1', 'fotos', [...inicio, 'catalogo', 'hay_pieza', 'fotos']);
    enFlujo('c2', null, [...inicio, 'catalogo', 'hay_pieza', 'fotos', 'precio', 'agendar', 'hay_tel', 'horario', 'listo', 'paquete'], 1);
    enFlujo('c5', null, inicio);
    const o2 = D.oportunidades.find((o) => o.cliente_id === 'c2');
    D.cotizaciones.push({ id: 'q1', cliente_id: 'c2', oportunidad_id: o2.id, total: 2350, servicios: o2.servicios, dias_trabajo: 12, creada_en: ahora - 20 * HORA, vence_en: ahora - 20 * HORA + 7 * DIA, estado: 'enviada' });
    // Las entregadas de ejemplo ya traen fecha y fotos, para probar garantía y reactivación.
    for (const u of D.unidades.filter((x) => estatusDe(x).tipo === 'entregada')) Object.assign(u, { fecha_entrega: ahora - 4 * DIA, fotos_ingreso: 4, fotos_entrega: 2 });
    D.tareas.push({ id: 't1', cliente_id: 'c5', tipo: 'responder', texto: 'Responder: Duda de autenticidad', en: ahora - HORA, hecha: false });
    return D;
  }

  CRM.datos = { VERSION, ETAPAS, COLOR_ETAPA, E, ESTATUS, estatusDe, estatusTipo, inicial };
})();

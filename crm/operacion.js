// Operación: permisos por rol, resumen del día, reportes, búsqueda y respaldo. Solo calcula; no toca la pantalla.
// En la demostración los roles se escogen con «Ver como»; en la app real los haría cumplir el servidor.
'use strict';
globalThis.CRM = globalThis.CRM || {};
(() => {
  const { DIA, ahora: reloj } = CRM.reloj;
  const { E, estatusDe } = CRM.datos;
  const M = CRM.motor;

  // ---------- roles ----------
  const ADMIN = ['Administrador'], VENTAS = 'Ventas / especialista';
  const base = (rol) => (String(rol).startsWith('Técnico/a') ? 'Técnico/a' : rol);
  const artesanaDe = (rol) => String(rol).split(' · ')[1] || '';
  const roles = (D) => [...ADMIN, VENTAS, 'Recepción', 'Supervisor/a', ...D.ajustes.artesanas.map((a) => 'Técnico/a · ' + a)];
  const PERMISOS = {
    dinero: [...ADMIN, VENTAS, 'Recepción'], cliente: [...ADMIN, VENTAS, 'Recepción', 'Supervisor/a'], conversar: [...ADMIN, VENTAS, 'Recepción'],
    cotizar: [...ADMIN, VENTAS], recibir: [...ADMIN, 'Recepción'], cobrar: [...ADMIN, 'Recepción'], entregar: [...ADMIN, 'Recepción'],
    garantia: [...ADMIN, 'Recepción'], decidir: ADMIN, asignar: [...ADMIN, 'Supervisor/a'],
    automatizar: ADMIN, ajustes: ADMIN, reportes: ADMIN, exportar: ADMIN,
  };
  const puede = (rol, accion) => !!PERMISOS[accion]?.includes(base(rol));
  const RUTAS = { inicio: [...ADMIN, VENTAS, 'Recepción', 'Supervisor/a'], bandeja: PERMISOS.conversar, embudo: [...ADMIN, VENTAS, 'Recepción'], clientes: PERMISOS.cliente, cliente: PERMISOS.cliente, reportes: ADMIN, auto: ADMIN, meta: ADMIN, ajustes: ADMIN };
  // La artesana trabaja en el taller y no entra al CRM. Las demás rutas sin lista las abre cualquiera del equipo.
  const puedeVer = (rol, ruta) => ruta === 'seguimiento' || (base(rol) !== 'Técnico/a' && (!RUTAS[ruta || 'inicio'] || RUTAS[ruta || 'inicio'].includes(base(rol))));
  const misPiezas = (D, rol) => (base(rol) === 'Técnico/a' ? D.unidades.filter((u) => u.asignado_a === artesanaDe(rol)) : D.unidades);
  // La artesana avanza solo las suyas y hasta «terminada»; la supervisora aprueba la calidad; entregar es de la oficina.
  function puedeAvanzar(D, rol, u) {
    const sig = M.siguienteEstatus(u), r = base(rol);
    if (!sig || estatusDe(u).tipo === 'por_ingresar') return false;
    if (r === 'Técnico/a') return u.asignado_a === artesanaDe(rol) && ['proceso', 'bunker'].includes(sig.tipo);
    if (r === 'Supervisor/a') return ['proceso', 'bunker', 'lista'].includes(sig.tipo);
    return ADMIN.includes(r);
  }

  // ---------- tareas (la lista diaria) ----------
  const TAREAS_DE = { 'Recepción': ['cita', 'entrega', 'proxima', 'atrasada'], 'Supervisor/a': ['proxima', 'atrasada'], 'Técnico/a': [], [VENTAS]: ['responder', 'cotizar', 'vencida', 'seguimiento', 'avisar', 'cita', 'entrega', 'proxima', 'atrasada'] };
  function tareasDe(D, rol) {
    const tipos = TAREAS_DE[base(rol)];
    return D.tareas.filter((t) => !t.hecha && (!tipos || tipos.includes(t.tipo))).sort((a, b) => (b.prioridad === 'alta') - (a.prioridad === 'alta') || a.en - b.en);
  }

  // ---------- resumen de la mañana ----------
  const primerContacto = (D, id) => Math.min(...[...M.chat(D, id), ...D.eventos.filter((e) => e.cliente_id === id)].map((x) => x.en), reloj(D));
  const mismoDia = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();
  const saldos = (D) => D.unidades.filter((u) => estatusDe(u).tipo !== 'por_ingresar').reduce((s, u) => s + M.saldoDe(M.cobroDe(D, u.id)), 0);
  const vencidas = (D) => D.unidades.filter((u) => u.fecha_promesa && reloj(D) > u.fecha_promesa && ['inicio', 'proceso', 'bunker'].includes(estatusDe(u).tipo));
  function resumenDia(D) {
    const t = reloj(D);
    return {
      nuevos: D.clientes.filter((c) => t - primerContacto(D, c.id) < DIA).length,
      por_cotizar: D.oportunidades.filter((o) => o.etapa === E.porCotizar && !o.perdido).length,
      sin_respuesta: D.cotizaciones.filter((q) => q.estado === 'enviada').length,
      esperan_persona: new Set(D.tareas.filter((x) => !x.hecha && x.tipo === 'responder').map((x) => x.cliente_id)).size,
      entregas_hoy: D.unidades.filter((u) => estatusDe(u).tipo === 'lista' || (u.fecha_promesa && mismoDia(u.fecha_promesa, t) && !['entregada', 'por_ingresar'].includes(estatusDe(u).tipo))).length,
      saldos: saldos(D),
    };
  }
  // Se guarda una vez al día, al abrir el horario laboral.
  function guardarResumen(D) {
    const t = reloj(D), h = D.ajustes.horario, d = new Date(t), dia = d.toDateString();
    if (!h.dias.includes(d.getDay()) || d.getHours() < h.desde || D.resumenes.some((r) => r.dia === dia)) return;
    D.resumenes.push({ dia, en: t, ...resumenDia(D) });
  }

  // ---------- reportes ----------
  function reportes(D, dias = 0) {
    const t = reloj(D), desde = dias ? t - dias * DIA : 0;
    const conChat = D.clientes.filter((c) => M.chat(D, c.id).some((m) => m.en >= desde));
    const canales = ['WhatsApp', 'Instagram', 'Facebook'].map((canal) => {
      const l = D.clientes.filter((c) => c.canal === canal && primerContacto(D, c.id) >= desde);
      return { canal, llegaron: l.length, compraron: l.filter((c) => D.unidades.some((u) => u.cliente_id === c.id)).length };
    });
    const esperas = conChat.map((c) => {
      const l = M.chat(D, c.id), a = l.find((m) => m.de === 'cliente' && m.en >= desde), b = a && l.find((m) => (m.de === 'ia' || m.de === 'persona') && m.en >= a.en);
      return b ? (b.en - a.en) / 60e3 : null;
    }).filter((x) => x !== null);
    const cots = D.cotizaciones.filter((q) => q.creada_en >= desde && q.estado !== 'reemplazada');
    const vendidas = D.unidades.filter((u) => u.creado_en >= desde);
    const ventas = vendidas.reduce((s, u) => s + Number(M.cobroDe(D, u.id).precio || 0), 0);
    const conHumano = (c) => M.chat(D, c.id).some((m) => m.de === 'persona') || D.eventos.some((e) => e.cliente_id === c.id && /^(Pasó a una persona|Una persona tomó)/.test(e.que)) || c.persona;
    const escalaciones = [...Array(7)].map((_, i) => {
      const dia = t - (6 - i) * DIA;
      return { dia, n: D.eventos.filter((e) => e.que.startsWith('Pasó a una persona') && mismoDia(e.en, dia)).length };
    });
    return {
      canales, primera_respuesta_min: esperas.length ? Math.round(esperas.reduce((a, b) => a + b, 0) / esperas.length) : null,
      cotizaciones: cots.length, ganadas: cots.filter((q) => q.estado === 'aceptada').length,
      ventas, piezas: vendidas.length, ticket: vendidas.length ? Math.round(ventas / vendidas.length) : 0,
      saldos: saldos(D), vencidas: vencidas(D).length,
      sin_humano: conChat.length ? Math.round(conChat.filter((c) => !conHumano(c)).length * 100 / conChat.length) : null,
      escalaciones,
    };
  }

  // ---------- búsqueda, duplicados y respaldo ----------
  const digitos = (t) => String(t || '').replace(/\D/g, '').slice(-10);
  const duplicados = (D, c) => (digitos(c.tel).length === 10 ? D.clientes.filter((x) => x.id !== c.id && digitos(x.tel) === digitos(c.tel)) : []);
  function buscar(D, rol, consulta) {
    const q = String(consulta || '').trim().toLowerCase();
    if (q.length < 2) return [];
    const hay = (...v) => v.some((x) => String(x || '').toLowerCase().includes(q));
    const r = [], verCliente = puede(rol, 'cliente'), num = q.replace(/\D/g, '');
    if (verCliente) for (const c of D.clientes) if (hay(c.nombre, c.tel, ...(c.etiquetas || [])) || (num.length >= 4 && digitos(c.tel).includes(num))) r.push({ tipo: 'Cliente', titulo: c.nombre, detalle: `${c.canal} · ${c.tel || 'sin teléfono'}`, ruta: '#/cliente/' + c.id });
    for (const u of misPiezas(D, rol)) if (hay(u.folio, u.marca_modelo, u.trabajo)) r.push({ tipo: 'Pieza', titulo: `${u.folio} · ${u.marca_modelo}`, detalle: estatusDe(u).nombre, ruta: verCliente ? '#/cliente/' + u.cliente_id : '#/taller' });
    if (puede(rol, 'conversar')) for (const m of D.mensajes.filter((x) => x.de !== 'nota' && hay(x.texto)).slice(-10)) r.push({ tipo: 'Mensaje', titulo: M.cliente(D, m.cliente_id)?.nombre || '', detalle: m.texto, ruta: '#/bandeja/' + m.cliente_id });
    return r.slice(0, 40);
  }
  // Un texto que empieza con = + - @ se ejecutaría como fórmula al abrir el archivo en Excel.
  const celda = (v) => { let t = String(v ?? ''); if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; return `"${t.replace(/"/g, '""')}"`; };
  function csvClientes(D) {
    const filas = D.clientes.map((c) => {
      const piezas = D.unidades.filter((u) => u.cliente_id === c.id);
      return [c.nombre, c.tel, c.canal, c.baja ? 'Baja' : c.consentimiento ? 'Sí' : 'No', (c.etiquetas || []).join(' '), piezas.map((u) => u.folio).join(' '), piezas.reduce((s, u) => s + M.saldoDe(M.cobroDe(D, u.id)), 0)];
    });
    return [['Nombre', 'Teléfono', 'Canal', 'Permiso', 'Etiquetas', 'Folios', 'Saldo'], ...filas].map((f) => f.map(celda).join(',')).join('\r\n');
  }

  CRM.operacion = { base, artesanaDe, roles, puede, puedeVer, misPiezas, puedeAvanzar, tareasDe, resumenDia, guardarResumen, reportes, duplicados, buscar, csvClientes };
})();

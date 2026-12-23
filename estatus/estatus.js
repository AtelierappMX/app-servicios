// Estatus de una pieza para el cliente. El código va después de «#», así no queda en los registros de ningún servidor web.
// El servidor decide qué se ve (public.seguimiento_publico); aquí todo se escribe como texto, nunca como HTML.
'use strict';
(() => {
  const S = window.TALLER_NUBE || {}, $ = (id) => document.getElementById(id), caja = $('contenido');
  const PASOS = [['inicio', 'Recibida'], ['proceso', 'En proceso'], ['bunker', 'Control de calidad'], ['lista', 'Lista para entregar'], ['entregada', 'Entregada']];
  const TITULO = { por_recibir: 'Esperamos su pieza', inicio: 'Recibimos su pieza', proceso: 'Estamos trabajando en su pieza', bunker: 'Revisamos los últimos detalles', lista: 'Su pieza está lista', entregada: 'Su pieza fue entregada', garantia: 'Su pieza está en garantía' };
  const el = (tag, texto, clase) => { const e = document.createElement(tag); if (texto != null) e.textContent = texto; if (clase) e.className = clase; return e; };
  const fecha = (f, conHora) => { const d = new Date(conHora ? f : String(f).slice(0, 10) + 'T12:00:00'); return isNaN(d) ? '' : d.toLocaleDateString('es-MX', { day: 'numeric', month: 'long', ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) }); };
  const dinero = (n) => Number(n).toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });

  function vestir(d) {
    const c = /^#[0-9a-f]{6}$/i.test(d.color || '') ? d.color : '#7a1f2b', raiz = document.documentElement.style;
    const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(c.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    raiz.setProperty('--marca', c); raiz.setProperty('--sobre-marca', 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.3 ? '#151515' : '#ffffff'); // letra legible con cualquier color
    document.querySelector('meta[name=theme-color]').content = c;
    const logo = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(d.logo || '');
    if (logo) $('logo').src = d.logo;
    $('logo').hidden = !logo; $('logo').alt = logo ? d.negocio || '' : '';
    $('negocio').textContent = logo ? '' : d.negocio || '';
    document.title = `Pieza ${d.folio || ''}${d.negocio ? ' · ' + d.negocio : ''}`;
  }
  function mensaje(texto, reintentar) {
    caja.replaceChildren(el('p', texto, 'aviso'));
    if (reintentar) { const b = el('button', 'Volver a intentar', 'boton'); b.type = 'button'; b.onclick = cargar; caja.append(b); }
  }
  function pintar(d) {
    vestir(d);
    const enviada = d.estatus === 'Enviada', n = [];
    n.push(el('p', [d.folio && 'Folio ' + d.folio, d.pieza].filter(Boolean).join(', '), 'pieza'), el('h1', enviada ? 'Su pieza va en camino' : TITULO[d.tipo_estatus] || d.estatus || 'Recibimos su pieza'));
    if (d.tipo_estatus === 'garantia') n.push(el('p', 'La tenemos de regreso para revisarla.', 'nota'));
    else {
      const va = PASOS.findIndex(([t]) => t === d.tipo_estatus), lista = el('ol', null, 'pasos');
      PASOS.forEach(([t, nombre], i) => {
        const li = el('li', t === 'lista' && enviada ? 'Enviada' : nombre, i < va || (i === va && t === 'entregada') ? 'hecho' : i === va ? 'actual' : '');
        if (i === va) li.setAttribute('aria-current', 'step');
        const f = t === 'inicio' ? d.recibida : t === 'entregada' ? d.entregada : null;
        if (f && i <= va) li.append(el('small', fecha(f)));
        lista.append(li);
      });
      n.push(lista);
    }
    const datos = el('dl'), dato = (a, b) => { const x = el('div'); x.append(el('dt', a), el('dd', b)); datos.append(x); };
    if (d.entrega_estimada && d.tipo_estatus !== 'entregada') dato('Entrega estimada', fecha(d.entrega_estimada));
    if (d.con_saldo) dato('Saldo pendiente', Number(d.saldo) > 0 ? dinero(d.saldo) : 'Sin saldo pendiente');
    if (d.actualizado) dato('Última actualización', fecha(d.actualizado));
    if (datos.children.length) n.push(datos);
    let tel = String(d.telefono || '').replace(/\D/g, '');
    if (tel.length >= 10) {
      if (tel.length === 10) tel = '52' + tel;
      const a = el('a', 'Escribir por WhatsApp', 'boton'); a.rel = 'noopener noreferrer'; a.target = '_blank';
      a.href = `https://wa.me/${tel}?text=${encodeURIComponent(`Hola, tengo una duda sobre mi pieza con folio ${d.folio || ''}.`)}`; n.push(a);
    }
    n.push(el('p', `Este enlace funciona hasta el ${fecha(d.vence_en, true)}. Ábralo cuando quiera para ver el estatus al día.`, 'pie'));
    caja.replaceChildren(...n);
  }
  let turno = 0;
  async function cargar() {
    const mio = ++turno, codigo = location.hash.slice(1);
    if (!/^[0-9a-f]{64}$/.test(codigo)) return mensaje('Este enlace no está completo. Pida al taller que se lo envíe otra vez.');
    const corte = new AbortController(), reloj = setTimeout(() => corte.abort(), 20_000);
    try {
      const r = await fetch(`${S.url}/rest/v1/rpc/seguimiento_publico`, { method: 'POST', signal: corte.signal, headers: { apikey: S.llave, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_codigo: codigo }) });
      if (!r.ok) throw new Error(r.status);
      const d = await r.json();
      if (mio !== turno) return;
      if (d) pintar(d); else mensaje('Este enlace ya no está disponible. Pida uno nuevo al taller.');
    } catch { if (mio === turno && !caja.querySelector('h1')) mensaje('No se pudo consultar. Revise su internet.', true); }
    finally { clearTimeout(reloj); }
  }
  addEventListener('hashchange', cargar);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) cargar(); }); // al volver a la pestaña se pone al día
  cargar();
})();

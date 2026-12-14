// Reloj de la demostración: es la hora real más lo que se haya adelantado. Las reglas reciben la hora como dato.
'use strict';
globalThis.CRM = globalThis.CRM || {};
(() => {
  const HORA = 3600e3, DIA = 24 * HORA;
  const ahora = (D) => Date.now() + (D.desfase || 0);
  const habil = (t, h) => { const d = new Date(t); return h.dias.includes(d.getDay()) && d.getHours() >= h.desde && d.getHours() < h.hasta; };
  // Primer momento en horario laboral a partir de t.
  function siguienteHabil(t, h) {
    const d = new Date(t);
    for (let i = 0; i < 15 && !habil(d.getTime(), h); i++) {
      if (!h.dias.includes(d.getDay()) || d.getHours() >= h.hasta) d.setDate(d.getDate() + 1);
      d.setHours(h.desde, 0, 0, 0);
    }
    return d.getTime();
  }
  const texto = (t) => new Date(t).toLocaleString('es-MX', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  function hace(t, desde) {
    const m = Math.max(0, Math.round((desde - t) / 60e3));
    if (m < 60) return m < 2 ? 'ahora' : `hace ${m} min`;
    const h = Math.round(m / 60);
    return h < 48 ? `hace ${h} h` : `hace ${Math.round(h / 24)} días`;
  }
  CRM.reloj = { HORA, DIA, ahora, habil, siguienteHabil, texto, hace };
})();

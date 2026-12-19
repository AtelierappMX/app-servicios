// Pantalla de carga de CRM y taller: solo mientras de verdad se está cargando o guardando.
// Mínimo corto para que no parpadee; máximo de seguridad: después se ofrece reintentar, nunca gira para siempre.
'use strict';
(() => {
  const MINIMO = 450, MAXIMO = 20_000, DEMORA_ACCION = 250;
  const caja = document.getElementById('carga');
  if (!caja) return;
  const texto = caja.querySelector('.carga-texto'), error = caja.querySelector('.carga-error');
  let desde = Date.now(), tope = 0, ocultar = 0, abiertas = 0;

  function mostrar(mensaje = 'Cargando', maximo = MAXIMO) {
    clearTimeout(ocultar); clearTimeout(tope);
    if (caja.hidden) desde = Date.now();
    caja.hidden = false; caja.classList.remove('fallo'); error.hidden = true; texto.textContent = mensaje;
    tope = setTimeout(() => { caja.classList.add('fallo'); texto.textContent = 'Está tardando más de lo normal'; error.hidden = false; }, maximo);
  }
  function listo() {
    clearTimeout(tope); clearTimeout(ocultar);
    ocultar = setTimeout(() => { caja.hidden = true; }, Math.max(0, MINIMO - (Date.now() - desde)));
  }
  // Para acciones que pueden tardar: si terminan enseguida no se muestra nada. Devuelve la función para cerrar.
  function ocupado(mensaje = 'Guardando', maximo = 45_000) {
    abiertas++;
    const espera = setTimeout(() => mostrar(mensaje, maximo), DEMORA_ACCION);
    let cerrado = false;
    return () => { if (cerrado) return; cerrado = true; clearTimeout(espera); if (--abiertas <= 0) { abiertas = 0; if (!caja.hidden) listo(); } };
  }
  // Aviso discreto para actualizaciones en segundo plano (esquina inferior derecha). No tapa ni bloquea nada.
  // Si la actualización dura menos de 400 ms no se muestra; una vez visible se queda al menos 700 ms para que no titile.
  const pildora = document.createElement('div');
  pildora.className = 'carga-fondo'; pildora.hidden = true; pildora.setAttribute('aria-hidden', 'true'); pildora.textContent = 'Cargando…';
  document.body.append(pildora);
  let enFondo = 0, aparece = 0, desaparece = 0, visibleDesde = 0;
  function fondo() {
    enFondo++;
    clearTimeout(desaparece);
    if (enFondo === 1) {
      clearTimeout(aparece);
      aparece = setTimeout(() => { visibleDesde = Date.now(); pildora.hidden = false; requestAnimationFrame(() => pildora.classList.add('ver')); }, 400);
    }
    let cerrado = false;
    return () => {
      if (cerrado) return; cerrado = true;
      if (--enFondo > 0) return;
      enFondo = 0; clearTimeout(aparece);
      if (pildora.hidden) return;
      desaparece = setTimeout(() => { pildora.classList.remove('ver'); setTimeout(() => { if (!enFondo) pildora.hidden = true; }, 250); }, Math.max(0, 700 - (Date.now() - visibleDesde)));
    };
  }
  window.Carga = { mostrar, listo, ocupado, fondo };

  caja.querySelector('[data-carga=reintentar]').addEventListener('click', () => location.reload());
  caja.querySelector('[data-carga=cerrar]').addEventListener('click', () => { clearTimeout(tope); caja.hidden = true; });

  // Al abrir: se quita en cuanto la app pinta algo distinto de su «Cargando…» inicial.
  mostrar();
  const app = document.getElementById('app');
  const pintada = () => !!app && app.children.length > 0 && !/^Cargando…?$/.test(app.textContent.trim());
  const vigia = new MutationObserver(() => { if (pintada()) { vigia.disconnect(); listo(); } });
  if (app) { vigia.observe(app, { childList: true, subtree: true }); if (pintada()) { vigia.disconnect(); listo(); } }

  // Al pasar del CRM al taller o de regreso se tapa de inmediato; la otra página ya abre con la misma pantalla.
  const aplicacion = (url) => (url.pathname.includes('/crm/') ? 'crm' : url.pathname.includes('/nube/') ? 'taller' : '');
  document.addEventListener('click', (ev) => {
    const a = ev.target.closest('a[href]');
    if (!a || a.target === '_blank' || ev.defaultPrevented || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.button) return;
    const destino = new URL(a.href, location.href);
    if (destino.origin === location.origin && aplicacion(destino) && aplicacion(destino) !== aplicacion(location)) mostrar();
  });
  // Si el navegador regresa con «atrás» a una página guardada, no debe quedar tapada.
  window.addEventListener('pageshow', (ev) => { if (ev.persisted) { clearTimeout(tope); caja.hidden = true; } });

  // Entrada suave solo al cambiar de pantalla (no cuando se actualiza sola).
  // La clase se quita al terminar la entrada: si se quedara puesta, cada vez que la pantalla se vuelve a dibujar sola
  // (sincronización, actualización cada 20 s) todo volvería a desvanecerse y a brincar 6 px, y se vería como parpadeo.
  let quitaEntra = 0;
  window.addEventListener('hashchange', () => {
    if (!app) return;
    clearTimeout(quitaEntra);
    app.classList.remove('entra');
    requestAnimationFrame(() => { app.classList.add('entra'); quitaEntra = setTimeout(() => app.classList.remove('entra'), 500); });
  });
})();

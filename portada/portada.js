// Va primero en la página. Los correos de invitación y de contraseña llegan a la raíz con su código después de «#» (o «?»):
// se mandan completos a la app. Solo los apartados de esta portada se quedan aquí; si agregas uno, súmalo a la lista.
'use strict';
(() => {
  const APARTADOS = ['', '#inicio', '#para-quien', '#que-hace', '#por-dentro', '#lo-que-viene', '#empezar', '#marchante', '#checador', '#contacto', '#lg'];
  const seguir = () => {
    if (!APARTADOS.includes(location.hash) || /[?&](code|token|token_hash|error|error_code)=/.test(location.search)) location.replace('nube/index.html' + location.search + location.hash);
  };
  addEventListener('hashchange', seguir);
  seguir();
  document.addEventListener('DOMContentLoaded', () => {
    const menu = document.getElementById('menu'), abrir = document.getElementById('abrir'), cerrar = document.getElementById('cerrar');
    const pon = (si) => { menu.classList.toggle('abierto', si); abrir.setAttribute('aria-expanded', String(si)); };
    abrir.addEventListener('click', () => { pon(true); cerrar.focus(); });
    cerrar.addEventListener('click', () => { pon(false); abrir.focus(); });
    menu.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => pon(false)));
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && menu.classList.contains('abierto')) { pon(false); abrir.focus(); } });
  });
})();

// La portada no usa «#»: si la dirección trae uno (invitación, contraseña nueva, un enlace viejo de la app) es para la app.
// Se manda completo y sin dejar la portada en el historial.
'use strict';
(() => {
  const seguir = () => {
    if (location.hash.length > 1 || /[?&](code|token|token_hash|error|error_code)=/.test(location.search)) location.replace('nube/index.html' + location.search + location.hash);
  };
  addEventListener('hashchange', seguir);
  seguir();
})();

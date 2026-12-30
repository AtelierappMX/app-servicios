// Leer códigos de barras con la cámara. Usa el lector del navegador si lo tiene (Android y Chrome); si no (iPhone), uno propio para los
// códigos de los productos de tienda: EAN-13, UPC-A y EAN-8. La imagen nunca sale del teléfono ni se guarda.
'use strict';
const EAN_L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const EAN_PAR = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
// Cada dígito son 4 franjas que suman 7: se compara la proporción, así no importa el tamaño del código en la imagen.
const anchos = (b) => b.match(/0+|1+/g).map((x) => x.length);
const EAN_TABLA = EAN_L.map((b, d) => ({ d, L: anchos(b), G: anchos([...b].map((x) => (x === '0' ? '1' : '0')).reverse().join('')) }));
const verificador = (t) => { let s = 0; for (let i = t.length - 2, k = 3; i >= 0; i--, k = 4 - k) s += t[i] * k; return (10 - (s % 10)) % 10 === Number(t.at(-1)); };
function digitoEan(f, i, modulo, dosJuegos) {
  const suma = f[i] + f[i + 1] + f[i + 2] + f[i + 3];
  if (Math.abs(suma / (modulo * 7) - 1) > 0.2) return null; // todos los dígitos miden lo mismo
  let mejor = null, error = 1.7, segundo = 9;
  for (const { d, L, G } of EAN_TABLA) for (const [j, m] of dosJuegos ? [['L', L], ['G', G]] : [['L', L]]) {
    let e = 0; for (let k = 0; k < 4; k++) e += Math.abs((f[i + k] * 7) / suma - m[k]);
    if (e < error) { segundo = error; error = e; mejor = { d, j, e }; } else if (e < segundo) segundo = e;
  }
  return mejor && segundo - error > 0.15 ? mejor : null; // si dos dígitos se parecen igual, mejor no adivinar
}
// Una línea de la imagen (grises) → el código, o ''. Los bordes se ubican con fracciones de punto: así lee códigos chicos o algo borrosos.
function leerLinea(gris) {
  const n = gris.length, r = 40, franjas = [];
  let negro = false, desde = 0, antes = 0, bajo = 255, alto = 0;
  for (const v of gris) { if (v < bajo) bajo = v; if (v > alto) alto = v; }
  const contraste = Math.max(24, (alto - bajo) * 0.4); // con menos que esto es fondo liso, no barras
  for (let i = 0; i < n; i++) {
    let lo = 255, hi = 0;
    for (let k = Math.max(0, i - r), z = Math.min(n - 1, i + r); k <= z; k += 2) { const v = gris[k]; if (v < lo) lo = v; if (v > hi) hi = v; }
    const v = hi - lo < contraste ? 1 : gris[i] - (hi + lo) / 2, holgura = (hi - lo) * 0.06; // positivo es claro
    if (negro ? v > holgura : v < -holgura) {
      const borde = i > 0 && antes !== v ? i - Math.min(1, Math.max(0, v / (v - antes))) : i;
      franjas.push(borde - desde); desde = borde; negro = !negro;
    }
    antes = v;
  }
  franjas.push(n - desde); // los pares son claros, los impares oscuros
  if (franjas.length % 2 === 0) franjas.push(0);
  return buscarEan(franjas) || buscarEan([...franjas].reverse()); // también de cabeza
}
function buscarEan(f) {
  for (let i = 1; i + 42 < f.length; i += 2) {
    for (const mitad of [6, 4]) {
      const centro = i + 3 + mitad * 4, fin = centro + 5 + mitad * 4, total = fin + 3;
      if (total >= f.length) continue;
      let ancho = 0; for (let k = i; k < total; k++) ancho += f[k];
      const modulo = ancho / (mitad === 6 ? 95 : 67), guia = (a, c) => { for (let k = a; k < a + c; k++) if (Math.abs(f[k] / modulo - 1) > 0.65) return false; return true; };
      if (modulo < 1.2 || f[i - 1] < modulo * 5 || f[total] < modulo * 5 || !guia(i, 3) || !guia(centro, 5) || !guia(fin, 3)) continue; // márgenes blancos y guías
      let t = '', par = '', error = 0;
      for (let k = 0; k < mitad * 2; k++) {
        const x = digitoEan(f, k < mitad ? i + 3 + k * 4 : centro + 5 + (k - mitad) * 4, modulo, mitad === 6 && k < mitad);
        if (!x) { t = ''; break; }
        t += x.d; error += x.e; if (k < mitad) par += x.j;
      }
      if (!t || error / t.length > 1) continue;
      if (mitad === 6) { const p = EAN_PAR.indexOf(par); if (p < 0) continue; t = p + t; }
      if (verificador(t)) return t;
    }
  }
  return '';
}
function leerImagen({ data, width: w, height: h }) {
  const fila = new Float32Array(w);
  for (const k of [.5, .42, .58, .34, .66, .26, .74]) {
    const y = Math.floor(h * k) * w * 4;
    for (let x = 0; x < w; x++) { const i = y + x * 4; fila[x] = data[i] * .3 + data[i + 1] * .59 + data[i + 2] * .11; }
    const t = leerLinea(fila);
    if (t) return t;
  }
  return '';
}

// Abre la cámara y regresa el código leído, o '' si se cancela.
function escanearCodigo() {
  return new Promise((listo) => {
    const caja = document.createElement('dialog');
    caja.className = 'ti-lector';
    caja.innerHTML = '<video playsinline muted></video><div class="ti-mira" aria-hidden="true"></div><p>Apunta al código de barras</p><button type="button" class="boton grande">Cancelar</button>';
    document.body.append(caja);
    caja.showModal();
    const video = caja.querySelector('video');
    let flujo = null, vivo = true, visto = '';
    const cerrar = (t) => {
      if (!vivo) return; vivo = false;
      flujo?.getTracks().forEach((x) => x.stop());
      caja.close(); caja.remove(); window.removeEventListener('hashchange', cancelar);
      if (t) navigator.vibrate?.(60);
      listo(t);
    };
    const cancelar = () => cerrar('');
    caja.querySelector('button').onclick = cancelar;
    caja.addEventListener('cancel', (e) => { e.preventDefault(); cancelar(); });
    window.addEventListener('hashchange', cancelar);
    (async () => {
      try {
        flujo = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } });
        if (!vivo) return flujo.getTracks().forEach((x) => x.stop());
        video.srcObject = flujo; await video.play();
      } catch { cancelar(); aviso('No se pudo abrir la cámara. Revisa el permiso, o escribe el código.', 'roja'); return; }
      let nativo = null;
      try { const f = await window.BarcodeDetector?.getSupportedFormats(); if (f?.includes('ean_13')) nativo = new BarcodeDetector({ formats: f.filter((x) => ['ean_13', 'ean_8', 'upc_a', 'code_128', 'code_39'].includes(x)) }); } catch { /* se usa el propio */ }
      const lienzo = document.createElement('canvas'), c = lienzo.getContext('2d', { willReadFrequently: true });
      while (vivo) {
        try {
          let t = '';
          if (nativo) t = (await nativo.detect(video))[0]?.rawValue || '';
          else if (video.videoWidth) {
            lienzo.width = video.videoWidth; lienzo.height = video.videoHeight; c.drawImage(video, 0, 0); t = leerImagen(c.getImageData(0, 0, lienzo.width, lienzo.height));
          }
          if (t && (nativo || t === visto)) return cerrar(t); // el lector propio pide dos lecturas iguales
          visto = t || visto;
        } catch { /* cuadro a medias: se intenta con el siguiente */ }
        await new Promise((r) => setTimeout(r, 90));
      }
    })();
  });
}

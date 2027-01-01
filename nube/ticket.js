// Tickets para impresora térmica de rollo (80 o 58 mm): uno para el cliente y otro que se queda con la pieza.
// Se imprimen con la ventana de impresión del navegador; cada ticket es una página del largo justo de su contenido.
// Los códigos QR se hacen aquí mismo: ningún dato sale a otro sitio.

// ---------- Código QR (texto en bytes, corrección M, versiones 1 a 10: hasta 213 letras) ----------
const QR_EC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];       // bytes de corrección por bloque
const QR_BLOQUES = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
const QR_TOTAL = [0, 26, 44, 70, 100, 134, 172, 196, 242, 292, 346];
const QR_ALINEAR = [[], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
function qrMatriz(texto) {
  const datos = [...new TextEncoder().encode(texto)];
  let v = 1;
  while (v <= 10 && 4 + (v < 10 ? 8 : 16) + datos.length * 8 > (QR_TOTAL[v] - QR_EC[v] * QR_BLOQUES[v]) * 8) v++;
  if (v > 10) throw new Error('El texto es muy largo para un código QR.');
  const cabe = QR_TOTAL[v] - QR_EC[v] * QR_BLOQUES[v];
  // Datos en bits, con relleno
  const bits = [];
  const pon = (n, largo) => { for (let i = largo - 1; i >= 0; i--) bits.push((n >>> i) & 1); };
  pon(4, 4); pon(datos.length, v < 10 ? 8 : 16); datos.forEach((b) => pon(b, 8));
  pon(0, Math.min(4, cabe * 8 - bits.length)); while (bits.length % 8) bits.push(0);
  const bytes = [];
  for (let i = 0; i < bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let r = 0xEC; bytes.length < cabe; r ^= 0xEC ^ 0x11) bytes.push(r);
  // Corrección de errores (Reed-Solomon)
  const por = (a, b) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((b >>> i) & 1) * a; } return z; };
  const nEc = QR_EC[v], gen = Array(nEc).fill(0); gen[nEc - 1] = 1;
  for (let i = 0, raiz = 1; i < nEc; i++, raiz = por(raiz, 2)) for (let j = 0; j < nEc; j++) gen[j] = por(gen[j], raiz) ^ (gen[j + 1] || 0);
  const resto = (d) => { const r = Array(nEc).fill(0); for (const b of d) { const f = b ^ r.shift(); r.push(0); gen.forEach((g, i) => { r[i] ^= por(g, f); }); } return r; };
  const nB = QR_BLOQUES[v], cortos = nB - (cabe % nB), base = Math.floor(cabe / nB), bloques = [];
  for (let i = 0, k = 0; i < nB; i++) { const d = bytes.slice(k, k += base + (i < cortos ? 0 : 1)); bloques.push({ d, e: resto(d) }); }
  const todo = [];
  for (let i = 0; i <= base; i++) for (const b of bloques) if (i < b.d.length) todo.push(b.d[i]);
  for (let i = 0; i < nEc; i++) for (const b of bloques) todo.push(b.e[i]);
  // Dibujo fijo: esquinas, alineación, guías
  const n = v * 4 + 17, m = Array.from({ length: n }, () => Array(n).fill(0)), fijo = Array.from({ length: n }, () => Array(n).fill(false));
  const f = (x, y, o) => { if (x >= 0 && y >= 0 && x < n && y < n) { m[y][x] = o ? 1 : 0; fijo[y][x] = true; } };
  for (let i = 0; i < n; i++) { f(6, i, i % 2 === 0); f(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)); f(cx + dx, cy + dy, d !== 2 && d !== 4); }
  const al = QR_ALINEAR[v], u = al.length - 1;
  al.forEach((cx, i) => al.forEach((cy, j) => {
    if ((i === 0 && j === 0) || (i === 0 && j === u) || (i === u && j === 0)) return;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) f(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }));
  const formato = (masc) => { // nivel M = 00
    let r = masc; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    const b = ((masc << 10) | r) ^ 0x5412, bit = (i) => (b >>> i) & 1;
    for (let i = 0; i <= 5; i++) f(8, i, bit(i));
    f(8, 7, bit(6)); f(8, 8, bit(7)); f(7, 8, bit(8));
    for (let i = 9; i < 15; i++) f(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) f(n - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) f(8, n - 15 + i, bit(i));
    f(8, n - 8, 1);
  };
  formato(0);
  if (v >= 7) {
    let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1F25);
    const b = (v << 12) | r;
    for (let i = 0; i < 18; i++) { const a = n - 11 + (i % 3), c = Math.floor(i / 3), o = (b >>> i) & 1; f(a, c, o); f(c, a, o); }
  }
  // Datos en zigzag
  let k = 0;
  for (let der = n - 1; der >= 1; der -= 2) {
    if (der === 6) der = 5;
    for (let vert = 0; vert < n; vert++) for (let j = 0; j < 2; j++) {
      const x = der - j, y = ((der + 1) & 2) === 0 ? n - 1 - vert : vert;
      if (!fijo[y][x] && k < todo.length * 8) { m[y][x] = (todo[k >>> 3] >>> (7 - (k & 7))) & 1; k++; }
    }
  }
  // Máscara: la que deja el dibujo más parejo
  const MASC = [(x, y) => (x + y) % 2, (x, y) => y % 2, (x) => x % 3, (x, y) => (x + y) % 3, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2,
    (x, y) => ((x * y) % 2) + ((x * y) % 3), (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2];
  const aplicar = (q) => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fijo[y][x] && MASC[q](x, y) === 0) m[y][x] ^= 1; };
  const castigo = () => {
    let p = 0, negros = 0;
    const renglones = [...m.map((r) => r.join('')), ...m.map((_, x) => m.map((r) => r[x]).join(''))];
    for (const r of renglones) {
      for (const t of r.match(/0{5,}|1{5,}/g) || []) p += t.length - 2;
      for (let i = 0; i + 11 <= r.length; i++) { const t = r.slice(i, i + 11); if (t === '10111010000' || t === '00001011101') p += 40; }
    }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { negros += m[y][x]; if (x && y && m[y][x] === m[y - 1][x] && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x - 1]) p += 3; }
    return p + Math.floor(Math.abs((negros * 20) / (n * n) - 10)) * 10;
  };
  let mejor = 0, menos = Infinity;
  for (let q = 0; q < 8; q++) { aplicar(q); formato(q); const p = castigo(); if (p < menos) { menos = p; mejor = q; } aplicar(q); }
  aplicar(mejor); formato(mejor);
  return m;
}
function qrSvg(texto) {
  const m = qrMatriz(texto), n = m.length, B = 2; // 2 cuadros de margen; el resto lo da el papel blanco
  const d = m.map((r, y) => r.map((o, x) => (o ? `M${x + B} ${y + B}h1v1h-1z` : '')).join('')).join('');
  return `<svg class="tk-qr" viewBox="0 0 ${n + B * 2} ${n + B * 2}" shape-rendering="crispEdges" aria-hidden="true"><path fill="#fff" d="M0 0h${n + B * 2}v${n + B * 2}H0z"/><path fill="#000" d="${d}"/></svg>`;
}

// ---------- Contenido de los dos tickets ----------
const anchoTicket = () => (cfg('ticket_ancho') === '58' ? 58 : 80);
const tkFila = (t, v, clase = '') => (v ? `<div class="tk-fila ${clase}"><span>${t}</span><b>${v}</b></div>` : '');
const tkBloque = (t, v) => (v ? `<div class="tk-bloque"><span>${t}</span><p>${esc(v)}</p></div>` : '');

// El que se lleva el cliente. enlace = { url, hasta } o null (sin internet o sin QR).
function ticketCliente(u, cb, enlace) {
  const precio = Number(cb.precio) > 0, saldo = saldoDe(cb);
  return `<section class="ticket tk-cliente">
    ${cfg('ticket_logo') === 'si' && logoTaller() ? `<img class="tk-logo" src="${esc(logoTaller())}" alt="">` : ''}
    <h1>${esc(cfg('nombre_taller') || '')}</h1>
    ${[...String(cfg('direccion_taller') || '').split(/\r?\n/), cfg('telefono_taller') ? 'Tel. ' + cfg('telefono_taller') : ''].filter((l) => l.trim()).map((l) => `<p class="tk-centro">${esc(l)}</p>`).join('')}
    <hr><p class="tk-centro">Folio</p><p class="tk-folio">${esc(u.folio || '')}</p><hr>
    ${deAgencia(u) ? tkFila('Agencia', esc(agenciaDe(u)?.nombre)) + tkFila('Cliente', esc(cb.cliente || '')) + tkFila('Orden', esc(u.num_orden)) + tkFila('Servicio', esc(u.servicio)) : tkFila('Cliente', esc(cb.cliente || ''))}
    ${tkFila(u.placa || deAgencia(u) ? 'Vehículo' : 'Pieza', esc(vehiculoTxt(u)))}${tkFila('Placa', esc(u.placa))}
    ${tkBloque('Trabajo a realizar', u.trabajo)}
    ${tkBloque('Cómo se recibe', u.notas)}
    <hr>${tkFila('Recibida', fFecha(u.fecha_ingreso))}${tkFila('Entrega estimada', fFecha(u.fecha_promesa))}
    ${cb.cortesia_en ? `<hr>${tkFila('Precio', 'Cortesía')}` : precio ? `<hr>${tkFila('Precio', fDinero(cb.precio))}${Number(cb.anticipo) > 0 ? tkFila('Anticipo', fDinero(cb.anticipo)) : ''}${tkFila(cb.liquidado ? 'Pagado' : 'Saldo', cb.liquidado ? '✓' : fDinero(saldo), 'tk-total')}` : Number(cb.anticipo) > 0 ? `<hr>${tkFila('Anticipo', fDinero(cb.anticipo))}${tkFila('Precio', 'Por definir')}` : ''}
    ${enlace ? `<hr>${enlace.url ? qrSvg(enlace.url) : '<div class="tk-qr tk-hueco">El código se crea al imprimir</div>'}<p class="tk-centro"><b>Escanee para ver cómo va ${deAgencia(u) ? 'la unidad' : 'su pieza'}</b></p>${enlace.hasta ? `<p class="tk-centro tk-chico">Sirve hasta el ${esc(enlace.hasta)}</p>` : ''}` : ''}
    ${cfg('condiciones_recepcion') ? `<hr><p class="tk-chico">${esc(cfg('condiciones_recepcion'))}</p>` : ''}
  </section>`;
}
// El que se queda con la pieza: lo ve todo el equipo, así que nunca lleva teléfono ni dinero; el nombre, solo si el taller lo eligió.
function ticketPieza(u, cb) {
  return `<section class="ticket tk-pieza">
    <p class="tk-folio">${esc(u.folio || '')}</p>
    ${u.urgente ? '<p class="tk-urgente">URGENTE</p>' : ''}
    <p class="tk-centro tk-grande"><b>${esc(vehiculoTxt(u)) || 'Pieza'}</b></p>
    ${u.placa ? `<p class="tk-centro tk-grande"><b>${esc(u.placa)}</b></p>` : ''}
    ${cfg('ticket_nombre') === 'si' && quienDejaTxt(u) ? `<p class="tk-centro">${esc(quienDejaTxt(u))}</p>` : ''}
    <hr>${tkFila('Recibida', fFecha(u.fecha_ingreso))}${tkFila('Entrega', fFecha(u.fecha_promesa), 'tk-total')}
    ${tkBloque('Trabajo', u.trabajo)}
    <hr>${qrSvg(new URL('index.html#/pieza/' + u.id, location.href).href)}<p class="tk-centro tk-chico">Solo para el equipo: abre la pieza en la app</p>
  </section>`;
}

// ---------- Imprimir ----------
// Manda a la impresora lo que se le pase; cada <section class="ticket"> sale como una página de su propio largo.
async function imprimirTickets(html) {
  $('#impresion')?.remove(); $('#impresion-medida')?.remove();
  const caja = document.createElement('div');
  caja.id = 'impresion'; caja.className = 'tk-' + anchoTicket(); caja.innerHTML = html;
  document.body.append(caja);
  await Promise.all([document.fonts?.ready, ...$$('img', caja).map((i) => i.decode().catch(() => {}))]);
  const ancho = anchoTicket(), medidas = $$('.ticket', caja).map((t, i) => {
    t.style.page = 'ticket' + i;
    return Math.max(ancho + 1, Math.ceil((t.getBoundingClientRect().height / 96) * 25.4) + 2); // más alto que ancho: si no, el navegador la voltea
  });
  const st = document.createElement('style');
  st.id = 'impresion-medida';
  st.textContent = `@page { size: ${ancho}mm ${medidas[0]}mm; margin: 0 }` + medidas.map((h, i) => `@page ticket${i} { size: ${ancho}mm ${h}mm; margin: 0 }`).join('');
  document.head.append(st);
  document.body.classList.add('imprimiendo');
  const limpiar = () => { document.body.classList.remove('imprimiendo'); caja.remove(); st.remove(); };
  window.addEventListener('afterprint', () => setTimeout(limpiar, 1500), { once: true });
  window.print();
}

// Ventana con la vista previa: recepción y administrador imprimen los dos; supervisión solo el de la pieza (sin dinero).
async function imprimirPieza(id) {
  const u = await conFolio(id);
  if (!u) return;
  if (!u.folio) return aviso('Guardada en el teléfono. Los tickets salen cuando haya internet y el servidor le dé folio.', 'roja');
  const cb = D.cobros.get(id) || {}, dinero = puede('dinero'), red = navigator.onLine;
  const pide = (accion, mas = {}) => rest('/rpc/enlace_cliente', { method: 'POST', body: JSON.stringify({ p_unidad: id, p_accion: accion, ...mas }) });
  const leer = (l) => ({ url: new URL('../estatus/#' + l.codigo, location.href).href, hasta: fFecha(new Date(new Date(l.vence_en).getTime() - new Date().getTimezoneOffset() * 6e4).toISOString()) });
  let enlace = {};
  const m = abrirModal(`<h2>Imprimir tickets</h2><p><b class="mono">${esc(u.folio)}</b> · ${vehiculo(u) || 'Pieza'}</p>
    <div class="pila separa">
      ${dinero ? `<label class="check"><input type="checkbox" id="tk-c" checked> Ticket para ${deAgencia(u) ? 'la agencia' : 'el cliente'}</label>
        ${red ? '<label class="check tk-sub"><input type="checkbox" id="tk-qr" checked> Con código QR para que vea cómo va su pieza</label>' : '<p class="tenue chica tk-sub">Sin internet: sale sin el código QR.</p>'}` : ''}
      <label class="check"><input type="checkbox" id="tk-p" checked> Ticket para la pieza</label></div>
    <div class="tk-vista tk-${anchoTicket()} separa" id="tk-vista" aria-label="Vista previa"></div>
    <div class="fila fin separa"><button type="button" class="boton" id="tk-no">Cerrar</button><button type="button" class="boton primario grande" id="tk-si">Imprimir</button></div>`);
  const si = (x) => !!$(x, m)?.checked;
  const contenido = () => (si('#tk-c') ? ticketCliente(u, cb, si('#tk-qr') ? enlace : null) : '') + (si('#tk-p') ? ticketPieza(u, cb) : '');
  const pintar = () => { const v = $('#tk-vista', m); if (v) { v.innerHTML = contenido(); $('#tk-si', m).disabled = !v.innerHTML; } if ($('#tk-qr', m)) $('#tk-qr', m).disabled = !si('#tk-c'); };
  $$('input', m).forEach((i) => i.addEventListener('change', pintar));
  $('#tk-no', m).onclick = cerrarModal;
  $('#tk-si', m).onclick = async () => {
    const b = $('#tk-si', m); b.disabled = true;
    try {
      // El enlace se crea hasta que de verdad se imprime. Si ya había uno se usa ese, para no apagar el que ya tiene el cliente.
      if (si('#tk-c') && si('#tk-qr') && !enlace.url) { enlace = leer(await pide('crear', { p_dias: 30, p_saldo: false })); pintar(); }
      await imprimirTickets(contenido());
    } catch (e) { aviso('No se pudo imprimir: ' + e.message, 'roja'); }
    b.disabled = false;
  };
  pintar();
  if (dinero && red) { try { const l = await pide('ver'); if (l && !enlace.url && $('#tk-vista', m)) { enlace = leer(l); pintar(); } } catch { /* se intenta otra vez al imprimir */ } }
}

// ---------- Configuración → Tickets ----------
function bloqueTickets() {
  return `<section class="panel" id="p-tickets"><h2>Tickets</h2>
    <p class="tenue chica">Para impresora térmica de rollo, como las de las tiendas. Sale un ticket para el cliente y otro para la pieza.</p>
    <div class="rejilla"><label>Ancho del rollo<select id="s-ticket"><option value="80"${anchoTicket() === 80 ? ' selected' : ''}>80 mm (el más común)</option><option value="58"${anchoTicket() === 58 ? ' selected' : ''}>58 mm (chico)</option></select></label></div>
    <label class="check separa"><input type="checkbox" data-ticket="ticket_nombre"${cfg('ticket_nombre') === 'si' ? ' checked' : ''}> Poner el nombre del cliente en el ticket de la pieza <span class="tenue chica">(lo verá todo el equipo; el teléfono nunca sale)</span></label>
    <label class="check separa"><input type="checkbox" data-ticket="ticket_logo"${cfg('ticket_logo') === 'si' ? ' checked' : ''}> Poner el logo en el ticket del cliente <span class="tenue chica">(sale en blanco y negro; uno blanco no se ve)</span></label>
    <div class="fila separa"><button type="button" class="boton" id="b-ticket-prueba">Imprimir una prueba</button></div></section>`;
}
function activarTickets() {
  const guardado = async (k, v) => { if (await guardarConfig(k, v)) aviso('Guardado.', 'ok'); };
  $('#s-ticket').addEventListener('change', (e) => guardado('ticket_ancho', e.target.value));
  $$('[data-ticket]').forEach((c) => c.addEventListener('change', () => guardado(c.dataset.ticket, c.checked ? 'si' : 'no')));
  $('#b-ticket-prueba').addEventListener('click', () => {
    const u = { id: 'prueba', folio: '0000', tipo: tituloPieza(), marca: 'Prueba', color: 'Negro', trabajo: 'Esto es una prueba de impresión', fecha_ingreso: hoyISO(), fecha_promesa: sumarDias(hoyISO(), 15), urgente: true };
    const cb = { cliente: 'Cliente de prueba', precio: 1000, anticipo: 400 };
    imprimirTickets(ticketCliente(u, cb, { url: new URL('../estatus/', location.href).href }) + ticketPieza(u, cb)).catch((e) => aviso('No se pudo imprimir: ' + e.message, 'roja'));
  });
}

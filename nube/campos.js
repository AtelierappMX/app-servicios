// Qué recibe el taller: cómo le llama, sus tipos y el nombre de cada dato (Configuración → «Lo que recibes»).
// Vive en config.pieza_formato (JSON) y viaja a todos los aparatos. Por dentro las columnas siguen siendo las mismas
// (tipo, marca, modelo, color, material, vin): solo cambia el nombre que se ve, así que nada de lo ya guardado se pierde.
'use strict';

const CAMPOS_PIEZA = [['marca', 'Marca'], ['modelo', 'Modelo'], ['color', 'Color'], ['material', 'Material'], ['vin', 'No. de serie / código']];
// Puntos de partida para no escribir todo a mano. Un dato en '' queda oculto.
const GIROS = {
  bolsas: { n: 'Bolsas y calzado', titulo: 'Pieza', tipos: ['Bolsa', 'Zapato', 'Cartera', 'Cinturón', 'Maleta'], campos: {} },
  tapiceria: { n: 'Tapicería y muebles', titulo: 'Mueble', tipos: ['Sala', 'Sillón', 'Silla', 'Cabecera', 'Cojín'], campos: { marca: 'Medidas', modelo: 'Estilo', material: 'Tela o material', vin: '' } },
  autos: { n: 'Autos y motos', titulo: 'Vehículo', tipos: ['Auto', 'Camioneta', 'Moto'], campos: { material: 'Placas', vin: 'No. de serie (VIN)' } },
  joyeria: { n: 'Joyería y relojes', titulo: 'Pieza', tipos: ['Anillo', 'Cadena', 'Aretes', 'Pulsera', 'Reloj'], campos: { color: 'Peso o medida' } },
  electronica: { n: 'Celulares y electrónica', titulo: 'Equipo', tipos: ['Celular', 'Laptop', 'Tableta', 'Consola', 'Televisión'], campos: { material: 'Accesorios que deja', vin: 'IMEI o no. de serie' } },
  ropa: { n: 'Ropa y costura', titulo: 'Prenda', tipos: ['Vestido', 'Pantalón', 'Saco', 'Camisa', 'Chamarra'], campos: { marca: 'Talla', modelo: 'Medidas', material: 'Tela', vin: '' } },
};

// Lo guardado puede venir incompleto o dañado: siempre se regresa algo con lo que se pueda trabajar.
function formatoPieza(guardado = false) {
  let g = null;
  try { g = JSON.parse(cfg('pieza_formato') || 'null'); } catch { /* dañado: se usa lo de siempre */ }
  const autos = !guardado && conAgencias(); // con agencias, la placa tiene su propio lugar y sin configurar se empieza con vehículos
  if (!g || typeof g !== 'object') g = autos ? formatoDeGiro('autos') : {};
  const campos = g.campos && typeof g.campos === 'object' ? g.campos : {};
  const f = {
    titulo: String(g.titulo || '').trim() || 'Pieza',
    tipos: Array.isArray(g.tipos) ? g.tipos.map((t) => String(t).trim()).filter(Boolean) : [],
    campos: Object.fromEntries(CAMPOS_PIEZA.map(([k, n]) => [k, typeof campos[k] === 'string' ? campos[k].trim() : n])),
  };
  if (autos && /^placas?$/i.test(f.campos.material)) f.campos.material = '';
  return f;
}
// El ejemplo de un giro como se guarda en config.pieza_formato.
const formatoDeGiro = (k) => (GIROS[k] ? { titulo: GIROS[k].titulo, tipos: GIROS[k].tipos, campos: Object.fromEntries(CAMPOS_PIEZA.map(([c, n]) => [c, GIROS[k].campos[c] ?? n])) } : null);
const tituloPieza = () => formatoPieza().titulo;
// Aunque el dato esté oculto, si una pieza vieja lo trae se muestra con su nombre de siempre.
const nombreCampo = (k) => formatoPieza().campos[k] || formatoPieza(true).campos[k] || CAMPOS_PIEZA.find(([c]) => c === k)[1];

const datoVisible = (k, u) => !!formatoPieza().campos[k] || !!u?.[k];

// Los datos de la pieza en un formulario. u = la pieza que se corrige (nada si es nueva).
const OTRO_TIPO = '__otro';
function camposDePieza(u, sin = []) {
  const f = formatoPieza(), v = (k) => esc(u?.[k] ?? ''), auto = conAgencias() || u?.placa || u?.anio;
  let tipo;
  if (f.tipos.length) {
    const lista = u?.tipo && !f.tipos.includes(u.tipo) ? [u.tipo, ...f.tipos] : f.tipos;
    tipo = `<label>Tipo<select name="tipo">${!u ? '<option value="">Elige…</option>' : !u.tipo ? '<option value=""></option>' : ''}${lista.map((t) => `<option${t === u?.tipo ? ' selected' : ''}>${esc(t)}</option>`).join('')}<option value="${OTRO_TIPO}">Otro (escribirlo)…</option></select></label>
      <label data-otro-tipo hidden>¿Qué es?<input name="tipo_otro" maxlength="40" autocomplete="off"></label>`;
  } else tipo = `<label>Tipo (qué es)<input name="tipo" value="${v('tipo')}" maxlength="40" autocomplete="off"></label>`;
  return (u && auto ? campoPlaca(u) : '') + tipo + CAMPOS_PIEZA.filter(([k]) => !sin.includes(k) && (f.campos[k] || u?.[k]))
    .map(([k]) => `<label>${esc(nombreCampo(k))}<input name="${k}" value="${v(k)}"${k === 'vin' ? ` class="mayus"${auto ? ' maxlength="17"' : ''}` : ''} autocomplete="off"></label>${auto && k === 'modelo' ? campoAnio(u) : ''}`).join('') + (auto && !f.campos.modelo && !u?.modelo ? campoAnio(u) : '');
}
function activarOtroTipo(form) {
  const s = form.querySelector('select[name="tipo"]'), caja = form.querySelector('[data-otro-tipo]');
  s?.addEventListener('change', () => { caja.hidden = s.value !== OTRO_TIPO; if (!caja.hidden) caja.querySelector('input').focus(); });
}
// Deja en d.tipo lo que se escribió en «Otro» y la serie en mayúsculas.
function leerPieza(d) {
  if (d.tipo === OTRO_TIPO) d.tipo = d.tipo_otro || '';
  delete d.tipo_otro;
  if (d.vin != null) d.vin = d.vin.toUpperCase();
  return d;
}

// ---------- Configuración ----------
function bloqueCampos() {
  const f = formatoPieza(!conAgencias());
  return `<section class="panel" id="p-campos"><h2>Lo que recibes</h2>
    <p class="tenue chica">Ajusta la pantalla de registro a tu taller. Lo que ya está registrado no cambia.</p>
    <form id="f-campos" class="rejilla">
      <label class="ancho">Empezar con un ejemplo<select id="s-giro"><option value="">Elige un giro…</option>${Object.entries(GIROS).map(([k, g]) => `<option value="${k}">${esc(g.n)}</option>`).join('')}</select></label>
      <label class="ancho">Título: ¿cómo le llamas a lo que recibes?<input name="titulo" value="${esc(f.titulo)}" maxlength="24" placeholder="Pieza, Mueble, Vehículo, Prenda…"></label>
      <label class="ancho">Tipos (uno por renglón)<textarea name="tipos" rows="5" placeholder="Sala&#10;Silla&#10;Cabecera">${esc(f.tipos.join('\n'))}</textarea></label>
      <p class="tenue chica ancho">Al registrar siempre podrás escribir otro. Si lo dejas vacío, el tipo se escribe a mano cada vez.</p>
      <h3 class="ancho">Nombre de cada dato</h3>
      ${CAMPOS_PIEZA.map(([k, n]) => `<label>${n}<input name="${k}" value="${esc(f.campos[k])}" maxlength="30" placeholder="Oculto"></label>`).join('')}
      <p class="tenue chica ancho">Si dejas uno vacío, no aparece al registrar.${conAgencias() ? ' La placa y el año siempre aparecen: no hace falta ponerlos aquí.' : ''}</p>
      <div class="fila fin ancho"><button class="boton primario">Guardar</button></div></form></section>`;
}
function activarCampos() {
  const f = $('#f-campos');
  $('#s-giro').addEventListener('change', (e) => {
    const g = GIROS[e.target.value];
    if (!g) return;
    f.titulo.value = g.titulo; f.tipos.value = g.tipos.join('\n');
    for (const [k, n] of CAMPOS_PIEZA) f[k].value = g.campos[k] ?? n;
    aviso('Revisa los nombres y toca Guardar.', 'ok');
  });
  f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const d = datosForm(f);
    const vistos = new Set(), tipos = d.tipos.split(/\r?\n/).map((t) => t.trim().slice(0, 40)).filter((t) => t && !vistos.has(t.toLowerCase()) && vistos.add(t.toLowerCase()));
    if (tipos.length > 40) return aviso('Son demasiados tipos: deja 40 o menos.', 'roja');
    const campos = Object.fromEntries(CAMPOS_PIEZA.map(([k]) => [k, d[k]]));
    const cambio = await guardarConfig('pieza_formato', JSON.stringify({ titulo: d.titulo || 'Pieza', tipos, campos }));
    aviso(cambio ? 'Guardado. Los demás aparatos lo toman al sincronizar.' : 'No había cambios.', 'ok');
    vistaConfig();
  });
}

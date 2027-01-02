// Subir el XML de las facturas (CFDI 3.3 y 4.0) y de sus complementos de pago. Solo el administrador.
// Todo se lee en el aparato: el archivo no se manda ni se guarda, solo sus datos. Nada cambia hasta tocar «Guardar lo marcado».
// Subir dos veces lo mismo no repite nada: la factura se reconoce por su folio fiscal y cada pago lleva un número que sale del complemento.
'use strict';

// ---------- leer el XML ----------
const TOPE_XML = 3 * 1024 * 1024, TOPE_ZIP = 40 * 1024 * 1024, TOPE_ARCHIVOS = 1000;
const ES_UUID = /^[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}$/;
const FORMA_SAT = { '01': 'Efectivo', '02': 'Cheque', '03': 'Transferencia', '04': 'Tarjeta', 28: 'Tarjeta' };
const sinEntidades = (s) => s.replace(/&(amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);/gi, (_, k) => {
  const f = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[k.toLowerCase()];
  if (f) return f;
  const n = k[1].toLowerCase() === 'x' ? parseInt(k.slice(2), 16) : Number(k.slice(1));
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
});
// Lector pequeño: solo etiquetas y sus datos. No obedece instrucciones del archivo (DOCTYPE, entidades).
function arbolXml(txt) {
  const raiz = { n: '', a: {}, h: [] }, pila = [raiz], re = /<(\/?)(?:[\w.-]+:)?([\w.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
  let m;
  while ((m = re.exec(txt))) {
    if (m[1]) { if (pila.length < 2 || pila[pila.length - 1].n !== m[2]) throw new Error('Está incompleto o dañado.'); pila.pop(); continue; }
    const x = { n: m[2], a: {}, h: [] };
    for (const k of m[3].matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) x.a[k[1].replace(/^.*:/, '')] = sinEntidades(k[2] ?? k[3]).trim();
    pila[pila.length - 1].h.push(x);
    if (!m[4]) pila.push(x);
  }
  if (pila.length !== 1) throw new Error('Está incompleto o dañado.');
  return raiz;
}
const hijoXml = (x, n) => x?.h.find((y) => y.n === n);
const todosXml = (x, n, l = []) => { for (const y of x?.h || []) { if (y.n === n) l.push(y); todosXml(y, n, l); } return l; };
const folioCfdi = (serie, folio) => [String(serie || '').trim(), String(folio || '').trim()].filter(Boolean).join('-').slice(0, 40);
// Mayúsculas sin acentos y sin folios fiscales, que son letras al azar.
const planoXml = (s) => String(s || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}/g, ' ');
// El número de cada pago sale del complemento, así subirlo dos veces cuenta una sola. El «8» lo distingue de los anotados a mano.
const idPagoXml = (uuid, k = 0) => { const p = uuid.toLowerCase().split('-'); p[1] = (parseInt(p[1], 16) ^ k).toString(16).padStart(4, '0'); p[2] = '8' + p[2].slice(1); return p.join('-'); };
const esPagoXml = (id) => String(id)[14] === '8';
const esDelComplemento = (uuid, id) => { const a = idPagoXml(uuid).split('-'), b = String(id).split('-'); return [0, 2, 3, 4].every((i) => a[i] === b[i]); };

// Regresa los datos del comprobante o lanza un error que se le puede enseñar a la persona.
function leerCfdi(texto) {
  if (texto.length > TOPE_XML) throw new Error('Es demasiado grande para ser una factura.');
  let t = texto.replace(/^\uFEFF/, ''), addenda = '';
  if (/<!DOCTYPE|<!ENTITY/i.test(t)) throw new Error('Trae instrucciones que una factura no debe tener.');
  // La addenda (lo que pide cada agencia) no tiene un formato fijo: se aparta y solo se busca en ella la placa, el VIN o el folio.
  t = t.replace(/<((?:[\w-]+:)?Addenda)\b[\s\S]*<\/\1\s*>/, (x) => { addenda = x; return ''; }).replace(/<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[[\s\S]*?\]\]>/g, '');
  const C = hijoXml(arbolXml(t), 'Comprobante');
  if (!C) throw new Error('No es una factura electrónica (CFDI).');
  const a = C.a, E = hijoXml(C, 'Emisor')?.a || {}, R = hijoXml(C, 'Receptor')?.a || {}, tipo = (a.TipoDeComprobante || '').toUpperCase();
  const uuid = (todosXml(C, 'TimbreFiscalDigital')[0]?.a.UUID || '').toUpperCase();
  const num = (v) => { const n = Number(v || 0); if (!Number.isFinite(n)) throw new Error('Trae un importe que no es un número.'); return n; };
  if (!['3.3', '4.0'].includes(a.Version)) throw new Error(`Versión de factura no reconocida (${a.Version || a.version || 'sin versión'}).`);
  if (!ES_UUID.test(uuid)) throw new Error('No está timbrada: no trae folio fiscal.');
  if (!E.Rfc || !R.Rfc || !/^\d{4}-\d{2}-\d{2}/.test(a.Fecha || '')) throw new Error('Le faltan datos (RFC o fecha).');
  const sustituye = todosXml(C, 'CfdiRelacionados').filter((x) => x.a.TipoRelacion === '04').flatMap((x) => x.h.map((y) => (y.a.UUID || '').toUpperCase())).filter((x) => ES_UUID.test(x));
  const d = { tipo, uuid, sustituye, fecha: a.Fecha.slice(0, 10), emisor: E.Rfc.toUpperCase(), emisorNombre: E.Nombre || '', receptor: R.Rfc.toUpperCase(), receptorNombre: R.Nombre || '',
    folio: folioCfdi(a.Serie, a.Folio) || uuid.slice(0, 8) }; // las hechas en el portal del SAT pueden no llevar folio
  if (tipo === 'P') {
    const veces = new Map();
    d.pagos = todosXml(C, 'Pago').flatMap((p) => todosXml(p, 'DoctoRelacionado').map(({ a: x }) => {
      const factura = (x.IdDocumento || '').toUpperCase(), k = veces.get(factura) || 0; veces.set(factura, k + 1);
      return { id: idPagoXml(uuid, k), comp: d, factura, folio: folioCfdi(x.Serie, x.Folio), fecha: (p.a.FechaPago || a.Fecha).slice(0, 10), forma: FORMA_SAT[p.a.FormaDePagoP] || '',
        monto: centavos(num(x.ImpPagado)), insoluto: x.ImpSaldoInsoluto == null ? null : centavos(num(x.ImpSaldoInsoluto)), moneda: x.MonedaDR || 'MXN' };
    }));
    if (!d.pagos.length) throw new Error('Es un complemento de pago, pero no dice qué factura se pagó.');
    return d;
  }
  if (tipo === 'E') throw new Error(`Es una nota de crédito (${d.folio}) por ${fDinero(num(a.Total))}: no se resta sola. Anótala a mano.`);
  if (tipo !== 'I') throw new Error({ N: 'Es un recibo de nómina.', T: 'Es una carta porte o traslado.' }[tipo] || 'No es una factura de ingreso.');
  if (a.Moneda && a.Moneda !== 'MXN') throw new Error(`Está en ${a.Moneda}. Anótala a mano en pesos.`);
  const tras = hijoXml(hijoXml(C, 'Impuestos'), 'Traslados')?.h || [], con = todosXml(hijoXml(C, 'Conceptos'), 'Concepto').map((x) => x.a);
  d.subtotal = centavos(num(a.SubTotal) - num(a.Descuento));
  d.iva = centavos(tras.filter((x) => x.a.Impuesto === '002').reduce((s, x) => s + num(x.a.Importe), 0));
  d.total = centavos(num(a.Total));
  if (!(d.total > 0)) throw new Error(`La factura ${d.folio} es por $0.`);
  d.contado = a.MetodoPago === 'PUE';
  d.concepto = con.map((x) => x.Descripcion).filter(Boolean).join(' / ');
  // Donde se busca de qué unidad es: conceptos, condiciones y addenda, sin sellos ni certificados.
  d.texto = planoXml([...con.flatMap((x) => [x.Descripcion, x.NoIdentificacion]), a.CondicionesDePago, sinEntidades(addenda).replace(/\b\w*(?:sello|certificado|cadena)\w*\s*=\s*(?:"[^"]*"|'[^']*')/gi, ' ')].filter(Boolean).join(' | '));
  return d;
}

// ---------- archivos sueltos o en ZIP ----------
async function inflarXml(bytes) {
  if (typeof DecompressionStream === 'undefined') throw new Error('Este navegador no abre ZIP. Ábrelo tú y sube los XML.');
  const lee = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), partes = [];
  let n = 0;
  for (;;) {
    const { done, value } = await lee.read(); if (done) break;
    if ((n += value.length) > TOPE_XML) { lee.cancel().catch(() => {}); throw new Error('Es demasiado grande para ser una factura.'); }
    partes.push(value);
  }
  return new Blob(partes).text();
}
async function xmlsDeZip(buf) {
  const b = new Uint8Array(buf), v = new DataView(buf), dec = new TextDecoder(), sale = [];
  let fin = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { fin = i; break; }
  if (fin < 0) throw new Error('El ZIP está dañado.');
  let p = v.getUint32(fin + 16, true);
  for (let k = v.getUint16(fin + 10, true); k > 0 && v.getUint32(p, true) === 0x02014b50; k--) {
    const clave = v.getUint16(p + 8, true) & 1, metodo = v.getUint16(p + 10, true), tam = v.getUint32(p + 20, true), ln = v.getUint16(p + 28, true), local = v.getUint32(p + 42, true);
    const nombre = dec.decode(b.subarray(p + 46, p + 46 + ln)).split('/').pop();
    p += 46 + ln + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    if (!/\.xml$/i.test(nombre) || nombre.startsWith('._')) continue;
    if (sale.length >= TOPE_ARCHIVOS) throw new Error(`Trae más de ${TOPE_ARCHIVOS} facturas. Súbelas por partes.`);
    const ini = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true), datos = b.subarray(ini, ini + tam);
    try {
      if (clave) throw new Error('El ZIP tiene contraseña. Ábrelo tú y sube los XML.');
      if (metodo !== 0 && metodo !== 8) throw new Error('El ZIP usa un formato que no se puede abrir.');
      sale.push({ nombre, texto: metodo ? await inflarXml(datos) : dec.decode(datos) });
    } catch (e) { sale.push({ nombre, error: e instanceof TypeError ? 'El archivo está dañado.' : e.message }); }
  }
  return sale;
}
// Regresa los comprobantes leídos (sin repetidos) y los archivos que no se pudieron usar, con su motivo.
async function leerArchivosXml(archivos) {
  const textos = [], docs = new Map(), malos = [];
  for (const f of archivos) {
    try {
      const zip = /\.zip$/i.test(f.name);
      if (f.size > (zip ? TOPE_ZIP : TOPE_XML)) throw new Error('Es demasiado grande.');
      if (!zip) textos.push({ nombre: f.name, texto: await f.text() });
      else { const l = await xmlsDeZip(await f.arrayBuffer()); if (!l.length) throw new Error('No trae ningún XML.'); textos.push(...l); }
    } catch (e) { malos.push({ nombre: f.name, motivo: e instanceof RangeError ? 'El ZIP está dañado.' : e.message }); }
  }
  for (const t of textos) {
    try { if (t.error) throw new Error(t.error); const d = leerCfdi(t.texto); docs.set(d.uuid, d); } catch (e) { malos.push({ nombre: t.nombre, motivo: e.message }); }
  }
  return { docs: [...docs.values()], malos };
}

// ---------- ¿de qué unidad es cada factura? ----------
const pegadoXml = (v) => planoXml(v).replace(/[^A-Z0-9]/g, '');
// Busca un dato completo, aunque lo hayan escrito con espacios o guiones, sin confundirlo con un pedazo de otro.
const estaEn = (texto, v) => new RegExp(`(^|[^A-Z0-9])${[...v].join('[\\s.-]*')}(?![A-Z0-9])`).test(texto);
function pistasDe(u, texto) {
  const l = [], vin = pegadoXml(u.vin), placa = pegadoXml(u.placa), folio = pegadoXml(u.folio), orden = pegadoXml(u.num_orden), pon = (n, t) => l.push([n, t]);
  if (vin.length >= 11 && estaEn(texto, vin)) pon(10, 'VIN'); else if (vin.length === 17 && estaEn(texto, vin.slice(-8))) pon(5, 'final del VIN');
  if (placa.length >= 5 && estaEn(texto, placa)) pon(6, 'placa');
  const m = folio.match(/^([A-Z]+)0*(\d+)$/);
  if ((m || folio.length >= 5) && estaEn(texto, folio)) pon(5, 'folio'); else if (m && m[2].length > 1 && estaEn(texto, m[1] + m[2])) pon(2, 'folio parecido'); // «F-150» también es una camioneta
  if (orden.length >= 4 && estaEn(texto, orden)) pon(4, 'número de orden');
  return { fuerza: Math.max(0, ...l.map((x) => x[0])), motivo: l.map((x) => x[1]).join(' y ') };
}
// El folio se pudo anotar sin la serie: «230» y «A-230» son el mismo.
const folioIgual = (a, b) => { const x = pegadoXml(a), y = pegadoXml(b), n = (v) => v.replace(/^[A-Z]+/, ''); return !!x && !!y && (x === y || ((/^\d+$/.test(x) || /^\d+$/.test(y)) && n(x) === n(y))); };
const paraOtroRfc = (u, f) => { const r = pegadoXml(agenciaDe(u)?.rfc); return !!r && r !== pegadoXml(f.receptor); };
// Por qué una unidad no puede llevar esta factura, o ''.
function impideFactura(u, f) {
  const x = facturaDe(u), nombre = u.folio || 'La unidad';
  if (x?.facturada && x.uuid !== f.uuid && !f.sustituye.includes(x.uuid) && !(!x.uuid && folioIgual(x.folio_factura, f.folio))) return `${nombre} ya tiene la factura ${x.folio_factura}.`;
  if (!x?.facturada && !sinCobroAqui(u, D.cobros.get(u.id))) return `${nombre} lleva precio de cobro directo: quítaselo para facturarla.`;
  const abonado = centavos(abonosFactura(x).reduce((s, a) => s + Number(a.monto), 0));
  return abonado > f.total ? `${nombre} ya tiene pagos por ${fDinero(abonado)}, más que esta factura.` : '';
}
const facturables = () => vivos('unidades').filter((u) => deAgencia(u) && !porRecibir(u));

function proponerFacturas(docs, rfc, fija) {
  const unidades = facturables(), sale = [], otras = [], propias = docs.filter((d) => d.tipo === 'I' && d.emisor === rfc).sort((a, b) => a.fecha.localeCompare(b.fecha));
  const conUuid = new Map(unidades.filter((u) => facturaDe(u)?.facturada && facturaDe(u).uuid).map((u) => [facturaDe(u).uuid.toUpperCase(), u]));
  const reemplazadas = new Set(propias.flatMap((f) => f.sustituye));
  for (const f of propias) {
    const p = { f, estado: 'elegir', u: null, motivo: '', notas: [], parecidas: [] }, ya = conUuid.get(f.uuid);
    if (ya) { sale.push({ ...p, estado: 'ya', u: ya }); continue; }
    if (reemplazadas.has(f.uuid)) { otras.push({ nombre: `Factura ${f.folio}:`, motivo: 'otra factura de estos archivos la sustituye.' }); continue; }
    sale.push(p);
    const pon = (u, motivo) => { p.estado = 'listo'; p.u = u; p.motivo = motivo; }, duda = (nota) => { p.estado = 'elegir'; p.u = null; p.notas.push(nota); };
    // 1) Sustituye a una que ya está, o es una que se anotó a mano.
    const vieja = f.sustituye.map((x) => conUuid.get(x)).find(Boolean);
    const anotadas = vieja ? [vieja] : unidades.filter((u) => facturaDe(u)?.facturada && !facturaDe(u).uuid && folioIgual(facturaDe(u).folio_factura, f.folio) && !paraOtroRfc(u, f));
    if (anotadas.length === 1) {
      const u = anotadas[0], x = facturaDe(u), no = impideFactura(u, f), cambia = Math.abs(Number(x.total) - f.total) > 0.01;
      p.parecidas = [u];
      if (no) duda(no);
      else if (vieja) { pon(u, `Sustituye a la factura ${x.folio_factura}.`); if (cambia) p.notas.push(`La anterior era por ${fDinero(x.total)}.`); }
      else if (cambia) duda(`Ya la habías anotado en ${u.folio || 'esta unidad'}, pero por ${fDinero(x.total)}. Si es la misma, elígela para corregirla.`);
      else pon(u, 'Ya la habías anotado: se completa con su folio fiscal.');
      continue;
    }
    // 2) Lo que dice la factura: VIN, placa, folio o número de orden.
    const con = [];
    for (const u of unidades) {
      const d = u.fecha_ingreso ? (Date.parse(f.fecha) - Date.parse(String(u.fecha_ingreso).slice(0, 10))) / 864e5 : 0;
      if (d < -3 || d > 400) continue; // se facturó antes de recibirla o más de un año después: no es de esa vez
      const x = pistasDe(u, f.texto); if (x.fuerza) con.push({ u, ...x, no: impideFactura(u, f), otro: paraOtroRfc(u, f) });
    }
    con.sort((a, b) => b.fuerza - a.fuerza);
    const libres = con.filter((x) => !x.no), fuertes = libres.filter((x) => x.fuerza >= 4 && !x.otro), top = fuertes[0];
    const mismoAuto = (a, b) => (!!a.placa && pegadoXml(a.placa) === pegadoXml(b.placa)) || (!!a.vin && pegadoXml(a.vin) === pegadoXml(b.vin));
    const ocupadas = con.filter((x) => x.no && x.fuerza >= 4 && !(top && mismoAuto(x.u, top.u))); // el mismo vehículo en una visita anterior no estorba
    p.parecidas = libres.map((x) => x.u);
    if (fuertes.length > 1 || (top && ocupadas.length)) duda('Menciona más de una unidad. Si es una sola factura por varias, anota en cada una su parte a mano.');
    else if (top) {
      pon(top.u, `Encontrada por ${top.motivo}.`);
      if (facturaDe(top.u)?.no_se_factura) duda(`${top.u.folio || 'La unidad'} está marcada como que no se factura.`);
      else if (vivos('facturas').some((x) => String(x.notas || '').includes(`Se canceló la factura ${f.folio} (`))) duda('Esta factura ya la habías cancelado.');
    } else {
      const l = libres[0]; if (l?.otro && l.fuerza >= 4) p.notas.push(`Es para ${f.receptorNombre || f.receptor}, con otro RFC que el de ${agenciaDe(l.u)?.nombre}.`);
      p.notas.push(...ocupadas.map((x) => x.no));
    }
  }
  // Subida desde la ficha de una unidad: si es una sola y nada apunta a otra, va a esa.
  const nuevas = sale.filter((p) => p.estado !== 'ya'), sola = nuevas.length === 1 ? nuevas[0] : null;
  if (fija && sola && !sola.u) {
    const no = impideFactura(fija, sola.f); sola.parecidas = [fija, ...sola.parecidas.filter((u) => u.id !== fija.id)];
    if (no) { if (!sola.notas.includes(no)) sola.notas.push(no); } else if (!sola.notas.length && !paraOtroRfc(fija, sola.f)) { sola.estado = 'listo'; sola.u = fija; sola.motivo = 'Es la unidad que tienes abierta.'; }
  } else if (fija && sola && sola.u.id !== fija.id) sola.notas.push(`Parece de ${sola.u.folio}, no de la unidad que tienes abierta (${fija.folio || 'sin folio'}).`);
  const dobles = nuevas.filter((p) => p.u && nuevas.some((q) => q !== p && q.u?.id === p.u.id));
  for (const p of dobles) p.notas.push(`Hay más de una factura para ${p.u.folio}. Elige cuál va.`);
  for (const p of dobles) { p.estado = 'elegir'; p.u = null; }
  return { facturas: sale, otras };
}

// ---------- pagos ----------
const facturaDelPago = (p) => {
  const l = facturadas(), x = l.find(({ f }) => (f.uuid || '').toUpperCase() === p.factura); if (x) return x;
  const m = p.folio ? l.filter(({ u, f }) => !f.uuid && folioIgual(f.folio_factura, p.folio) && !paraOtroRfc(u, p.comp)) : [];
  return m.length === 1 ? m[0] : null;
};
// Qué hacer con un pago: 'pagar', 'contado' (ya estaba anotado a mano: solo falta el folio del complemento), 'ya' o 'revisar'.
function planPago(p, f) {
  const l = abonosFactura(f), suma = (x) => centavos(x.reduce((s, a) => s + Number(a.monto), 0)), falta = saldoFactura(f);
  const anotado = (f.complemento_uuid || '').toUpperCase() === p.comp.uuid || (!!f.complemento_uuid && String(f.fecha_complemento || '') > p.comp.fecha);
  const contado = (nota) => ({ que: anotado ? 'ya' : 'contado', nota });
  if (l.some((a) => a.id === p.id)) return anotado ? { que: 'ya' } : contado('Este pago ya estaba: solo se agrega el complemento.');
  if (p.moneda !== 'MXN') return { que: 'revisar', nota: `está en ${p.moneda}. Anótalo a mano en pesos.` };
  if (!(p.monto > 0)) return { que: 'revisar', nota: 'viene en $0.' };
  const antes = l.filter((a) => p.comp.sustituye.some((s) => esDelComplemento(s, a.id)));
  if (antes.length) return suma(antes) === p.monto ? contado('Sustituye a un complemento que ya estaba: no se suma otra vez.') : { que: 'revisar', nota: `sustituye a un complemento por ${fDinero(suma(antes))}. Quita ese pago en la ficha y vuelve a subir este.` };
  // Lo anotado a mano puede ser este mismo pago. El complemento dice cuánto se debía después: si aquí ya se debe eso o menos, ya está contado.
  const aMano = l.filter((a) => !esPagoXml(a.id));
  if (!falta || (aMano.length && p.insoluto != null && suma([...aMano, ...l.filter((a) => esPagoXml(a.id) && a.fecha <= p.fecha)]) >= centavos(Number(f.total) - p.insoluto) - 0.05)) return contado('Este pago ya estaba anotado: solo se agrega el complemento.');
  if (p.monto > falta) return { que: 'revisar', nota: `es por ${fDinero(p.monto)} y aquí solo faltan ${fDinero(falta)}. Revisa los pagos anotados.` };
  return { que: 'pagar', nota: p.monto < falta ? `Quedará debiendo ${fDinero(centavos(falta - p.monto))}.` : 'Queda pagada.' };
}
function proponerPagos(docs, rfc, facturas) {
  const comp = docs.filter((d) => d.tipo === 'P' && d.emisor === rfc), reemplazados = new Set(comp.flatMap((d) => d.sustituye)), como = new Map();
  const otras = comp.filter((d) => reemplazados.has(d.uuid)).map((d) => ({ nombre: `Complemento ${d.folio}:`, motivo: 'otro complemento de estos archivos lo sustituye.' }));
  const pagos = comp.filter((d) => !reemplazados.has(d.uuid)).flatMap((d) => d.pagos).sort((a, b) => a.fecha.localeCompare(b.fecha) || (b.insoluto ?? 0) - (a.insoluto ?? 0)).map((p) => {
    const x = facturaDelPago(p), nueva = !x && facturas.find((q) => q.f.uuid === p.factura);
    if (!x && !nueva) return { p, que: 'sin', folio: p.folio, nota: 'no encuentro esa factura. Súbela o anótala primero.' };
    const clave = x?.u.id || p.factura, f = como.get(clave) || { ...(x?.f || { facturada: true, total: nueva.f.total, abonos: [] }) }, r = planPago(p, f);
    if (r.que === 'pagar') f.abonos = [...abonosFactura(f), { id: p.id, monto: p.monto, fecha: p.fecha }];
    como.set(clave, f);
    return { p, ...r, u: x?.u || null, folio: x?.f.folio_factura || nueva.f.folio };
  });
  return { pagos, otras };
}

// ---------- pantalla ----------
function subirXmlFacturas(alTerminar, fija = null) {
  const m = abrirModal(`<h2>Subir XML de facturas</h2>
    <p class="tenue">Sirve el XML de cualquier sistema de facturación. Puedes elegir varios a la vez o un ZIP, con facturas y complementos de pago.</p>
    <label class="separa boton primario xml-elegir"><span>Elegir archivos</span><input type="file" id="x-archivos" accept=".xml,.zip,text/xml,application/xml,application/zip" multiple></label>
    <div id="x-res" class="separa" role="status"><p class="tenue chica">Atelier lee los datos y te los enseña antes de guardar. El archivo no se guarda: consérvalo tú.</p></div>`);
  const res = $('#x-res', m), elegir = $('.xml-elegir', m);
  $('#x-archivos', m).addEventListener('change', async (e) => {
    const l = [...e.target.files]; if (!l.length) return;
    res.innerHTML = '<p class="tenue">Leyendo…</p>';
    const { docs, malos } = await leerArchivosXml(l), guardado = (await metaLeer('rfc_taller').catch(() => '')) || '';
    e.target.value = ''; // así se puede volver a elegir el mismo archivo
    $('span', elegir).textContent = 'Elegir otros archivos'; elegir.classList.remove('primario');
    revisarXml(res, { docs, malos, guardado, fija, alTerminar });
  });
}
const listaXml = (l) => `<ul class="xml-no">${l.slice(0, 200).map((x) => `<li><b>${esc(x.nombre)}</b> ${esc(x.motivo)}</li>`).join('')}</ul>`;
const noUsadosXml = (l) => (l.length ? `<details class="separa"${l.length < 6 ? ' open' : ''}><summary>${l.length === 1 ? '1 que no se usa' : `${l.length} que no se usan`}</summary>${listaXml(l)}</details>` : '');

function revisarXml(res, o) {
  const { docs, malos } = o, cuenta = new Map();
  for (const d of docs) { const r = cuenta.get(d.emisor) || { rfc: d.emisor, n: 0, nombre: d.emisorNombre }; r.n++; cuenta.set(d.emisor, r); }
  const emisores = [...cuenta.values()].sort((a, b) => b.n - a.n);
  if (!emisores.length) { res.innerHTML = `<p class="alerta roja">No encontré facturas en ${malos.length === 1 ? 'ese archivo' : 'esos archivos'}.</p>${noUsadosXml(malos)}`; return; }
  const rfc = o.rfc || (cuenta.has(o.guardado) ? o.guardado : emisores[0].rfc), A = proponerFacturas(docs, rfc, o.fija), B = proponerPagos(docs, rfc, A.facturas);
  const fac = A.facturas.filter((p) => p.estado !== 'ya'), pag = B.pagos.filter((p) => ['pagar', 'contado'].includes(p.que)), ya = A.facturas.length - fac.length + B.pagos.filter((p) => p.que === 'ya').length;
  const no = [...B.pagos.filter((p) => ['sin', 'revisar'].includes(p.que)).map((x) => ({ nombre: `Pago ${x.p.comp.folio} de la factura ${x.folio || x.p.factura.slice(0, 8)}:`, motivo: x.nota })), ...A.otras, ...B.otras,
    ...docs.filter((d) => d.emisor !== rfc).map((d) => ({ nombre: `${d.tipo === 'P' ? 'Complemento' : 'Factura'} ${d.folio}:`, motivo: `la hizo ${d.emisorNombre || d.emisor}, no tu taller.` })), ...malos];
  const libres = facturables().filter((u) => !facturaDe(u)?.facturada && !facturaDe(u)?.no_se_factura && sinCobroAqui(u, D.cobros.get(u.id))).sort((a, b) => String(b.fecha_ingreso || '').localeCompare(String(a.fecha_ingreso || '')));
  const opciones = (t, l, sel) => (l.length ? `<optgroup label="${t}">${l.map((u) => `<option value="${u.id}"${sel?.id === u.id ? ' selected' : ''}>${esc([u.folio || 'sin folio', agenciaDe(u)?.nombre, u.marca, u.modelo, u.placa].filter(Boolean).join(' · '))}</option>`).join('')}</optgroup>` : '');
  const filaF = (p, i) => {
    const f = p.f, pe = new Set(p.parecidas.map((u) => u.id)), porque = p.motivo && p.u ? p.motivo : p.notas.length ? '' : p.parecidas.length ? 'No es seguro cuál es: elígela.' : 'No dice de qué unidad es: elígela.';
    return `<li><label class="check"><input type="checkbox" data-xf="${i}"${p.u ? ' checked' : ''}><span><b class="xml-monto">${fDinero(f.total)}</b><b>Factura <span class="mono">${esc(f.folio)}</span></b>
        <span class="tenue chica bloque">${fFecha(f.fecha)}, para ${esc(f.receptorNombre || f.receptor)}</span>
        <span class="tenue chica bloque">${fDinero(f.subtotal)} más IVA de ${fDinero(f.iva)}${Math.abs(f.subtotal + f.iva - f.total) > 0.05 ? ', con retenciones u otros impuestos' : ''}</span>
        ${f.concepto ? `<span class="tenue chica bloque">${esc(f.concepto.slice(0, 140))}</span>` : ''}</span></label>
      <div class="xml-destino"><select data-xu="${i}" aria-label="Unidad de la factura ${esc(f.folio)}"><option value="">Elige la unidad</option>${opciones('Parece ser', p.parecidas, p.u)}${opciones('Sin factura', libres.filter((u) => !pe.has(u.id)), p.u)}</select>
        ${porque ? `<span class="tenue chica">${esc(porque)}</span>` : ''}${p.notas.map((n) => `<span class="chica xml-ojo">${esc(n)}</span>`).join('')}
        ${f.contado ? '<span class="tenue chica">Se hizo de contado (PUE): no llevará complemento. Su pago se anota a mano.</span>' : ''}</div></li>`;
  };
  const filaP = (x, i) => `<li><label class="check"><input type="checkbox" data-xp="${i}" checked><span><b class="xml-monto">${fDinero(x.p.monto)}</b><b>Pago de la factura <span class="mono">${esc(x.folio || '')}</span></b>
      <span class="tenue chica bloque">${fFecha(x.p.fecha)}${x.p.forma ? `, ${esc(x.p.forma.toLowerCase())}` : ''}, complemento <span class="mono">${esc(x.p.comp.folio)}</span></span>
      ${x.u ? `<span class="tenue chica bloque"><span class="mono">${esc(x.u.folio || '')}</span> ${vehiculo(x.u)}</span>` : ''}<span class="chica bloque">${esc(x.nota)}</span></span></label></li>`;
  const hay = fac.length || pag.length;
  res.innerHTML = `${emisores.length > 1 ? `<label>¿Cuál es tu taller?<select id="x-rfc">${emisores.map((e) => `<option value="${esc(e.rfc)}"${e.rfc === rfc ? ' selected' : ''}>${esc(e.nombre || e.rfc)} (${esc(e.rfc)})</option>`).join('')}</select></label>`
    : `<p class="chica">Las hizo <b>${esc(emisores[0].nombre || rfc)}</b> <span class="mono tenue">${esc(rfc)}</span>${o.guardado ? '' : '. Revisa que sea tu taller y no un proveedor.'}</p>`}
    ${o.guardado && o.guardado !== rfc ? `<p class="alerta separa">La vez pasada subiste facturas de otro RFC (${esc(o.guardado)}). Revisa que estas sean de tu taller.</p>` : ''}
    ${ya ? `<p class="tenue chica separa">${ya === 1 ? '1 ya estaba registrado y no se repite' : `${ya} ya estaban registrados y no se repiten`}.</p>` : ''}
    ${fac.length ? `<h3 class="separa">Facturas (${fac.length})</h3><ul class="lista-xml" id="x-fac">${fac.map(filaF).join('')}</ul>` : ''}
    ${pag.length ? `<h3 class="separa">Pagos (${pag.length})</h3><ul class="lista-xml" id="x-pag">${pag.map(filaP).join('')}</ul>` : ''}
    ${hay ? '' : '<p class="alerta separa">No hay nada nuevo que guardar.</p>'}${noUsadosXml(no)}
    ${hay ? '<p class="tenue chica separa">El XML no dice si la factura se canceló después ante el SAT.</p>' : ''}
    <div class="fila fin separa"><button type="button" class="boton" data-cancelar>Cerrar</button>${hay ? '<button type="button" class="boton primario" id="x-guardar">Guardar lo marcado</button>' : ''}</div>`;
  $('#x-rfc', res)?.addEventListener('change', (e) => revisarXml(res, { ...o, rfc: e.target.value }));
  $('[data-cancelar]', res).addEventListener('click', cerrarModal);
  $$('[data-xu]', res).forEach((s) => s.addEventListener('change', () => { $(`[data-xf="${s.dataset.xu}"]`, res).checked = !!s.value; }));
  $('#x-guardar', res)?.addEventListener('click', async (ev) => {
    const fs = $$('[data-xf]', res).filter((x) => x.checked).map((x) => ({ f: fac[x.dataset.xf].f, u: D.unidades.get($(`[data-xu="${x.dataset.xf}"]`, res).value) })), ps = $$('[data-xp]', res).filter((x) => x.checked).map((x) => pag[x.dataset.xp].p);
    if (!fs.length && !ps.length) return aviso('No hay nada marcado.', 'roja');
    const sin = fs.find((x) => !x.u), doble = fs.find((x) => fs.some((y) => y !== x && y.u && y.u.id === x.u?.id)), mal = fs.map((x) => x.u && impideFactura(x.u, x.f)).find(Boolean);
    if (sin) return aviso(`Elige la unidad de la factura ${sin.f.folio}, o desmárcala.`, 'roja');
    if (doble) return aviso(`Marcaste dos facturas para ${doble.u.folio || 'la misma unidad'}. Deja una.`, 'roja');
    if (mal) return aviso(mal, 'roja');
    const b = ev.target; b.disabled = true; b.textContent = 'Guardando…';
    try {
      const r = await guardarXml(fs, ps, rfc), n = (k, uno, varios) => k && `${k} ${k === 1 ? uno : varios}`, txt = [n(r.fac, 'factura', 'facturas'), n(r.pag, 'pago', 'pagos'), n(r.comp, 'complemento', 'complementos')].filter(Boolean).join(', ');
      o.alTerminar?.();
      if (!r.mal.length) { cerrarModal(); return aviso(txt ? `Guardado: ${txt}.` : 'Ya estaba todo registrado.', 'ok'); }
      res.innerHTML = `${txt ? `<p class="alerta ok">Guardado: ${txt}.</p>` : ''}<div class="alerta roja separa"><b>Esto no se guardó:</b>${listaXml(r.mal)}</div>
        <p class="tenue chica separa">Puedes volver a subir los mismos archivos: lo que ya quedó no se repite.</p><div class="fila fin separa"><button type="button" class="boton" data-cancelar>Cerrar</button></div>`;
      $('[data-cancelar]', res).onclick = cerrarModal;
    } catch (e) { aviso(e.message, 'roja'); b.disabled = false; b.textContent = 'Guardar lo marcado'; }
  });
}

// Primero las facturas (también sin internet) y luego los pagos, que los suma el servidor.
async function guardarXml(fs, ps, rfc) {
  const r = { fac: 0, pag: 0, comp: 0, mal: [] }, falla = (nombre, motivo) => r.mal.push({ nombre, motivo });
  if (fs.length) {
    await guardarJuntos(fs.map(({ f, u }) => ['facturas', { unidad_id: u.id, facturada: true, folio_factura: f.folio, uuid: f.uuid, fecha_factura: f.fecha, subtotal: f.subtotal, iva: f.iva, total: f.total,
      ...(facturaDe(u)?.facturada ? {} : { dias_credito: diasCredito(u, null), no_se_factura: false }) }, D.facturas.has(u.id) ? 'cambio' : 'nuevo']));
    r.fac = fs.length;
  }
  await metaPoner('rfc_taller', rfc).catch(() => {}); // solo en este aparato, para reconocer las tuyas la próxima vez
  if (!ps.length) return r;
  if (!navigator.onLine) { falla(ps.length === 1 ? '1 pago:' : `${ps.length} pagos:`, 'para registrar pagos se necesita internet.'); return r; }
  try { await sincronizarTodo(true); } catch (e) { falla('Los pagos:', e.message); return r; } // la factura debe haber subido antes que su pago
  const como = new Map(), sellos = new Map();
  for (const p of ps) { // vienen en orden de fecha
    const x = facturaDelPago(p), nombre = `Pago ${p.comp.folio} por ${fDinero(p.monto)}:`;
    if (!x) { falla(nombre, `la factura ${p.folio || ''} no está registrada.`); continue; }
    const f = como.get(x.u.id) || { ...x.f }, plan = planPago(p, f);
    if (plan.que === 'revisar') { falla(nombre, plan.nota); continue; }
    if (plan.que === 'pagar') {
      try { await rest('/rpc/factura_pagar', { method: 'POST', body: JSON.stringify({ p_unidad: x.u.id, p_id: p.id, p_monto: p.monto, p_fecha: p.fecha, p_forma: p.forma, p_saldar: false, p_motivo: null }) }); } catch (e) { falla(nombre, e.message); continue; }
      r.pag++; f.abonos = [...abonosFactura(f), { id: p.id, monto: p.monto, fecha: p.fecha }];
    }
    if (plan.que !== 'ya' && (!f.complemento_uuid || String(f.fecha_complemento || '') <= p.comp.fecha)) {
      const s = { complemento_folio: p.comp.folio, complemento_uuid: p.comp.uuid, fecha_complemento: p.comp.fecha };
      Object.assign(f, s); sellos.set(x.u.id, { unidad_id: x.u.id, ...s });
      if (plan.que === 'contado') r.comp++;
    }
    como.set(x.u.id, f);
  }
  await sincronizarTodo().catch(() => {}); // trae los pagos antes de tocar otra vez esas facturas
  if (sellos.size) { await guardarJuntos([...sellos.values()].map((s) => ['facturas', s, 'cambio'])); await sincronizarTodo().catch(() => {}); }
  return r;
}

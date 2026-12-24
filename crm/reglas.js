// Reglas con candado: no dependen del flujo ni de la pantalla, y el flujo no puede saltárselas.
// Solo calculan (no guardan nada), para poder probarlas solas.
'use strict';
globalThis.CRM = globalThis.CRM || {};
(() => {
  const { HORA, DIA, habil, siguienteHabil } = CRM.reloj;
  const VENTANA = 24 * HORA, HUMANO_REDES = 7 * DIA, MAX_RECORDATORIOS = 2;
  const pesos = (n) => '$' + Number(n || 0).toLocaleString('es-MX', { maximumFractionDigits: 0 });

  // ---------- semáforo: cuándo la IA se detiene y pasa a una persona ----------
  const ROJO = [
    [/queja|molest|reclam|enoj|furios|p[eé]sim|mal trabajo|mal hecho|fraude|estafa|demand|profeco/i, 'Cliente molesto o reclamo'],
    [/autentic|es original|son originales|falsa|pirata|clon\b/i, 'Duda de autenticidad'],
    [/muy caro|car[ií]simo|me l[oa] dejas?|menos precio|mejor precio|otro lado.*barat|negocia(r|ci[oó]n|ble|mos)\b/i, 'Negociación de precio'],
    [/abogad|demand|denunci|chargeback|contracargo/i, 'Riesgo legal'],
  ];
  const AMARILLO = [
    [/hablar con|una persona|alguien|asesor|humano|llamada|llamar(me|nos)?\b|me (pueden )?marcar|con (la |el |una |un )?(especialista|encargad)/i, 'Pide hablar con una persona'],
    [/garant[ií]a/i, 'Garantía'],
    [/reembols|devolu|regres(a|en) mi dinero/i, 'Reembolso o devolución'],
  ];
  function semaforo(texto, ajustes) {
    const t = String(texto || '');
    const rojo = ROJO.find(([re]) => re.test(t));
    if (rojo) return { color: 'rojo', pasar: true, motivo: rojo[1] };
    const alto = (ajustes.marcas_alto_valor || []).find((m) => t.toLowerCase().includes(m.toLowerCase()));
    if (alto) return { color: 'rojo', pasar: true, motivo: `Pieza de alto valor (${alto})` };
    const amarillo = AMARILLO.find(([re]) => re.test(t));
    if (amarillo) return { color: 'amarillo', pasar: true, motivo: amarillo[1] };
    const fuera = (ajustes.fuera_de_catalogo || []).find((p) => t.toLowerCase().includes(p.toLowerCase()));
    if (fuera) return { color: 'amarillo', pasar: true, motivo: `Fuera de catálogo (${fuera})` };
    return { color: 'verde', pasar: false, motivo: '' };
  }
  const esBaja = (t) => /^\s*(baja|stop)\s*[.!]*$|no me (escriban|manden|envíen)|dejen de (escribir|mandar)|no quiero (recibir )?(mensajes|recordatorios)/i.test(t);
  const preguntaSiEsBot = (t) => /(eres|es esto|hablo con|estoy hablando con)\s+(un |una )?(bot|robot|m[aá]quina|ia\b|inteligencia artificial|programa|respuesta autom)|eres (una persona|real|humano)/i.test(t);

  // ---------- lo que la IA tiene prohibido decir ----------
  // `importes`: cantidades reales del sistema (cotización o saldo). `desde`: precios «desde» del catálogo.
  function revisarMensajeIA(texto, { desde = [], importes = [], fechaDelSistema = false } = {}) {
    const t = String(texto || ''), motivos = [];
    for (const m of t.matchAll(/\$\s?(\d[\d,]*(?:\.\d+)?)|(\d[\d,]*(?:\.\d+)?)\s?(?:pesos|mxn)/gi)) {
      const n = Number((m[1] || m[2]).replace(/,/g, ''));
      if (importes.includes(n)) continue;
      if (/desde\s*$/i.test(t.slice(0, m.index)) && desde.includes(n)) continue;
      motivos.push(`Precio fijo o que no está en el catálogo (${pesos(n)})`);
    }
    if (/descuento|rebaja|te (lo|la) dejo|oferta|\d+\s?%/i.test(t)) motivos.push('Ofrece descuento');
    if (!fechaDelSistema && /(estar[aá]|queda(r[aá])?|tendr[aá]s|entreg(amos|aremos)|lista)[^.?!]{0,30}\b(hoy|mañana|lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|en \d+ (d[ií]as|semanas)|el \d{1,2} de)/i.test(t)) motivos.push('Promete una fecha');
    if (/\bsoy (una )?(persona|human[oa]|real)\b|no soy (un )?(bot|robot|m[aá]quina)/i.test(t)) motivos.push('Afirma ser una persona');
    return { ok: !motivos.length, motivos };
  }
  // Un negocio que no recibe piezas (p. ej. quien vende un sistema): las frases fijas del motor dejan de mencionarlas.
  const sinPieza = (t) => String(t)
    .replace(/ tras la valoración de su pieza| al valorar su pieza/g, ' según lo que usted necesite')
    .replace(/¿Qué le ocurrió a su [^?]*\?/g, '¿Qué le gustaría resolver?')
    .replace(/ Si tiene una pieza con nosotros, solo le informaremos de su avance\./g, '')
    .replace(/antes de la entrega de su pieza/g, 'al contratar').replace(/continuar con su pieza/g, 'continuar con su solicitud').replace(/\bsu pieza\b/g, 'su solicitud');
  // {especialista}: cómo se le llama al cliente a quien atiende (se cambia en Ajustes). Con mayúscula si abre la frase.
  const conEspecialista = (texto, nombre) => String(texto).replace(/(^|[.!?¡¿]\s*)?\{especialista\}/g, (_, inicio) => (inicio === undefined ? nombre : inicio + nombre.charAt(0).toUpperCase() + nombre.slice(1)));
  // Palabras de «También se dice» → la forma de buscarlas: al inicio de palabra, en singular o plural.
  const clavesDe = (palabras) => '(?<![a-záéíóúñ])(' + palabras.map((w) => w.trim().toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).filter(Boolean).join('|') + ')(s|es)?(?![a-záéíóúñ])';
  const frasePrecio = (s) => `${s.nombre} desde ${pesos(s.desde)}. El precio final lo confirmará {especialista} tras la valoración de su pieza.`;

  // ---------- nombre, saludo y horario (para hablarle a la clienta con respeto) ----------
  const sinAcentos = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const GENERICOS = new Set('cliente whatsapp usuario user mama papa amor cel celular telefono hola nombre prueba test na sin desconocido nena nene bebe gordo gorda corazon tia tio senora senor sr sra lic dr dra phone iphone android mi movil'.split(' '));
  // ¿Se ve un nombre de verdad? Sin números, emojis ni símbolos, y que no sea un apodo o una palabra genérica.
  function nombreClaro(nombre) {
    const t = String(nombre || '').trim();
    if (t.length < 2 || t.length > 60 || !/^\p{L}[\p{L} .'’-]*$/u.test(t)) return false;
    const p = sinAcentos(t).split(/\s+/).filter(Boolean);
    return !(p.some((w) => GENERICOS.has(w.replace(/[.'’-]/g, ''))) || /^(.)\1+$/.test(p[0]) || p[0].replace(/\W/g, '').length < 2);
  }
  const mayus = (w) => (w === w.toLowerCase() || w === w.toUpperCase() ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w);
  const primerNombre = (n) => mayus(String(n || '').trim().split(/\s+/)[0] || '');
  const saludoHora = (ms) => { const h = new Date(ms).getHours(); return h >= 5 && h < 12 ? 'Buenos días' : h >= 12 && h < 19 ? 'Buenas tardes' : 'Buenas noches'; };
  const NOMBRES_DIA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  function horarioTexto(h) {
    const dias = [...h.dias].sort((a, b) => a - b), seguidos = dias.every((d, i) => i === 0 || d === dias[i - 1] + 1);
    const lista = dias.length > 2 && seguidos ? `de ${NOMBRES_DIA[dias[0]]} a ${NOMBRES_DIA[dias.at(-1)]}` : dias.map((d) => NOMBRES_DIA[d]).join(dias.length > 2 ? ', ' : ' y ').replace(/, ([^,]+)$/, ' y $1');
    return `${lista}, de ${h.desde}:00 a ${h.hasta}:00`;
  }

  // ---------- reglas de Meta: qué se puede mandar y cómo ----------
  // categoria: 'respuesta' | 'utilidad' (aviso de algo en curso) | 'recordatorio' | 'mercadotecnia'
  // como: 'libre' (mensaje normal) | 'plantilla' | 'tarea' (lo atiende una persona) | 'no'
  function politica({ canal, ultimoClienteEn, ahora, quien = 'ia', categoria = 'respuesta', consentimiento = false, baja = false }) {
    const r = (como, motivo) => ({ como, motivo });
    if (!ultimoClienteEn) return r('no', 'Solo se escribe a quien escribió primero');
    if (baja && (categoria === 'recordatorio' || categoria === 'mercadotecnia')) return r('no', 'Pidió no recibir mensajes (BAJA)');
    const pasado = ahora - ultimoClienteEn;
    if (pasado < VENTANA) return r('libre', 'Dentro de la ventana de 24 horas');
    if (canal === 'WhatsApp') {
      if (consentimiento) return r('plantilla', 'Fuera de 24 horas: solo plantilla aprobada');
      return r(categoria === 'utilidad' ? 'tarea' : 'no', 'Fuera de 24 horas y sin permiso para plantillas');
    }
    const aTiempo = pasado < HUMANO_REDES && categoria !== 'mercadotecnia';
    if (quien === 'persona') return aTiempo ? r('libre', `${canal}: respuesta de una persona (hasta 7 días, sin promociones)`) : r('no', `${canal}: ya no se puede escribir`);
    if (aTiempo || categoria === 'utilidad') return r('tarea', `${canal} fuera de 24 horas: nada automático, lo ve una persona`);
    return r('no', `${canal} fuera de 24 horas: nada automático`);
  }

  // Momento del recordatorio gratuito: a las 16 h si es horario laboral; si no, entre 12 y 20 h;
  // si tampoco, el último momento laboral antes de que cierre la ventana.
  function momentoRecordatorio(ultimo, ajustes) {
    const h = ajustes.horario, ideal = ultimo + ajustes.recordatorio_horas * HORA;
    if (habil(ideal, h)) return ideal;
    for (let n = 20; n >= 12; n--) if (habil(ultimo + n * HORA, h)) return ultimo + n * HORA;
    for (let n = 23; n >= 4; n--) if (habil(ultimo + n * HORA, h)) return ultimo + n * HORA;
    return null;
  }

  // Siguiente seguimiento de quien no contestó. `enviados`: recordatorios ya mandados [{clase}].
  function siguienteSeguimiento({ canal, ultimoClienteEn, ahora, enviados = [], consentimiento, baja, tareaHecha, cotizado }, ajustes) {
    const nada = (motivo) => ({ accion: 'nada', motivo });
    if (!ultimoClienteEn) return nada('No ha escrito');
    if (baja) return nada('Pidió no recibir mensajes');
    if (enviados.length >= MAX_RECORDATORIOS || enviados.some((e) => e.clase === 'plantilla')) return nada('Ya no se le insiste');
    const t1 = momentoRecordatorio(ultimoClienteEn, ajustes);
    if (!enviados.length && t1 && ahora < ultimoClienteEn + VENTANA) return { accion: 'recordatorio', cuando: t1, motivo: 'Recordatorio dentro de 24 horas' };
    const t2 = siguienteHabil(ultimoClienteEn + ajustes.plantilla_dias * DIA, ajustes.horario);
    if (ahora > ultimoClienteEn + HUMANO_REDES) return nada('Pasaron más de 7 días');
    if (canal !== 'WhatsApp') return tareaHecha ? nada('Ya quedó la tarea para el equipo') : { accion: 'tarea', cuando: t2, motivo: `${canal}: solo una persona puede escribirle` };
    if (!consentimiento) return nada('Sin permiso para plantillas');
    return { accion: 'plantilla', cuando: t2, categoria: cotizado ? 'utilidad' : 'mercadotecnia', motivo: 'Plantilla aprobada a los 3 días' };
  }

  // Calificación de calidad simulada (la real la calcula Meta): bajas de los últimos 7 días.
  function calidad(envios, ahora) {
    const bajas = envios.filter((e) => e.clase === 'baja' && ahora - e.en < 7 * DIA).length;
    return bajas >= 3 ? { nivel: 'Baja', color: '#b42318', bajas } : bajas ? { nivel: 'Media', color: '#b7791f', bajas } : { nivel: 'Alta', color: '#2f6b3a', bajas };
  }

  function anticipoDe(total, conf) {
    const v = Number(conf?.valor);
    if (!conf?.tipo || !(v > 0) || !total) return null; // sin decidir: no se asume nada
    return Math.round(conf.tipo === 'porcentaje' ? total * Math.min(v, 100) / 100 : Math.min(v, total));
  }

  // ---------- marca, modelo y tipo de la pieza (para no juntarlos en un solo texto) ----------
  const MARCAS = [['Louis Vuitton', /louis\s*vuitton|\blouis\b|\bvuitton\b|\blv\b/], ['Michael Kors', /michael\s*kors/], ['Saint Laurent', /saint\s*laurent|\bysl\b/], ['Bottega Veneta', /bottega(\s*veneta)?/], ['Jimmy Choo', /jimmy\s*choo/], ['Louboutin', /louboutin/], ['Manolo Blahnik', /manolo(\s*blahnik)?/], ['Ferragamo', /ferragamo/], ['Balenciaga', /balenciaga/], ['Hermès', /herm[eè]s/], ...['Chanel', 'Gucci', 'Prada', 'Fendi', 'Dior', 'Coach', 'Loewe', 'Celine', 'Goyard', 'Valentino', 'Burberry', 'Versace'].map((m) => [m, new RegExp(m.toLowerCase())])];
  const TIPOS = [['Bolsa', /\b(bolsas?|bolsos?|tote|clutch|mochila)\b/], ['Calzado', /\b(zapatos?|tacones?|tac[oó]n|botas?|botines?|tenis|sandalias?)\b/], ['Cartera', /\b(cartera|billetera|monedero)\b/], ['Cinturón', /\bcintur[oó]n(es)?\b/], ['Maleta', /\b(maleta|portafolios?)\b/]];
  const MODELOS = /\b(speedy|neverfull|alma|pochette|keepall|capucines|marmont|dionysus|jackie|ophidia|soho|birkin|kelly|constance|evelyne|classic flap|double flap|boy|galleria|cahier|baguette|peekaboo|saddle|lady dior|tabby|loulou|puzzle)\b( ?\d{2}\b)?/i;
  const titulo = (t) => t.replace(/(^|\s)\p{L}/gu, (x) => x.toUpperCase());
  // «respuesta» = true cuando se le acaba de preguntar la marca y el modelo: lo que sobra es el modelo.
  function pieza(texto, respuesta = false) {
    const t = String(texto || ''), b = t.toLowerCase();
    const marca = MARCAS.find(([, re]) => re.test(b)), tipo = TIPOS.find(([, re]) => re.test(b));
    let modelo = t.match(MODELOS)?.[0] || '';
    if (!modelo && respuesta) {
      let resto = b.replace(/[.,;:!¡¿?]/g, ' ');
      for (const [, re] of [...(marca ? [marca] : []), ...(tipo ? [tipo] : [])]) resto = resto.replace(new RegExp(re.source, 'g'), ' ');
      resto = resto.replace(/(?<![\p{L}\p{N}])(es|una?|el|la|mi|de|modelo|marca|creo|que|no|sé|se|no lo|sí|si)(?![\p{L}\p{N}])/gu, ' ').replace(/\s+/g, ' ').trim();
      if (marca && resto && resto.length <= 30 && resto.split(' ').length <= 3) modelo = resto;
    }
    return { marca: marca?.[0] || '', modelo: modelo ? titulo(modelo.trim().toLowerCase()) : '', tipo: tipo?.[0] || '' };
  }

  CRM.reglas = { sinPieza, pieza, nombreClaro, primerNombre, saludoHora, horarioTexto, sinAcentos, VENTANA, MAX_RECORDATORIOS, pesos, semaforo, esBaja, preguntaSiEsBot, revisarMensajeIA, conEspecialista, clavesDe, frasePrecio, politica, momentoRecordatorio, siguienteSeguimiento, calidad, anticipoDe };
})();

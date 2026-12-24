// Respaldo con Gemini: cuándo se puede usar, con qué fuentes y el filtro que revisa lo que contesta.
// Primero van el diagrama y las reglas; luego el conocimiento aprobado; Gemini solo para dudas libres. Sin llaves aquí.
'use strict';
globalThis.CRM = globalThis.CRM || {};
(() => {
  const limpio = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const VACIAS = new Set('que como cual cuando cuanto donde para por con los las una uno unos unas del mis sus tienen hacen puedo puede pueden quiero saber hola buenas buenos dias favor ustedes tambien este esta eso pieza bolsa'.split(' '));
  const palabras = (t) => [...new Set(limpio(t).match(/[a-z0-9ñ]{3,}/g) || [])].filter((p) => !VACIAS.has(p)).map((p) => p.replace(/(es|s)$/, ''));

  const esDuda = (t) => /[?¿]/.test(t) || /^\s*(c[oó]mo|cu[aá]l|qu[eé]|hacen|tienen|puedo|se puede|d[oó]nde|cu[aá]ndo|cu[aá]nto|aceptan|trabajan|manejan|sirven)(\s|$)/i.test(t);
  function tema(texto) {
    const t = limpio(texto);
    if (/garantia/.test(t)) return 'garantia';
    if (/descuento|rebaja|promocion/.test(t)) return 'descuento';
    if (/cuanto (se )?(tarda|demora)|tiempo|cuando (estaria|queda|esta lista)|dias (tarda|toma)/.test(t)) return 'tiempo';
    if (/anticipo|deposito|adelanto|cuanto (se )?(deja|da) para/.test(t)) return 'anticipo';
    if (/horario|a que hora|que dias/.test(t)) return 'horario';
    if (/envio|envian|paqueter|domicilio|otra ciudad|recogen/.test(t)) return 'envio';
    return null;
  }

  // Una palabra genérica sola nunca dispara una respuesta directa: hace falta una frase específica, o que Gemini elija.
  const GENERICAS = new Set(['piel', 'cuero', 'bolsa', 'bolso', 'pieza', 'precio', 'costo', 'tiempo', 'servicio', 'cuanto']);
  const generica = (w) => !w.includes(' ') && (GENERICAS.has(w) || GENERICAS.has(w.replace(/(es|s)$/, '')));
  const propias = (t) => palabras(t).filter((w) => !GENERICAS.has(w));

  // Conocimiento aprobado: la entrada que más se parece (al menos dos palabras propias, o la única que tiene la duda).
  function buscar(conocimiento, texto) {
    const q = propias(texto);
    let mejor = null, puntos = 0;
    const t = limpio(texto);
    for (const k of conocimiento) {
      // Una palabra clave que la clienta usa basta; si no, se comparan las palabras de la pregunta.
      const clave = (k.palabras || []).map(limpio).some((w) => w && !generica(w) && new RegExp(`(?<![a-z0-9ñ])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![a-z0-9ñ])`).test(t));
      const p = propias(k.pregunta), comunes = q.filter((x) => p.includes(x)).length;
      const nota = clave ? 1 : comunes >= 2 || (comunes === 1 && q.length === 1) ? comunes / Math.max(q.length, p.length, 1) : 0;
      if (nota > puntos) { mejor = k; puntos = nota; }
    }
    return puntos >= 0.34 ? mejor : null;
  }

  // Qué hacer con un mensaje ANTES de correr el diagrama.
  // d = { texto, ajustes, conocimiento, esperaDato (dato que pide el diagrama), semaforo, esBaja, esBot }
  function plan(d) {
    const t = d.texto, asunto = tema(t);
    if (d.esBaja || d.esBot || d.semaforo.pasar || !esDuda(t) || !palabras(t).length) return { ruta: 'diagrama' };
    // Preguntar cuánto cuesta un servicio del catálogo se contesta con su «desde», no con una respuesta general.
    if (d.servicio && /precio|cu[aá]nto (cuesta|cobran|sale|es\b|vale)|costo|cotiz/i.test(t) && !/final|exacto|definitivo|total/i.test(t)) return { ruta: 'diagrama' };
    const k = buscar(d.conocimiento, t);
    if (k) return { ruta: 'conocimiento', respuesta: k.respuesta };
    if (asunto === 'garantia' || asunto === 'descuento') return { ruta: 'diagrama' };
    if (asunto === 'tiempo') return { ruta: 'humano', motivo: 'Pregunta por tiempos: pendiente de confirmar' };
    if (asunto === 'anticipo') {
      const a = d.ajustes.anticipo;
      if (a.tipo === 'sin') return { ruta: 'conocimiento', respuesta: 'Por el momento no solicitamos anticipo. El pago total se cubre antes de la entrega de su pieza.' };
      if (a.tipo === 'porcentaje' && a.valor) return { ruta: 'conocimiento', respuesta: `El anticipo es del ${a.valor}%. {especialista} le confirmará el monto.` };
      return { ruta: 'humano', motivo: 'Pregunta por el anticipo: pendiente de confirmar' };
    }
    if (asunto === 'horario') return d.ajustes.horario.definido ? { ruta: 'diagrama' } : { ruta: 'humano', motivo: 'Pregunta el horario: pendiente de confirmar' };
    if (asunto === 'envio') return d.ajustes.envios ? { ruta: 'diagrama' } : { ruta: 'humano', motivo: 'Pregunta por envíos: pendiente de confirmar' };
    // El precio, el saldo y el estado de la pieza salen del catálogo y del sistema, nunca de la IA.
    const dinero = /precio|cu[aá]nto (cuesta|cobran|sale|es|debo|me falta)|costo|cotiz|saldo/i.test(t);
    if (d.ajustes.sin_piezas ? dinero : /precio|cu[aá]nto (cuesta|cobran|sale|es|debo|me falta)|costo|cotiz|saldo|c[oó]mo va|estatus|estado de|folio|avance|ya (est[aá]|qued)|mi (bolsa|pieza)/i.test(t)) return { ruta: 'diagrama' };
    // Si nombra un servicio del catálogo, el diagrama ya sabe qué hacer.
    if (d.esperaDato === 'horario' || d.servicio) return { ruta: 'diagrama' };
    return { ruta: 'gemini' };
  }

  function fuentes({ catalogo, conocimiento, ajustes }) {
    const dias = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'], h = ajustes.horario;
    const f = conocimiento.map((k, i) => ({ id: `K${i + 1}`, texto: `${k.pregunta} → ${k.respuesta}`, saber: k }));
    catalogo.forEach((s, i) => f.push({ id: `C${i + 1}`, texto: `Servicio «${s.nombre}»: desde $${Number(s.desde)}` }));
    if (h.definido) f.push({ id: 'H', texto: `Atienden ${dias.filter((_, i) => h.dias.includes(i)).join(', ')}, de ${h.desde}:00 a ${h.hasta}:00` });
    if (ajustes.anticipo?.tipo === 'sin') f.push({ id: 'A', texto: 'No se solicita anticipo; el pago total se cubre antes de la entrega' });
    if (ajustes.envios) f.push({ id: 'E', texto: ajustes.envios === 'no' ? 'Las piezas solo se reciben en el local' : 'Reciben por paquetería y en el local' });
    return f;
  }

  // Del conocimiento solo viajan las 12 entradas más parecidas a la pregunta (el orden original desempata: prioridad).
  const MAXIMAS = 12;
  function relevantes(lista, pregunta) {
    const q = palabras(pregunta), t = limpio(pregunta);
    const nota = (k) => (k.palabras || []).map(limpio).filter((w) => w && t.includes(w)).length * 3 + q.filter((x) => palabras(`${k.pregunta} ${(k.palabras || []).join(' ')}`).includes(x)).length * 2 + q.filter((x) => palabras(k.respuesta).includes(x)).length;
    const saber = lista.filter((f) => f.saber).map((f, i) => [nota(f.saber), i, f]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, MAXIMAS).map((x) => x[2]);
    return [...saber, ...lista.filter((f) => !f.saber)];
  }

  // Nada que no esté en las fuentes: ni cifras, ni fechas, ni promesas.
  function validar(respuesta, lista) {
    const r = String(respuesta || '').trim(), base = limpio(lista.map((x) => x.texto).join(' ')), t = limpio(r);
    const no = (motivo) => ({ ok: false, motivo });
    if (!r || r.length > 600) return no('Respuesta vacía o demasiado larga');
    if (/descuento|rebaja|promocion|gratis|sin costo|garant|promet|te asegur|como nuev|ya esta list|en reparacion|en limpieza|entregad/.test(t)) return no('Promete algo que no puede prometer');
    const cifras = (x) => (x.replace(/(\d),(\d{3})/g, '$1$2').match(/\d+/g) || []);
    const conocidas = new Set(cifras(base));
    if (cifras(t).some((n) => !conocidas.has(n))) return no('Dice una cifra que no está en las fuentes');
    for (const m of t.replace(/(\d),(\d{3})/g, '$1$2').matchAll(/(\$\s*\d+|\d+\s*pesos)/g)) {
      if (!/desde/.test(t.replace(/(\d),(\d{3})/g, '$1$2').slice(Math.max(0, m.index - 24), m.index))) return no('Da un precio sin «desde»');
    }
    const tiempos = t.match(/lunes|martes|miercoles|jueves|viernes|sabado|domingo|manana|\bhoy\b|semana|\bdias?\b|\bhoras?\b|\bmes(es)?\b|quincena/g) || [];
    if (tiempos.some((p) => !base.includes(p))) return no('Habla de fechas o tiempos que no están en las fuentes');
    return { ok: true, motivo: '' };
  }

  const costo = (entrada, salida, precios) => (entrada * precios.entrada + salida * precios.salida) / 1e6;

  // Llamada a Gemini. Solo viaja la pregunta y las fuentes: nunca nombre ni teléfono del cliente.
  async function pedir({ llave, modelo, pregunta, lista: todas, especialista, ir = fetch }) {
    const lista = relevantes(todas, pregunta);
    const sistema = `Eres el asistente automático de un negocio. Contesta en español, con trato de usted, de forma breve, cálida y respetuosa, como lo haría un atelier de lujo: sin emojis, sin diminutivos y sin tono casual. No asumas el género de quien escribe: usa usted, «su pieza» y formas neutras. Usa SOLO lo que dicen las FUENTES. No inventes precios, fechas, tiempos, estados, descuentos ni promesas. A quien atiende llámale «${especialista}». Si las fuentes no bastan, puede=false.\nResponde JSON: {"puede": boolean, "respuesta": string, "fuentes": [ids usados]}`;
    const r = await ir(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': llave }, signal: AbortSignal.timeout(30_000), // una sola llamada: sin reintentos que dupliquen el costo
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: sistema }] },
        contents: [{ role: 'user', parts: [{ text: `FUENTES:\n${lista.map((f) => `[${f.id}] ${f.texto}`).join('\n') || '(ninguna)'}\n\nPREGUNTA DEL CLIENTE:\n${String(pregunta).replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[correo]').replace(/\+?\d[\d\s()-]{6,}\d/g, '[número]').slice(0, 500)}` }] }],
        generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 2048, ...(/lite/.test(modelo) ? {} : { thinkingConfig: { thinkingLevel: 'LOW' } }) },
      }),
    });
    if (!r.ok) {
      // La causa que da Google queda registrada (nunca la llave).
      const causa = await r.json().then((x) => `${x.error?.status || ''} ${x.error?.message || ''}`, () => '');
      throw new Error(`Gemini ${r.status}: ${causa.split(llave).join('[llave]').trim().slice(0, 200)}`);
    }
    const j = await r.json(), u = j.usageMetadata || {};
    const uso = { entrada: u.promptTokenCount || 0, salida: (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0) };
    let x = null;
    try { x = JSON.parse((j.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('')); } catch { /* sin JSON: no sirve */ }
    const ids = new Set(lista.map((f) => f.id));
    const apoyada = !!x?.puede && Array.isArray(x.fuentes) && x.fuentes.length > 0 && x.fuentes.every((i) => ids.has(i));
    return { puede: apoyada, respuesta: String(x?.respuesta || ''), uso, usadas: lista };
  }

  // Avisos para quien escribe una respuesta de conocimiento: lo que el asistente nunca debe prometer.
  function avisosConocimiento(respuesta) {
    const t = String(respuesta || ''), avisos = [];
    if (/\$\s?\d|\d[\d,.]*\s?(pesos|mxn|usd|dólares)/i.test(t)) avisos.push('trae un precio exacto (solo va el «desde» del catálogo)');
    if (/\b\d+\s*(a\s*\d+\s*)?(d[ií]as?|semanas?|meses?|horas?)\b|\bhoy\b|ma[nñ]ana|inmediat|al instante|el mismo d[ií]a|en el d[ií]a/i.test(t)) avisos.push('promete un tiempo');
    if (/garant/i.test(t)) avisos.push('habla de garantía');
    if (/como nuev|queda(r[aá]n?)? (perfect|impecabl|id[eé]ntic)|100\s?%|sin (rastro|huella)|desaparec|por completo|aseguramos|resultado garantizado/i.test(t)) avisos.push('promete un resultado');
    if (/descuento|promoci[oó]n|rebaja|gratis|sin costo/i.test(t)) avisos.push('ofrece un descuento o algo gratis');
    return avisos;
  }

  CRM.ia = { relevantes, avisosConocimiento, esDuda, tema, buscar, plan, fuentes, validar, costo, pedir };
})();

/**
 * =====================================================================
 *  CONECTOR GMAIL → APP FINANZAS CLARAS (BCP, Yape, Plin, BBVA, IBK, Scotia)
 * =====================================================================
 *  Instalación (1 minuto, 100% gratis y privado en tu propio Gmail):
 *  1. Entra a https://script.google.com → "Nuevo proyecto"
 *  2. Borra todo y pega este código completo → Guardar (Ctrl + S)
 *  3. Clic en "Implementar" → "Nueva implementación" → "Aplicación web"
 *     - Ejecutar como: "Yo"
 *     - Quién tiene acceso: "Cualquier usuario"
 *     - Clic en "Implementar" y autoriza el permiso de lectura de Gmail
 *  4. Copia la URL terminada en /exec y pégala en tu App Finanzas Claras
 *     (Más → Conectar Gmail).
 */

const CONFIG_GMAIL = {
  diasPorDefecto: 30,
  quienPorDefecto: 'p1',   // 'p1', 'p2' o 'amb'
  tipoCambioUSD: 3.75,     // para consumos en dólares
  claveOpcional: ''        // opcional: ej. 'MI_CLAVE_123'
};

const REGLAS_BANCOS = [
  {
    clave: 'BCP_YAPE',
    cuenta: 'YAPE',
    query: '(from:yape OR subject:yape OR "yapeo" OR "yapeaste")',
    tipo: 'EGRESO',
    regMonto: [
      /Total del consumo\s*\*?S\/\.?\s*([\d.,]+)/i,
      /Monto de yapeo[\s\S]{0,40}?S\/\.?\s*([\d.,]+)/i,
      /Yapeaste\s*S\/\.?\s*([\d.,]+)/i,
      /S\/\.?\s*([\d.,]+)/i
    ],
    regDesc: [
      /Nombre del Beneficiario:?\s*([^\n\r]+?)(?=\s*N[º°o]\s*de\s*operaci[óo]n|\r|\n|$)/i,
      /Empresa\s*\*([^*]+)\*/i,
      /(?:Enviado a|Beneficiario|Para|Comercio):?\s*\*?([^\n\r*]+)/i
    ]
  },
  {
    clave: 'BBVA_PLIN',
    cuenta: 'BBVA/PLIN',
    query: '(from:bbva (plin OR plineaste))',
    tipo: 'EGRESO',
    regMonto: [
      /Importe enviado\s*\*?(?:S\/\.?\s*)?([\d.,]+)\*?/i,
      /Plineaste\s*S\/\.?\s*([\d.,]+)/i,
      /S\/\.?\s*([\d.,]+)/i
    ],
    regDesc: [
      /Plineaste.*?a\s+([^\n\r]+)/i,
      /Nombre del beneficiario\s*\*?([^\n\r*]+)/i
    ]
  },
  {
    clave: 'BBVA_TC',
    cuenta: 'TC BBVA',
    query: '(from:bbva (consumo OR compra OR "tarjeta de cr")) -plin',
    tipo: 'EGRESO',
    regMonto: [/Monto:\s*(?:S\/\.?|US\$)?\s*([\d.,]+)/i, /(?:S\/\.?|US\$)\s*([\d.,]+)/i],
    regMoneda: [/Moneda:\s*(USD|US\$)/i, /(US\$)/i],
    regDesc: [/Comercio:\s*([^\n\r]+)/i, /Establecimiento:\s*([^\n\r]+)/i]
  },
  {
    clave: 'IBK_PLIN',
    cuenta: 'IBK/PLIN',
    query: '(from:interbank (plin OR "constancia de pago plin"))',
    tipo: 'EGRESO',
    regMonto: [
      /Moneda y monto:\s*(?:S\/\.?|US\$)?\s*([\d.,]+)/i,
      /Monto y moneda\s*:?\s*(?:S\/\.?|US\$)\s*([\d.,]+)/i,
      /S\/\.?\s*([\d.,]+)/i
    ],
    regMoneda: [/(?:Moneda y monto|Monto y moneda)\s*:?\s*(US)\$/i],
    regDesc: [
      /(?:Destinatario|Beneficiario|Enviado a|Para):\s*\*?([^\n\r*]+)/i,
      /Destinatario\s*[\r\n]+\s*([^\r\n]+)/i
    ]
  },
  {
    clave: 'IBK_TC',
    cuenta: 'TC INTERBANK',
    query: '(from:interbank (consumo OR compra)) -plin',
    tipo: 'EGRESO',
    regMonto: [/Monto:\s*(?:S\/\.?|US\$)\s*([\d.,]+)/i, /(?:S\/\.?|US\$)\s*([\d.,]+)/i],
    regMoneda: [/Monto:\s*(US)\$/i, /(US\$)/i],
    regDesc: [/Comercio:\s*([^\r\n]+)/i, /Establecimiento:\s*([^\r\n]+)/i]
  },
  {
    clave: 'BCP_TC',
    cuenta: 'TC BCP',
    query: '(from:viabcp OR from:bcp.com.pe) (consumo OR compra OR pago OR transferencia) -yape',
    tipo: 'EGRESO',
    regMonto: [
      /Monto(?:\s+total)?:\s*(?:S\/\.?|US\$)?\s*([\d.,]+)/i,
      /(?:S\/\.?|US\$)\s*([\d.,]+)/i
    ],
    regMoneda: [/(US\$|USD|D[óo]lares)/i],
    regDesc: [
      /(?:Comercio|Empresa|Beneficiario|Establecimiento):\s*([^\r\n]+)/i
    ]
  },
  {
    clave: 'SCOTIABANK',
    cuenta: 'TC SCOTIABANK',
    query: '(from:scotiabank (consumo OR compra OR transferencia OR plin))',
    tipo: 'EGRESO',
    regMonto: [/Monto:\s*(?:S\/\.?|US\$)?\s*([\d.,]+)/i, /(?:S\/\.?|US\$)\s*([\d.,]+)/i],
    regMoneda: [/(US\$|USD)/i],
    regDesc: [/(?:Comercio|Establecimiento|Beneficiario):\s*([^\r\n]+)/i]
  }
];

function doGet(e) {
  const p = (e && e.parameter) ? e.parameter : {};
  if (CONFIG_GMAIL.claveOpcional && p.clave !== CONFIG_GMAIL.claveOpcional) {
    return responder_({ ok: false, error: 'Clave incorrecta' }, p.callback);
  }
  const action = p.action || 'sync';
  if (action === 'ping') {
    return responder_({
      ok: true,
      email: Session.getActiveUser().getEmail() || 'Gmail conectado',
      bancos: REGLAS_BANCOS.map(b => b.cuenta)
    }, p.callback);
  }
  if (action === 'sync') {
    const dias = Math.min(180, Math.max(1, parseInt(p.dias, 10) || CONFIG_GMAIL.diasPorDefecto));
    const movs = leerPagosGmail_(dias);
    return responder_({
      ok: true,
      dias,
      count: movs.length,
      email: Session.getActiveUser().getEmail() || '',
      movs
    }, p.callback);
  }
  return responder_({ ok: false, error: 'Acción no reconocida' }, p.callback);
}

function leerPagosGmail_(dias) {
  const tz = Session.getScriptTimeZone() || 'America/Lima';
  const vistos = {};
  const out = [];

  for (let b = 0; b < REGLAS_BANCOS.length; b++) {
    const banco = REGLAS_BANCOS[b];
    const q = banco.query + ' newer_than:' + dias + 'd';
    let threads = [];
    try { threads = GmailApp.search(q, 0, 40); } catch (err) { continue; }

    for (let t = 0; t < threads.length; t++) {
      const msgs = threads[t].getMessages();
      for (let m = 0; m < msgs.length; m++) {
        const msg = msgs[m];
        const msgId = 'GM-' + msg.getId();
        if (vistos[msgId]) continue;

        const subj = msg.getSubject() || '';
        const body = (msg.getPlainBody() || '').replace(/\u00a0/g, ' ');
        const full = subj + '\n' + body;

        // Evitar correos de publicidad o sin operación real
        if (/promoci[óo]n|descuento|sorteo|beneficio|estado de cuenta/i.test(subj) && !/constancia|consumo|compra|yapeaste|plineaste/i.test(subj)) {
          continue;
        }

        const montoRaw = extraer_(full, banco.regMonto);
        let monto = parseNum_(montoRaw);
        if (!(monto > 0)) continue;

        // Conversión si es USD
        if (banco.regMoneda && extraer_(full, banco.regMoneda)) {
          monto = Math.round(monto * CONFIG_GMAIL.tipoCambioUSD * 100) / 100;
        }

        const esIngreso = /recibiste|te yape[óo]|te pline[óo]|abono|dep[óo]sito recibido/i.test(full);
        const tipo = esIngreso ? 'INGRESO' : banco.tipo;
        let desc = (extraer_(full, banco.regDesc) || subj || banco.cuenta).replace(/\s+/g, ' ').trim();
        if (desc.length > 60) desc = desc.slice(0, 60);

        const fecha = Utilities.formatDate(msg.getDate(), tz, 'yyyy-MM-dd');
        const cat = tipo === 'INGRESO' ? 'OTROS INGRESOS' : categorizar_(desc + ' ' + subj);

        vistos[msgId] = true;
        out.push({
          id: msgId,
          tipo,
          monto: Math.round(monto * 100) / 100,
          fecha,
          desc,
          cuenta: banco.cuenta,
          cat,
          quien: CONFIG_GMAIL.quienPorDefecto
        });
      }
    }
  }

  out.sort((a, b) => b.fecha.localeCompare(a.fecha));
  return out;
}

function extraer_(texto, regexList) {
  if (!regexList) return '';
  for (let i = 0; i < regexList.length; i++) {
    const m = texto.match(regexList[i]);
    if (m && m[1]) return m[1].trim();
  }
  return '';
}

function parseNum_(s) {
  if (!s) return 0;
  let t = String(s).replace(/[^\d.,]/g, '');
  if (t.includes(',') && t.includes('.')) {
    if (t.lastIndexOf(',') > t.lastIndexOf('.')) t = t.replace(/\./g, '').replace(',', '.');
    else t = t.replace(/,/g, '');
  } else if (t.includes(',')) {
    const parts = t.split(',');
    t = parts[parts.length - 1].length === 2 ? t.replace(',', '.') : t.replace(/,/g, '');
  }
  const n = parseFloat(t);
  return isNaN(n) ? 0 : n;
}

function categorizar_(txt) {
  const s = txt.toLowerCase();
  if (/tottus|metro|plaza vea|wong|vivanda|makro|mass|tambo|mercado|alquiler|depa|luz del sur|enel|sedapal|calidda|entel|claro|movistar|win|bitel|internet|mantenimiento/.test(s)) return 'GASTOS_FIJOS';
  if (/uber|cabify|indrive|didi|peaje|grifo|primax|repsol|petroperu|gasolina|metropolitano|tren/.test(s)) return 'TRANSPORTE';
  if (/rappi|pedidosya|starbucks|kfc|popeyes|bembos|mcdonald|pizza|polleria|restaurante|cafe|cine|cineplanet|cinemark|netflix|spotify|disney|bar/.test(s)) return 'DIVERSIÓN';
  if (/inkafarma|mifarma|botica|farmacia|clinica|hospital|laboratorio|doctor|salud/.test(s)) return 'SALUD';
  if (/udemy|coursera|platzi|universidad|instituto|senati|curso|colegio|libreria/.test(s)) return 'EDUCACIÓN';
  if (/ahorro|fondo|emergencia/.test(s)) return 'AHORRO';
  return 'GASTOS_PERSONALES';
}

function responder_(obj, callback) {
  const json = JSON.stringify(obj);
  if (callback && /^[a-zA-Z0-9_$.]+$/.test(callback)) {
    return ContentService.createTextOutput(callback + '(' + json + ')')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(json)
    .setMimeType(ContentService.MimeType.JSON);
}

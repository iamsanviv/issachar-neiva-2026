/**
 * Issachar Neiva — Registro de personas nuevas en tiempo real.
 *
 * - Guarda cada registro de la landing en la pestaña "Registros" de la hoja
 *   NUEVOS ISSACHAR NEIVA 2026 (la crea sola con sus encabezados).
 * - Bloquea teléfonos/WhatsApp repetidos y responde de quién es el número.
 * - Entrega la lista a la landing con "consulta en espera": responde apenas
 *   hay un registro nuevo o una edición en la hoja.
 *
 * Instalación: pegar, guardar, ejecutar `instalar` una vez y publicar como
 * Aplicación web (Ejecutar como: Yo · Quién tiene acceso: Cualquier persona).
 */

const SPREADSHEET_ID = '1-DISWt4lpJyvTY0c5RbaztTPk7I75g7fSMSWKq-v2f4';
const HOJA = 'Registros';
const ZONA = 'America/Bogota';
// Noches del evento (fecha de Colombia). Otro día se guarda con el nombre del día.
const NOCHES = { '2026-12-12': 'Sábado', '2026-12-13': 'Domingo' };

const ENCABEZADOS = [
  'Marca temporal', 'Noche', 'Nombre completo', 'Edad', 'Teléfono',
  '¿El teléfono tiene WhatsApp?', 'Número de WhatsApp', '¿Vive en Neiva?',
  'Ciudad de residencia', '¿Quién lo invitó?', '¿Cómo se enteró?'
];

const ESPERA_MAX_MS = 25000;
const REVISION_MS = 1000;

/* ---------------- API ---------------- */

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.accion === 'registrar') return json(registrar(p));

  const since = p.since || '';
  let version = leerVersion();
  if (since && since === version) {
    const fin = Date.now() + ESPERA_MAX_MS;
    while (Date.now() < fin) {
      Utilities.sleep(REVISION_MS);
      version = leerVersion();
      if (version !== since) break;
    }
    if (version === since) return json({ cambio: false, version: version });
  }
  // La versión se lee ANTES que los datos para no perder un cambio simultáneo.
  const registros = leerRegistros();
  return json({ cambio: true, version: version, total: registros.length, registros: registros });
}

/* ---------------- Registrar ---------------- */

function registrar(p) {
  const d = {
    nombre: limpiar(p.nombre),
    edad: limpiar(p.edad),
    telefono: limpiar(p.telefono),
    tieneWhatsapp: limpiar(p.tieneWhatsapp),
    whatsapp: limpiar(p.whatsapp),
    viveNeiva: limpiar(p.viveNeiva),
    ciudad: limpiar(p.ciudad),
    invito: limpiar(p.invito),
    medio: limpiar(p.medio)
  };

  // Validación (la landing ya valida; esto evita datos incompletos por otras vías).
  const edad = Number(d.edad);
  if (d.nombre.length < 3) return { ok: false, error: 'falta el nombre completo' };
  if (!Number.isInteger(edad) || edad < 1 || edad > 120) return { ok: false, error: 'edad inválida' };
  if (d.telefono && ['Sí', 'No'].indexOf(d.tieneWhatsapp) === -1) return { ok: false, error: 'falta indicar si el teléfono tiene WhatsApp' };
  if (['Sí', 'No'].indexOf(d.viveNeiva) === -1) return { ok: false, error: 'falta indicar si vive en Neiva' };
  if (d.viveNeiva === 'No' && d.ciudad.length < 2) return { ok: false, error: 'falta la ciudad de residencia' };
  if (!d.invito && !d.medio) return { ok: false, error: 'falta quién lo invitó o cómo se enteró' };
  if (d.viveNeiva === 'Sí') d.ciudad = 'Neiva';
  if (!d.telefono) { d.tieneWhatsapp = ''; d.whatsapp = ''; }
  if (d.tieneWhatsapp === 'Sí') d.whatsapp = '';

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    // Bloquea números repetidos (teléfono o WhatsApp contra ambos campos).
    const nuevos = [claveTel(d.telefono), claveTel(d.whatsapp)].filter(function (k) { return k.length >= 7; });
    if (nuevos.length) {
      const existentes = leerRegistros();
      for (let i = 0; i < existentes.length; i++) {
        const r = existentes[i];
        const suyos = [claveTel(r.telefono), claveTel(r.whatsapp)];
        if (nuevos.some(function (k) { return suyos.indexOf(k) !== -1; })) return { ok: false, duplicado: r };
      }
    }

    const ahora = new Date();
    const noche = nocheDe(ahora);
    hoja().appendRow([
      ahora, noche, d.nombre, edad, d.telefono, d.tieneWhatsapp, d.whatsapp,
      d.viveNeiva, d.ciudad, d.invito, d.medio
    ]);
    SpreadsheetApp.flush();
    marcarCambio();
    return { ok: true, noche: noche };
  } finally {
    lock.releaseLock();
  }
}

/* ---------------- Lectura ---------------- */

function leerRegistros() {
  const h = SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName(HOJA);
  if (!h || h.getLastRow() < 2) return [];
  return h.getRange(2, 1, h.getLastRow() - 1, ENCABEZADOS.length).getValues()
    .filter(function (r) { return String(r[2]).trim() !== ''; })
    .map(function (r) {
      const marca = r[0] instanceof Date ? r[0] : null;
      const nombre = String(r[2]).trim();
      return {
        id: (marca ? String(marca.getTime()) : String(r[0])) + '|' + nombre,
        t: marca ? marca.toISOString() : String(r[0]),
        noche: String(r[1]).trim(),
        nombre: nombre,
        edad: String(r[3]).trim(),
        telefono: String(r[4]).trim(),
        tieneWhatsapp: String(r[5]).trim(),
        whatsapp: String(r[6]).trim(),
        viveNeiva: String(r[7]).trim(),
        ciudad: String(r[8]).trim(),
        invito: String(r[9]).trim(),
        medio: String(r[10]).trim()
      };
    });
}

/* ---------------- Hoja ---------------- */

function hoja() {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  let h = ss.getSheetByName(HOJA);
  if (!h) {
    const hojas = ss.getSheets();
    // Si la hoja está vacía, reutiliza "Hoja 1" en vez de dejarla sobrando.
    if (hojas.length === 1 && hojas[0].getLastRow() === 0) { h = hojas[0]; h.setName(HOJA); }
    else h = ss.insertSheet(HOJA, hojas.length);
  }
  if (h.getLastRow() === 0) {
    h.appendRow(ENCABEZADOS);
    h.setFrozenRows(1);
    h.getRange(1, 1, 1, ENCABEZADOS.length).setFontWeight('bold');
    h.getRange('A:A').setNumberFormat('dd/mm/yyyy h:mm:ss am/pm');
    h.getRange('E:E').setNumberFormat('@');
    h.getRange('G:G').setNumberFormat('@');
  }
  return h;
}

function nocheDe(fecha) {
  const iso = Utilities.formatDate(fecha, ZONA, 'yyyy-MM-dd');
  if (NOCHES[iso]) return NOCHES[iso];
  const dias = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  const n = Number(Utilities.formatDate(fecha, ZONA, 'u')) % 7; // 1 = lunes … 7 = domingo
  return dias[n] + ' ' + Utilities.formatDate(fecha, ZONA, 'dd/MM');
}

function claveTel(s) {
  let d = String(s || '').replace(/\D/g, '');
  if (d.length === 12 && d.indexOf('57') === 0) d = d.slice(2);
  return d;
}

function limpiar(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }

/* ---------------- Disparadores y versión ---------------- */

// Se ejecuta con cada registro y cuando alguien edita la hoja a mano.
function marcarCambio() {
  const v = String(Date.now());
  PropertiesService.getScriptProperties().setProperty('version', v);
  CacheService.getScriptCache().put('version', v, 21600);
}

// Ejecutar UNA vez: crea la pestaña Registros, pone la hora de Colombia
// y crea los disparadores para detectar ediciones a mano.
function instalar() {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  ss.setSpreadsheetTimeZone(ZONA);
  hoja();
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'marcarCambio') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('marcarCambio').forSpreadsheet(ss).onChange().create();
  ScriptApp.newTrigger('marcarCambio').forSpreadsheet(ss).onEdit().create();
  marcarCambio();
}

function leerVersion() {
  const cache = CacheService.getScriptCache();
  let v = cache.get('version');
  if (v) return v;
  v = PropertiesService.getScriptProperties().getProperty('version') || '0';
  cache.put('version', v, 21600);
  return v;
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

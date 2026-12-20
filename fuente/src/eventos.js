// Citas e informaciones del día: se intercalan con las tareas, pero no se tildan.
// Campos: tipo ('cita' | 'info'), fecha ('AAAA-MM-DD'), inicio ('HH:MM' o null), fin ('HH:MM' o null).
// Lo comparten el tablero de la compu y la vista del celular.

export const esEvento = (t) => t.tipo === 'cita' || t.tipo === 'info';

const aMs = (fecha, hhmm) => new Date(`${fecha}T${hhmm}:00`).getTime();

// Sin hora de fin es un momento puntual: se muestra "ahora" durante 15 minutos y después pasa a lo terminado.
export const MIN_PUNTUAL = 15;
export function finDe(t) {
  if (!t.inicio) return null;
  if (t.fin) return aMs(t.fecha, t.fin);
  return aMs(t.fecha, t.inicio) + MIN_PUNTUAL * 60000;
}

export function duracionTexto(t) {
  if (!t.inicio || !t.fin) return '';
  const min = Math.round((aMs(t.fecha, t.fin) - aMs(t.fecha, t.inicio)) / 60000);
  if (min <= 0) return '';
  const h = Math.floor(min / 60), r = min % 60;
  return h ? (r ? `${h} h ${r} min` : `${h} h`) : `${min} min`;
}

function lapso(ms, corto) {
  const m = Math.max(1, Math.ceil(ms / 60000));
  if (m >= 1440) { const d = Math.floor(m / 1440); return `${d} ${d === 1 ? 'día' : 'días'}`; }
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} h ${r} ${corto ? 'm' : 'min'}` : `${h} h`;
}

// Cuenta regresiva hasta el inicio. Estados: futuro, pronto (última hora en las citas, últimos 30 min en el resto), ahora (en curso), termino.
// Sin hora de inicio (todo el día) no hay cuenta.
export function cuenta(t, ahora = Date.now()) {
  if (!t.inicio || !t.fecha) return null;
  const ini = aMs(t.fecha, t.inicio);
  const fin = finDe(t);
  if (ahora >= fin) return { estado: 'termino', texto: 'terminó', corto: 'terminó' };
  if (ahora >= ini) return { estado: 'ahora', texto: t.fin ? `ahora · quedan ${lapso(fin - ahora)}` : 'ahora', corto: 'ahora' };
  const falta = ini - ahora;
  // Las citas (compromisos con terceros) se resaltan desde una hora antes; el resto, desde 30 minutos.
  const pronto = t.tipo === 'cita' ? falta < 60 * 60000 : falta <= 30 * 60000;
  return { estado: pronto ? 'pronto' : 'futuro', texto: `en ${lapso(falta)}`, corto: lapso(falta, true) };
}

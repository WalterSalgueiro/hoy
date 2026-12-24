// Cronómetro compartido y límites de tiempo por tarea. Lo usan el tablero y el celular.
//
// Estado del cronómetro: { tareaId, inicio, etapaFin, aviso5, avisoFin, seguir, actualizada, origen }
//   tareaId null = parado. etapaFin: hasta cuándo va esta etapa (ms) o null si no tiene tope.
// Límite de una tarea: campo "limite" (minutos por día). "prorroga": día ('AAAA-MM-DD') en que ya se usó el +10′.

export const TOPE = 3 * 60 * 60 * 1000; // un cronómetro olvidado se para a las 3 h o a la medianoche
export function limiteOlvido(c) { const f = new Date(c.inicio); f.setHours(23, 59, 59, 0); return Math.min(c.inicio + TOPE, f.getTime()); }
export const idSesion = (c) => `crono-${c.tareaId}-${c.inicio}`; // el mismo en los dos dispositivos: no se duplica
export const corriendo = (c) => !!(c && c.tareaId);

// Pausas: un tramo retomado dentro de los 10′ sigue siendo uno solo y guarda sus pausas, que no cuentan como trabajado.
export const MARGEN_PAUSA = 10 * 60 * 1000;
// Solo cuenta la parte de la pausa que cae dentro del tramo: sus horas se pueden corregir después.
export function pausasMs(s, desde = 0) {
  const ini = Math.max(s?.inicio ?? 0, desde), fin = s?.fin ?? Infinity;
  return (s?.pausas || []).reduce((a, p) => a + Math.max(0, Math.min(p.fin, fin) - Math.max(p.inicio, ini)), 0);
}
export const pausasDentro = (s) => (s?.pausas || []).filter((p) => Math.min(p.fin, s.fin) > Math.max(p.inicio, s.inicio)).length;
export const durSesion = (s, desde = 0) => Math.max(0, s.fin - Math.max(s.inicio, desde) - pausasMs(s, desde));
export const corridoMs = (c, ahora = Date.now(), desde = 0) => Math.max(0, ahora - Math.max(c.inicio, desde) - pausasMs(c, desde));
// El último tramo de la tarea, si terminó hace menos de 10′ (y hoy): se retoma en vez de abrir uno nuevo.
export function tramoParaSeguir(tareaId, sesiones, ahora = Date.now()) {
  const desde = inicioDia(ahora);
  let ult = null;
  for (const s of sesiones) if (s.tareaId === tareaId && !s.borrada && s.fin <= ahora && s.inicio >= desde && (!ult || s.fin > ult.fin)) ult = s;
  return ult && ahora - ult.fin <= MARGEN_PAUSA ? ult : null;
}
// Sesión a guardar al pausar/parar el cronómetro.
export const sesionDe = (c, fin, origen) => ({ id: idSesion(c), tareaId: c.tareaId, inicio: c.inicio, fin, ...(c.pausas?.length ? { pausas: c.pausas } : {}), hecho: '', proximo: '', origen, actualizada: Date.now() });

// Descartar lo que se inició por error. x: el cronómetro o el tramo que quedó al pausarlo.
// Si venía de retomar un tramo anterior, devuelve ese tramo como estaba antes de retomarlo; si no, null (no queda nada).
export function antesDeRetomar(x, origen) {
  const ult = x.pausas?.[x.pausas.length - 1];
  return ult && ult.inicio > x.inicio ? sesionDe({ ...x, pausas: x.pausas.slice(0, -1) }, ult.inicio, origen) : null;
}

const inicioDia = (ahora = Date.now()) => { const d = new Date(ahora); d.setHours(0, 0, 0, 0); return d.getTime(); };
const hoyIso = (ahora = Date.now()) => { const d = new Date(ahora); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// Minutos trabajados hoy en la tarea (sesiones guardadas + el cronómetro si corre en ella).
export function trabajadoHoy(tareaId, sesiones, c, ahora = Date.now()) {
  const desde = inicioDia(ahora);
  let ms = 0;
  for (const s of sesiones) if (s.tareaId === tareaId && !s.borrada && s.fin >= desde) ms += durSesion(s, desde);
  if (c && c.tareaId === tareaId) ms += corridoMs(c, ahora, desde);
  return ms / 60000;
}
// Minutos que quedan hoy dentro del límite (null si la tarea no tiene límite). Sin contar el cronómetro en marcha.
export function quedaHoy(t, sesiones, ahora = Date.now()) {
  if (!t?.limite) return null;
  return Math.max(0, Math.round(t.limite - trabajadoHoy(t.id, sesiones, null, ahora)));
}
// Fin del bloque horario de hoy de la tarea, si todavía no pasó.
export function finBloque(t, ahora = Date.now()) {
  if (!t?.hora || !t?.horaFin || t.compromiso !== hoyIso(ahora)) return null;
  const [h, m] = t.horaFin.split(':').map(Number);
  const d = new Date(ahora); d.setHours(h, m, 0, 0);
  return d.getTime() > ahora ? d.getTime() : null;
}
// Opciones de "¿Cuánto esta vez?": nunca más que lo que queda.
export function opcionesEtapa(queda) {
  const base = [30, 45, 60].filter((m) => m < queda);
  return { chips: base, todo: queda };
}
// Fin de la etapa al arrancar: el bloque horario (tope: lo que queda) o los minutos elegidos (tope: lo que queda).
// c: el cronómetro que arranca (puede venir de antes: "empecé hace" o un tramo retomado).
export function etapaAlEmpezar(t, sesiones, { minutos = null, c = null, ahora = Date.now() } = {}) {
  const bloque = finBloque(t, ahora);
  if (!t?.limite) return bloque; // sin límite: el bloque (si hay) avisa cuando termina
  const queda = Math.max(0, t.limite - trabajadoHoy(t.id, sesiones, c, ahora));
  const tope = ahora + queda * 60000;
  if (bloque && !minutos) return Math.min(bloque, tope);
  return Math.min(minutos ? ahora + minutos * 60000 : tope, tope);
}
// ¿Qué aviso toca ahora? null | 'aviso5' | 'fin'
export function avisoPendiente(c, ahora = Date.now()) {
  if (!corriendo(c) || !c.etapaFin || c.seguir) return null;
  if (ahora >= c.etapaFin && !c.avisoFin) return 'fin';
  if (ahora >= c.etapaFin - 5 * 60000 && ahora < c.etapaFin && !c.aviso5 && c.etapaFin - c.inicio > 6 * 60000) return 'aviso5';
  return null;
}
export const puedeProrroga = (t, ahora = Date.now()) => t?.prorroga !== hoyIso(ahora);
export const hoy = hoyIso;

// Texto mm:ss de lo que queda de la etapa (o +N′ si se pasó).
export function textoEtapa(c, ahora = Date.now()) {
  if (!corriendo(c) || !c.etapaFin) return null;
  const ms = c.etapaFin - ahora;
  if (ms <= 0) return { pasado: true, texto: `+${Math.max(1, Math.round(-ms / 60000))}′` };
  const s = Math.ceil(ms / 1000);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
  return { pasado: false, texto: h ? `${h}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${m}:${String(ss).padStart(2, '0')}` };
}

// Qué sigue: lo próximo con hora (o atrasado) entre las pendientes de hoy, sin contar la actual.
export function queSigue(pendientes, actualId, ahora = Date.now()) {
  const d = new Date(ahora), min = d.getHours() * 60 + d.getMinutes();
  const aM = (x) => { const [h, m] = x.split(':').map(Number); return h * 60 + m; };
  const otras = pendientes.filter((t) => t.id !== actualId && !t.virtual);
  const conHora = otras.filter((t) => t.hora).sort((a, b) => Math.abs(aM(a.hora) - min) - Math.abs(aM(b.hora) - min));
  return conHora[0] || otras[0] || null;
}

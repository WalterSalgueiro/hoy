// Avisos del celular: qué está por empezar hoy y con cuánta antelación se avisa.
// Vale para todo lo que tiene hora de inicio: citas e informaciones, tareas con reserva y rutinas (también las de solo horario).
import * as A from './agenda.js';
import * as E from './eventos.js';
import * as SS from './siosi.js';

export const TIPOS = [['cita', 'Citas e informaciones'], ['tarea', 'Tareas con horario'], ['rutina', 'Rutinas']];
export const ANTELACIONES = [[-1, 'No avisar'], [0, 'Al empezar'], [5, '5 min antes'], [10, '10 min antes'], [15, '15 min antes'], [30, '30 min antes'], [60, '1 h antes'], [120, '2 h antes']];
export const POR_DEFECTO = { activo: false, cita: 30, tarea: 10, rutina: 10 };
export const GRACIA = 5 * 60000; // con "Al empezar", el aviso vale hasta 5′ después del inicio

const aMs = (iso, hhmm) => new Date(`${iso}T${hhmm}:00`).getTime();

// Todo lo de ese día con hora de inicio que sigue pendiente.
export function conHorario(tareas, iso) {
  const item = (tipo, id, t, ini, fin) => ({ tipo, que: t.tipo === 'info' ? 'info' : tipo, id, titulo: t.titulo, hora: ini, fin: fin || null, ini: aMs(iso, ini), clave: `${id}|${iso}|${ini}` });
  return [
    ...tareas.filter((t) => t.estado === 'activa' && E.esEvento(t) && t.fecha === iso && t.inicio).map((t) => item('cita', t.id, t, t.inicio, t.fin)),
    ...tareas.filter((t) => t.estado === 'activa' && !E.esEvento(t) && t.compromiso === iso && t.hora).map((t) => item('tarea', t.id, t, t.hora, t.horaFin)),
    ...A.ocurrencias(tareas, iso).filter((o) => o.hora && !o.hecha).map((o) => ({ ...item('rutina', o.id, o, o.hora, o.horaFin), pasos: o.pasos?.map((p) => p.id) })),
  ].sort((a, b) => a.ini - b.ini);
}

const isoDe = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// Lo que hay que avisar ahora, incluido lo que empieza pasada la medianoche. `avisados`: claves que ya sonaron.
// "corre": la tarea que se está cronometrando; si es la "Sí o sí hoy", no hace falta recordarla.
export function pendientes(tareas, config, avisados, ahora = Date.now(), corre = null) {
  if (!config.activo) return [];
  return [...sinHacer(tareas, isoDe(ahora), corre).filter((x) => !avisados.includes(x.clave) && ahora >= x.ini && ahora < x.ini + GRACIA), ...[isoDe(ahora), isoDe(ahora + 864e5)].flatMap((iso) => conHorario(tareas, iso)).filter((x) => {
    const min = config[x.tipo];
    if (min < 0 || avisados.includes(x.clave)) return false;
    return ahora >= x.ini - min * 60000 && ahora < x.ini + (min ? 0 : GRACIA);
  })];
}
// A las 18:00, la "Sí o sí hoy" que sigue sin hacer.
function sinHacer(tareas, iso, corre) {
  const { uno } = SS.lugares(tareas, iso);
  return uno && uno.id !== corre ? [{ tipo: 'siosi', id: uno.id, titulo: uno.titulo, hora: SS.HORA_AVISO, ini: aMs(iso, SS.HORA_AVISO), clave: `siosi|${iso}|${uno.id}` }] : [];
}

// Lo que el cronómetro en marcha está por pisar, desde su aviso previo ('previa') y al empezar ('inicio').
// corre: { id, inicio, fin (ms, o null si no tiene hora de fin), sigue (ya pasó su hora de fin) }.
// Sin antelación, solo al empezar.
export function pisados(tareas, config, corre, ahora = Date.now()) {
  return conHorario(tareas, isoDe(ahora)).flatMap((x) => {
    if (x.id === corre.id || x.pasos?.includes(corre.id) || x.ini <= corre.inicio || ahora >= x.ini + GRACIA) return [];
    if (!corre.sigue && corre.fin && corre.fin <= x.ini) return [];
    if (ahora >= x.ini) return [{ ...x, etapa: 'inicio' }];
    const min = config.activo ? config[x.tipo] : -1;
    return min > 0 && ahora >= x.ini - min * 60000 ? [{ ...x, etapa: 'previa' }] : [];
  });
}
export function textoPisado(x, ahora = Date.now()) {
  const falta = Math.ceil((x.ini - ahora) / 60000);
  return falta > 0 ? `En ${A.minCorto(falta)} empieza ${x.titulo}` : `Ahora empieza ${x.titulo}`;
}

const NOMBRE = { cita: 'Cita', info: 'Información', tarea: 'Tarea', rutina: 'Rutina' };
export function texto(x, ahora = Date.now()) {
  if (x.tipo === 'siosi') return { titulo: `Sí o sí hoy: ${x.titulo}`, cuerpo: 'Todavía está sin hacer' };
  const falta = Math.ceil((x.ini - ahora) / 60000);
  return {
    titulo: `${NOMBRE[x.que || x.tipo]}: ${x.titulo}`,
    cuerpo: `${falta > 0 ? `Empieza en ${A.minCorto(falta)}` : 'Empieza ahora'} · ${x.hora}${x.fin ? `–${x.fin}` : ''}`,
  };
}
export const resumen = (c) => {
  if (!c.activo) return 'Avisos antes de empezar: desactivados';
  const xs = TIPOS.map(([t]) => c[t]);
  return xs.every((x) => x === xs[0]) ? `Avisos: ${ANTELACIONES.find(([m]) => m === xs[0])?.[1].toLowerCase()}` : 'Avisos antes de empezar: activados';
};

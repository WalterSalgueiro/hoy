// Papelera: lo descartado o eliminado, con su lugar de origen, para recuperarlo o borrarlo del todo.
// Lo comparten el tablero de la compu y la vista del celular.
//
// Al descartar se anota "estadoPrevio" y "descartadaA" (el mismo instante para todo lo que se fue junto: un objetivo y lo de adentro).
// "convertida" (idea pasada a frecuente) y "anulada" (creación deshecha) no se muestran en la Papelera.
// Eliminar definitivamente deja una lápida: el registro vacío con estado 'eliminada'. Sin ella, otro dispositivo
// que todavía tenga la tarea la volvería a subir.
import { esEvento } from './eventos.js';

const SUELTAS = 'sueltas';
export const DIAS_RECIENTES = 30;
export const fuera = (t) => t.estado === 'descartada' || t.estado === 'eliminada';
export const nombre = (t) => (t.estado === 'eliminada' ? 'Tarea eliminada' : t.titulo);

// Campos a guardar al descartar. "extra": { convertida: true } o { anulada: true }.
export const alDescartar = (t, ahora = Date.now(), extra = {}) => ({
  estado: 'descartada',
  estadoPrevio: t.estado === 'descartada' ? t.estadoPrevio : t.estado,
  descartadaA: ahora,
  convertida: undefined,
  anulada: undefined,
  ...extra,
});

const normal = (x) => (x || '').trim().toLowerCase();
const cuando = (t) => t.descartadaA || t.actualizada || 0;

// Lo descartado antes de que existiera "estadoPrevio" se deduce de lo que quedó en el registro.
export function estadoAntes(t) {
  if (t.estadoPrevio) return t.estadoPrevio;
  if (esEvento(t)) return 'activa';
  if (t.regla) return 'rutina';
  if (t.items) return 'lista';
  if (t.usos !== undefined && !t.completada) return 'frecuente';
  if (t.completada) return 'completada';
  return !t.padreId && !t.objetivo ? 'sin_clasificar' : 'activa';
}

const juntas = (a, b) => (a.descartadaA && b.descartadaA ? a.descartadaA === b.descartadaA : !a.descartadaA && !b.descartadaA && Math.abs((a.actualizada || 0) - (b.actualizada || 0)) < 5000);

function lugar(t, porId) {
  const partes = [];
  let p = t.padreId ? porId.get(t.padreId) : null;
  while (p) {
    if (p.estado === 'eliminada') { partes.unshift('un objetivo eliminado'); break; }
    if (!p.sistema) partes.unshift(p.titulo);
    p = p.padreId ? porId.get(p.padreId) : null;
  }
  return partes.join(' › ');
}

function tipo(t, estado, conAdentro) {
  if (t.tipo === 'cita') return 'cita';
  if (t.tipo === 'info') return 'información';
  if (estado === 'lista') return 'lista';
  if (estado === 'rutina') return t.esGrupo ? 'grupo de rutinas' : 'rutina';
  if (estado === 'frecuente') return 'frecuente';
  if (estado === 'posible') return 'posible';
  if (estado === 'sin_clasificar' || estado === 'algun_dia') return 'idea';
  if (t.ambito) return 'ámbito';
  if (t.objetivo || conAdentro) return 'objetivo';
  return estado === 'completada' ? 'tarea hecha' : 'tarea';
}

// Filas de la Papelera, de lo más nuevo a lo más viejo. Lo que se fue junto con su objetivo va dentro de esa fila.
// Cada fila: { t, adentro: [tareas], que, de, cuando, reciente }.
export function filas(tareas, ahora = Date.now()) {
  const porId = new Map(tareas.map((t) => [t.id, t]));
  const nuevas = new Map(); // frecuentes por título, para reconocer ideas convertidas antes de la marca "convertida"
  for (const t of tareas) if (t.usos !== undefined && t.titulo) nuevas.set(normal(t.titulo), [...(nuevas.get(normal(t.titulo)) || []), t.creada || 0]);
  const convertida = (t) => t.convertida || (!t.descartadaA && t.usos === undefined && !t.padreId && (nuevas.get(normal(t.titulo)) || []).some((c) => Math.abs(c - (t.actualizada || 0)) < 5000));
  const todas = tareas.filter((t) => t.estado === 'descartada' && !t.sistema && !t.anulada && !convertida(t));
  const ids = new Set(todas.map((t) => t.id));
  const hijas = new Map();
  const raices = [];
  for (const t of todas) {
    const p = t.padreId && ids.has(t.padreId) ? porId.get(t.padreId) : null;
    if (p && juntas(t, p)) hijas.set(p.id, [...(hijas.get(p.id) || []), t]);
    else raices.push(t);
  }
  return raices.map((t) => {
    const adentro = [];
    const pila = [...(hijas.get(t.id) || [])];
    while (pila.length) { const x = pila.pop(); adentro.push(x); pila.push(...(hijas.get(x.id) || [])); }
    const estado = estadoAntes(t);
    const camino = lugar(t, porId);
    const fecha = esEvento(t) && t.fecha ? `${t.fecha.slice(8)}/${t.fecha.slice(5, 7)}${t.inicio ? ` ${t.inicio}` : ''}` : '';
    const que = tipo(t, estado, adentro.length > 0);
    const de = fecha || camino || (['tarea', 'tarea hecha', 'rutina', 'frecuente', 'posible'].includes(que) ? 'Sin ámbito' : '');
    return { t, adentro, que, de, cuando: cuando(t), reciente: ahora - cuando(t) < DIAS_RECIENTES * 864e5 };
  }).sort((a, b) => b.cuando - a.cuando);
}
export const textoFila = (f) => [f.que, f.de, f.adentro.length ? `${f.adentro.length} adentro` : ''].filter(Boolean).join(' · ');
export const cantidad = (fs) => fs.reduce((n, f) => n + 1 + f.adentro.length, 0);
export const fila = (tareas, id) => filas(tareas).find((f) => f.t.id === id) || null;

// Recuperar: { cambios: [{ id, ...campos }], texto }. Vuelve a su lugar; si ese lugar ya no existe, a A clasificar.
export function alRecuperar(f, tareas) {
  const porId = new Map(tareas.map((t) => [t.id, t]));
  const limpio = { estadoPrevio: undefined, descartadaA: undefined };
  const { t } = f;
  const estado = estadoAntes(t);
  let hay = true;
  for (let id = t.padreId, primero = true; id && id !== SUELTAS; primero = false) {
    const p = porId.get(id);
    if (!p || (p.estado !== 'activa' && !(p.estado === 'completada' && (estado === 'completada' || !primero)))) { hay = false; break; }
    id = p.padreId;
  }
  const cambios = f.adentro.map((x) => ({ id: x.id, ...limpio, estado: estadoAntes(x) }));
  const raiz = { id: t.id, ...limpio, estado };
  cambios.push(raiz);
  let texto;
  if (hay) {
    const donde = lugar(t, porId);
    texto = estado === 'lista' ? 'Lista recuperada' : estado === 'sin_clasificar' ? 'Volvió a A clasificar' : estado === 'algun_dia' ? 'Volvió a Algún día ☁' : estado === 'frecuente' ? 'Volvió al banco de frecuentes ★' : `Recuperada${donde ? `: volvió a ${donde}` : ''}`;
  } else if (t.objetivo || f.adentro.length) { raiz.padreId = null; texto = 'Recuperado, en el primer nivel: el objetivo donde estaba ya no existe'; }
  else if (estado === 'completada' || estado === 'frecuente') { raiz.padreId = SUELTAS; texto = 'Recuperada en Sin ámbito: el objetivo donde estaba ya no existe'; }
  else { Object.assign(raiz, { estado: 'sin_clasificar', padreId: null, compromiso: null, hora: null, horaFin: null }); texto = 'Está en A clasificar: el lugar donde estaba ya no existe'; }
  return { cambios, texto };
}

// Eliminar definitivamente: { lapidas, mudadas }. Las lápidas reemplazan al registro entero; "mudadas" son tareas
// vivas que colgaban de algo eliminado (agregadas en otro dispositivo): quedan en Sin ámbito, o en el primer nivel si son objetivos.
export function alEliminar(fs, tareas, ahora = Date.now()) {
  const borrar = new Map(fs.flatMap((f) => [f.t, ...f.adentro]).map((t) => [t.id, t]));
  const lapidas = [...borrar.values()].map((t) => ({ id: t.id, titulo: '', notas: '', estado: 'eliminada', padreId: t.padreId ?? null, creada: t.creada || 0, completada: null, actualizada: Math.max(ahora, (t.actualizada || 0) + 1) }));
  const mudadas = tareas.filter((t) => t.padreId && borrar.has(t.padreId) && !fuera(t)).map((t) => ({ id: t.id, padreId: t.objetivo ? null : SUELTAS }));
  return { lapidas, mudadas };
}

export function preguntaEliminar(f) {
  if (f.t.items) return { titulo: `¿Eliminar la lista “${f.t.titulo}” para siempre?`, texto: 'Se borra en todos tus dispositivos. No se puede deshacer. En las tareas queda lo que ya habías tildado.', boton: 'Eliminar' };
  const n = f.adentro.length;
  return { titulo: `¿Eliminar “${f.t.titulo}” para siempre?`, texto: `${n ? `Incluye ${n === 1 ? 'lo que tiene' : `las ${n} cosas que tiene`} adentro. ` : ''}Se borran las notas y las imágenes, en todos tus dispositivos. No se puede deshacer. El tiempo trabajado se conserva como “Tarea eliminada”.`, boton: 'Eliminar' };
}
export function preguntaVaciar(fs) {
  const n = cantidad(fs), viejas = cantidad(fs.filter((f) => !f.reciente));
  return { titulo: `¿Vaciar la Papelera? ${n === 1 ? 'Es 1 elemento' : `Son ${n} elementos`} en total`, texto: `${viejas ? `Incluye ${viejas} de hace más de ${DIAS_RECIENTES} días. ` : ''}Se borran las notas y las imágenes, en todos tus dispositivos. No se puede deshacer. El tiempo trabajado se conserva como “Tarea eliminada”.`, boton: n === 1 ? 'Eliminar 1' : `Eliminar los ${n}` };
}

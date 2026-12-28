// Objetivos en foco: cuáles corren riesgo de atrasarse. Solo reglas, sin pantalla.
// De cada objetivo: tipoObj 'resultado' | 'mantenimiento', hasta 'AAAA-MM-DD' (fecha límite) y atraso 0 nada grave | 1 complica | 2 es grave.
import * as L from './logic.js';

export const ATRASO = ['nada grave', 'complica', 'es grave'];
export const NIVEL = ['En riesgo', 'Atención', 'En camino'];
export const QUIETO = 14; // días sin completar nada
export const MARGEN = 14, MARGEN_GRAVE = 30; // días antes de la fecha en que ya tiene que haber algo planificado

export const PONER_DIA = 7, PONER_DIA_GRAVE = 14; // desde cuántos días antes todas las tareas tienen que tener día

const entre = (a, b) => Math.round((new Date(`${b}T12:00`) - new Date(`${a}T12:00`)) / L.DIA);
const isoDe = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const dias = (n) => `${n} ${n === 1 ? 'día' : 'días'}`;

// Lo que le falta día cerca de la fecha: las que no tienen y las que quedaron de un día que ya pasó.
const sinPlan = (sinDia, atrasadas) => {
  const n = (x, una, varias) => (x === 1 ? `1 ${una}` : `${x} ${varias}`), total = sinDia || atrasadas;
  const partes = [sinDia && `${n(sinDia, 'tarea', 'tareas')} sin día`, atrasadas && (sinDia ? n(atrasadas, 'atrasada', 'atrasadas') : n(atrasadas, 'tarea atrasada', 'tareas atrasadas'))].filter(Boolean);
  return `${total === 1 && partes.length === 1 ? 'Queda' : 'Quedan'} ${partes.join(' y ')}`;
};

// hasta: fecha límite · dia: para cuándo está planificado lo próximo (o nada) · movido: el último día en que se completó algo.
// sinDia, atrasadas: cuántas de las que quedan no tienen día, o tienen uno que ya pasó.
// ponerDia: hay que señalar las tareas sin día, porque la fecha está cerca o ya no alcanza.
export function juicio({ hasta, atraso = 0, dia = null, hayPaso = true, movido = null, sinDia = 0, atrasadas = 0 }, hoy) {
  const faltan = entre(hoy, hasta), quieto = movido ? entre(movido, hoy) : 0;
  const plan = dia && dia >= hoy ? dia : null;
  const nada = hayPaso ? 'no hay nada planificado' : 'no tiene ninguna tarea cargada';
  const res = (nivel, porque, ponerDia = nivel === 0) => ({ nivel, porque, faltan, ponerDia });
  if (faltan < 0) return res(0, `La fecha pasó hace ${dias(-faltan)}`);
  if (plan && plan > hasta) return res(0, 'Lo próximo quedó para después de la fecha');
  if (!plan && faltan <= (atraso === 2 ? MARGEN_GRAVE : MARGEN)) return res(0, `Falta poco y ${nada}`);
  if (!plan) return res(1, `Hay tiempo, pero ${nada}`);
  if (sinDia + atrasadas && faltan <= (atraso === 2 ? PONER_DIA_GRAVE : PONER_DIA)) return res(1, sinPlan(sinDia, atrasadas), true);
  if (quieto > QUIETO) return res(1, `Hace ${dias(quieto)} que no se completa nada`);
  return res(2, 'Lo próximo ya tiene día');
}

// El tipo elegido; si todavía no se eligió, se deduce. Null: sin definir, no dice si se logra o se sostiene.
export function tipoDe(o, idx) {
  if (o.tipoObj) return o.tipoObj;
  if (o.resultado || o.hasta) return 'resultado';
  return (idx.hijas.get(o.id) || []).some((h) => h.estado === 'rutina') ? 'mantenimiento' : null;
}

// esObj(t): si una tarea es un objetivo · esEvento(t) · orden(lista): el orden manual · espera(t): las que faltan antes.
// Cada objetivo va a una sola lista: foco (con fecha), sinFecha, mantenimiento o sinDefinir.
export function repartir(tareas, idx, hoy, { esObj, esEvento, orden, espera = () => [] }) {
  const foco = [], sinFecha = [], mantenimiento = [], sinDefinir = [];
  for (const o of tareas) {
    if (o.estado !== 'activa' || o.ambito || o.sistema || esEvento(o) || !esObj(o)) continue;
    if (L.ancestros(o, idx).some((a) => a.estado !== 'activa')) continue;
    const ds = L.descendientes(o, idx), tipo = tipoDe(o, idx);
    if (tipo === 'mantenimiento') { mantenimiento.push({ o }); continue; }
    if (!tipo) { sinDefinir.push({ o }); continue; }
    if (!o.hasta) { sinFecha.push({ o }); continue; }
    const pasos = ds.filter((d) => d.estado === 'activa' && !esObj(d) && !esEvento(d));
    const libres = pasos.filter((d) => !espera(d).length); // la que espera a otra nunca es lo próximo
    const conDia = libres.filter((d) => d.compromiso >= hoy).sort((a, b) => a.compromiso.localeCompare(b.compromiso) || (a.hora || '99').localeCompare(b.hora || '99'));
    const paso = conDia[0] || orden(libres)[0] || null;
    const ultima = Math.max(o.creada || 0, ...ds.map((d) => (d.estado === 'completada' && d.completada) || 0));
    foco.push({
      o, paso, dia: conDia[0]?.compromiso || null, quedan: pasos.length,
      ...juicio({
        hasta: o.hasta, atraso: o.atraso || 0, dia: conDia[0]?.compromiso, hayPaso: !!paso, movido: ultima ? isoDe(ultima) : null,
        sinDia: pasos.filter((d) => !d.compromiso).length, atrasadas: pasos.filter((d) => d.compromiso && d.compromiso < hoy).length,
      }, hoy),
    });
  }
  foco.sort((a, b) => a.nivel - b.nivel || (b.o.atraso || 0) - (a.o.atraso || 0) || a.o.hasta.localeCompare(b.o.hasta));
  return { foco, sinFecha, mantenimiento, sinDefinir };
}

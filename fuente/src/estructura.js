// Estructura fija: ámbito → objetivo → tarea. Dentro de un objetivo no hay subobjetivos: hay títulos, que solo separan tareas.
// Los títulos se guardan en el objetivo ("titulos": [{ id, nombre }]) y cada tarea dice bajo cuál va ("tituloId"); así, para el resto
// de la aplicación, la tarea sigue estando directamente en su objetivo.
import * as L from './logic.js';

export const titulosDe = (o) => o?.titulos || [];
// El título de una tarea, si todavía existe en su objetivo.
export const tituloDe = (t, o) => (titulosDe(o).some((x) => x.id === t.tituloId) ? t.tituloId : null);
// "Muebles:" → "Muebles". Null si el texto no es un título.
export const leerTitulo = (texto) => texto.trim().match(/^(.*\S)\s*:$/)?.[1] || null;
// Primero las tareas sin título; después, las de cada título en su orden.
export function porTitulo(tareas, o) {
  const grupos = [{ id: null, nombre: '', tareas: [] }, ...titulosDe(o).map((x) => ({ ...x, tareas: [] }))];
  for (const t of tareas) grupos.find((g) => g.id === tituloDe(t, o)).tareas.push(t);
  return grupos;
}
// Un objetivo va directamente en un ámbito, o en ninguno.
export const recibeObjetivos = (destino) => !destino || !!destino.ambito;

// ---------- Conversión de los subobjetivos ----------
const vive = (t) => t.estado === 'activa' || t.estado === 'completada';
const contiene = (o) => o && !o.ambito && !o.sistema && o.estado === 'activa';

// Los subobjetivos que hay, de arriba hacia abajo, y en qué se convertiría cada uno.
export function anidados(tareas, idx, esObj) {
  const res = [];
  const bajar = (o) => {
    for (const x of idx.hijas.get(o.id) || []) {
      if (!vive(x) || x.ambito || !esObj(x)) continue;
      const hijas = idx.hijas.get(x.id) || [];
      const rutinas = hijas.filter((h) => h.estado === 'rutina').length;
      const porque = x.estado === 'completada' ? 'ya está logrado' : x.resultado ? 'tiene un resultado propio' : x.hasta ? 'tiene fecha propia' : x.tipoObj === 'mantenimiento' || rutinas ? 'se sostiene con rutinas' : x.carpeta ? 'tiene su carpeta de Drive' : x.notas?.trim() ? 'tiene notas' : null;
      res.push({ id: x.id, titulo: x.titulo, en: o.titulo, logrado: x.estado === 'completada', destino: porque ? 'objetivo' : 'titulo', porque: porque || 'solo agrupa tareas', tareas: hijas.filter((h) => h.estado === 'activa' && !esObj(h)).length, ambito: ambitoDe(x, idx)?.titulo || null });
      bajar(x);
    }
  };
  tareas.filter((o) => contiene(o) && esObj(o) && !contiene(idx.porId.get(o.padreId))).forEach(bajar);
  return res;
}
export const ambitoDe = (t, idx) => L.ancestros(t, idx).filter((a) => a.ambito).pop() || null;

// Los cambios a guardar: [{ id, ...campos }]. elegidos: Map id → 'objetivo' | 'titulo'. fuera: los que dejan de existir como objetivo.
export function convertir(tareas, idx, esObj, elegidos) {
  const cambios = new Map(), titulos = new Map(), fuera = [];
  const poner = (id, c) => cambios.set(id, { ...cambios.get(id), ...c });
  for (const { id, logrado } of anidados(tareas, idx, esObj)) {
    const x = idx.porId.get(id);
    if (logrado || elegidos.get(id) !== 'titulo') { poner(id, { objetivo: true, padreId: ambitoDe(x, idx)?.id || null, fijado: false, orden: null }); continue; }
    // El objetivo que se queda con sus tareas: el primero hacia arriba que sigue siendo objetivo.
    let dueno = idx.porId.get(x.padreId);
    while (fuera.includes(dueno.id)) dueno = idx.porId.get(dueno.padreId);
    if (!titulos.has(dueno.id)) titulos.set(dueno.id, [...titulosDe(dueno)]);
    titulos.get(dueno.id).push({ id, nombre: x.titulo });
    fuera.push(id);
    for (const h of idx.hijas.get(id) || []) if (!['descartada', 'eliminada'].includes(h.estado) && !(vive(h) && esObj(h))) poner(h.id, { padreId: dueno.id, tituloId: id });
  }
  for (const [id, ts] of titulos) poner(id, { titulos: ts });
  return { cambios: [...cambios].map(([id, c]) => ({ id, ...c })), fuera };
}

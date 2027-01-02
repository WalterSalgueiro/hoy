// Capa de almacenamiento. La interfaz solo usa estas funciones:
// si más adelante los datos pasan a un servidor, se cambia solo este archivo.
import Dexie from 'dexie';
import { MODO_PRUEBA } from './prueba.js';
import * as P from './papelera.js';
import { conLugar } from './agenda.js';

function esquema(base) {
  base.version(1).stores({
    // estado: 'sin_clasificar' | 'activa' | 'completada' | 'descartada' | 'eliminada' (ver papelera.js)
    tareas: 'id, padreId, estado, creada',
    sesiones: 'id, tareaId, inicio',
    costosFijos: 'id',
    ajustes: 'clave',
  });
  // Versión 2: imágenes adjuntas a las tareas (solo en este navegador).
  base.version(2).stores({
    tareas: 'id, padreId, estado, creada',
    sesiones: 'id, tareaId, inicio',
    costosFijos: 'id',
    ajustes: 'clave',
    imagenes: 'id, tareaId, creada',
  });
  return base;
}

// En modo prueba se trabaja sobre una copia aparte, para no mezclar fechas falsas con los datos reales.
export const db = esquema(new Dexie(MODO_PRUEBA ? 'app-tareas-prueba' : 'app-tareas'));

// Copia los datos reales a la base de prueba (la primera vez, o cuando se pide).
export async function prepararPrueba(forzar = false) {
  if (!MODO_PRUEBA) return;
  if (!forzar && (await db.tareas.count())) return;
  const real = esquema(new Dexie('app-tareas'));
  const tablas = ['tareas', 'sesiones', 'costosFijos', 'ajustes', 'imagenes'];
  const copia = {};
  for (const t of tablas) copia[t] = await real.table(t).toArray();
  real.close();
  await db.transaction('rw', tablas, async () => {
    for (const t of tablas) { await db.table(t).clear(); await db.table(t).bulkPut(copia[t]); }
  });
}

export const nuevoId = () =>
  (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

// ---------- Tareas ----------

export async function capturar(titulo) {
  const tarea = {
    id: nuevoId(),
    titulo: titulo.trim(),
    padreId: null,
    estado: 'sin_clasificar',
    proposito: null, // logro, mantenimiento, exploracion, habito, prevencion, reactiva, espera, decision, disfrute
    impulso: null, // 'con' | 'sin'
    disparador: null, // fecha, tiempo, estado, evento, ritmo
    desde: null, // 'AAAA-MM-DD'
    hasta: null,
    consecuencia: null, // 'gradual' | 'abrupta'
    divisible: null, // true | false
    minutos: null, // estimación, solo para indivisibles
    importancia: null, // 1 baja, 2 media, 3 alta
    notas: '',
    creada: Date.now(),
    actualizada: Date.now(),
    completada: null,
  };
  await db.tareas.add(tarea);
  return tarea;
}

export async function crearHija(padreId, titulo) {
  const padre = await db.tareas.get(padreId);
  const tarea = await capturar(titulo);
  const cambios = {
    padreId,
    estado: 'activa',
    proposito: padre?.proposito ?? 'logro',
    impulso: 'sin',
    divisible: true,
  };
  await db.tareas.update(tarea.id, cambios);
  return { ...tarea, ...cambios };
}

// Un objetivo es una tarea pensada para contener otras.
export async function crearObjetivo(titulo, orden = null) {
  const tarea = await capturar(titulo);
  const cambios = {
    estado: 'activa',
    objetivo: true,
    orden,
    proposito: 'logro',
    impulso: 'sin',
    consecuencia: 'gradual',
    divisible: true,
    importancia: 2,
  };
  await db.tareas.update(tarea.id, cambios);
  return { ...tarea, ...cambios };
}

// Guarda el orden manual: la posición de cada id en la lista.
export function guardarOrden(ids, campo = 'orden') {
  const ahora = Date.now();
  return db.transaction('rw', db.tareas, () => Promise.all(ids.map((id, i) => db.tareas.update(id, { [campo]: i, actualizada: ahora }))));
}

// Lugar en Hoy de lo que no tiene hora: [{ id, ordenHoy, trasHora? }].
export function guardarLugares(lugares) {
  const ahora = Date.now();
  return db.transaction('rw', db.tareas, () => Promise.all(lugares.map(({ id, ...c }) => db.tareas.update(id, { ...c, actualizada: ahora }))));
}

// Guarda un registro ya armado (una lista).
export const crearRegistro = (r) => db.tareas.add(r);

// Eliminar = descartar: va a la Papelera (se puede deshacer o recuperar). extra: ver alDescartar.
export function descartarVarias(ids, extra) {
  const ahora = Date.now();
  return db.transaction('rw', db.tareas, async () => {
    for (const t of await db.tareas.bulkGet(ids)) if (t) await db.tareas.update(t.id, { ...P.alDescartar(t, ahora, extra), actualizada: ahora });
  });
}

// Aplica varios cambios juntos: [{ id, ...campos }].
export function guardarVarias(lista) {
  const ahora = Date.now();
  return db.transaction('rw', db.tareas, () => Promise.all(lista.map(({ id, ...c }) => db.tareas.update(id, { ...c, actualizada: ahora }))));
}

// Eliminar definitivamente (filas de la Papelera): se vacía el registro y se borran sus imágenes. Los tramos de tiempo quedan.
export async function eliminarDefinitivo(filas) {
  const ahora = Date.now();
  const { lapidas, mudadas } = P.alEliminar(filas, await db.tareas.toArray(), ahora);
  const ids = lapidas.map((t) => t.id);
  await db.transaction('rw', db.tareas, db.sesiones, db.imagenes, async () => {
    await db.tareas.bulkPut(lapidas);
    for (const { id, ...c } of mudadas) await db.tareas.update(id, { ...c, actualizada: ahora });
    await db.imagenes.where('tareaId').anyOf(ids).modify((r) => { r.borrada = true; r.nombre = ''; r.actualizada = ahora; delete r.blob; });
    await db.sesiones.where('tareaId').anyOf(ids).filter((x) => x.hecho || x.proximo).modify({ hecho: '', proximo: '', actualizada: ahora });
  });
}

export function restaurarEstados(lista) {
  return db.transaction('rw', db.tareas, () => Promise.all(lista.map(({ id, estado }) => db.tareas.update(id, { estado }))));
}

// Foto completa de las tareas, para deshacer.
export const foto = () => db.tareas.toArray();

// Al deshacer, lo restaurado se marca como recién modificado (para que la sincronización lo respete) y
// lo creado después de la foto se descarta en lugar de borrarse (para que no reaparezca desde Drive).
export async function restaurarFoto(lista) {
  const ahora = Date.now();
  const actuales = new Map((await db.tareas.toArray()).map((t) => [t.id, t]));
  const enFoto = new Set(lista.map((t) => t.id));
  const salida = lista.map((t) => {
    const a = actuales.get(t.id);
    if (a?.estado === 'eliminada') return a; // lo eliminado definitivamente no vuelve
    return !a || JSON.stringify(a) !== JSON.stringify(t) ? { ...t, actualizada: ahora } : t;
  });
  for (const [id, a] of actuales) if (!enFoto.has(id)) salida.push(P.fuera(a) ? a : { ...a, ...P.alDescartar(a, ahora, { anulada: true }), actualizada: ahora });
  await db.transaction('rw', db.tareas, async () => {
    await db.tareas.clear();
    await db.tareas.bulkAdd(salida);
  });
}

// Reemplaza tareas y sesiones con lo que resultó de sincronizar.
export function reemplazar(tareas, sesiones) {
  return db.transaction('rw', db.tareas, db.sesiones, async () => {
    await db.tareas.bulkPut(tareas);
    await db.sesiones.bulkPut(sesiones);
  });
}

// "Tareas sueltas": objetivo fijo del sistema para las tareas que no pertenecen a ningún otro.
export const SUELTAS = 'sueltas';

export async function asegurarSueltas() {
  if (!(await db.tareas.get(SUELTAS))) {
    await db.tareas.add({
      id: SUELTAS, titulo: 'Tareas sueltas', padreId: null, estado: 'activa', objetivo: true, sistema: true,
      proposito: 'logro', notas: '', creada: 0, actualizada: Date.now(), completada: null,
    });
  }
  // Las tareas activas sin objetivo (y sin tareas adentro) pasan a Tareas sueltas.
  const todas = await db.tareas.toArray();
  const conHijas = new Set(todas.filter((t) => t.padreId && !P.fuera(t)).map((t) => t.padreId));
  const huerfanas = todas.filter((t) => !t.padreId && t.estado === 'activa' && !t.objetivo && !t.sistema && t.tipo !== 'cita' && t.tipo !== 'info' && !conHijas.has(t.id));
  if (huerfanas.length) await Promise.all(huerfanas.map((t) => db.tareas.update(t.id, { padreId: SUELTAS, actualizada: Date.now() })));
}

// ---------- Imágenes ----------

// Las fotos muy grandes se achican (lado mayor 2000 px) para no llenar el almacenamiento del navegador.
async function achicar(archivo) {
  try {
    if (archivo.type === 'image/gif' || archivo.type === 'image/svg+xml') return archivo;
    const bmp = await createImageBitmap(archivo);
    const escala = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    if (escala === 1 && archivo.size < 1.5e6) return archivo;
    const lienzo = new OffscreenCanvas(Math.round(bmp.width * escala), Math.round(bmp.height * escala));
    lienzo.getContext('2d').drawImage(bmp, 0, 0, lienzo.width, lienzo.height);
    return await lienzo.convertToBlob({ type: 'image/jpeg', quality: 0.86 });
  } catch {
    return archivo;
  }
}

// Cada registro: { id, tareaId, nombre, creada, actualizada, borrada?, driveId?, blob? }.
// "borrada" queda como marca para que el borrado llegue a Drive y a los otros dispositivos.
// El blob puede faltar si la imagen se agregó en otro navegador: se baja de Drive al verla.
export async function agregarImagenes(tareaId, archivos) {
  const ahora = Date.now();
  const registros = [];
  for (const [i, f] of archivos.entries()) {
    registros.push({ id: nuevoId(), tareaId, blob: await achicar(f), nombre: f.name, creada: ahora + i, actualizada: ahora });
  }
  await db.imagenes.bulkAdd(registros);
  return registros.map((r) => r.id);
}

export const imagenesDe = async (tareaId) =>
  (await db.imagenes.where('tareaId').equals(tareaId).sortBy('creada')).filter((r) => !r.borrada);

export async function conteoImagenes() {
  const conteo = {};
  await db.imagenes.each((r) => { if (!r.borrada) conteo[r.tareaId] = (conteo[r.tareaId] || 0) + 1; });
  return conteo;
}

export const borrarImagen = (id) => borrarImagenes([id]);
export async function borrarImagenes(ids) {
  const ahora = Date.now();
  await db.imagenes.where('id').anyOf(ids).modify({ borrada: true, actualizada: ahora });
}
export const restaurarImagenes = (ids) =>
  db.imagenes.where('id').anyOf(ids).modify({ borrada: false, actualizada: Date.now() });

export const guardarBlob = (id, blob) => db.imagenes.update(id, { blob });
export const cambiarImagen = (id, cambios) => db.imagenes.update(id, cambios);
export const todasLasImagenes = () => db.imagenes.toArray();

// Lista sin los archivos, para el JSON de Drive.
export const metaImagenes = async () => (await db.imagenes.toArray()).map(({ blob, ...m }) => m);

// Guarda la lista unida con Drive, conservando los archivos que ya están en este navegador.
export async function fusionarImagenes(lista) {
  await db.transaction('rw', db.imagenes, async () => {
    for (const m of lista) {
      const previo = await db.imagenes.get(m.id);
      await db.imagenes.put({ ...m, blob: previo?.blob });
    }
  });
}

export const obtenerTarea = (id) => db.tareas.get(id);
export const todasLasTareas = () => db.tareas.toArray();
export const bandeja = () => db.tareas.where('estado').equals('sin_clasificar').sortBy('creada');
export const obtenerHijas = (padreId) => db.tareas.where('padreId').equals(padreId).toArray();

export async function guardarTarea(id, cambios) {
  return db.tareas.update(id, { ...conLugar(await db.tareas.get(id), cambios), actualizada: Date.now() });
}

export function completarTarea(id, cuando = Date.now()) {
  return guardarTarea(id, { estado: 'completada', completada: cuando });
}

export const descartarTarea = (id) => descartarVarias([id]);

export function reactivarTarea(id) {
  return guardarTarea(id, { estado: 'activa', completada: null });
}

// ---------- Sesiones (bitácora) ----------

export async function guardarSesion({ tareaId, inicio, fin, hecho, proximo }) {
  const sesion = { id: nuevoId(), tareaId, inicio, fin, hecho: (hecho || '').trim(), proximo: (proximo || '').trim(), actualizada: Date.now() };
  await db.sesiones.add(sesion);
  await guardarTarea(tareaId, {});
  return sesion;
}

// Corregir un tramo de trabajo (inicio, fin) o borrarlo. Lo borrado queda marcado, para que no vuelva desde la nube.
export async function cambiarSesion(id, cambios) {
  await db.sesiones.update(id, { ...cambios, actualizada: Date.now() });
}

export const sesionesDe = (tareaIds) => db.sesiones.where('tareaId').anyOf(tareaIds).toArray();
export const todasLasSesiones = () => db.sesiones.toArray();

// ---------- Costos fijos ----------

export const costosFijos = () => db.costosFijos.toArray();
export const agregarCostoFijo = (nombre, minutos) => db.costosFijos.add({ id: nuevoId(), nombre, minutos });
export const borrarCostoFijo = (id) => db.costosFijos.delete(id);

// ---------- Ajustes ----------

export async function leerAjuste(clave, porDefecto = null) {
  const fila = await db.ajustes.get(clave);
  return fila ? fila.valor : porDefecto;
}
export const guardarAjuste = (clave, valor) => db.ajustes.put({ clave, valor });

// ---------- Exportar / importar ----------

export async function exportarTodo() {
  return {
    app: 'app-tareas',
    version: 1,
    exportado: new Date().toISOString(),
    tareas: await db.tareas.toArray(),
    sesiones: await db.sesiones.toArray(),
    costosFijos: await db.costosFijos.toArray(),
    ajustes: await db.ajustes.toArray(),
  };
}

export async function importarTodo(datos) {
  if (!datos || datos.app !== 'app-tareas') throw new Error('El archivo no es un backup de esta app.');
  await db.transaction('rw', db.tareas, db.sesiones, db.costosFijos, db.ajustes, async () => {
    await Promise.all([db.tareas.clear(), db.sesiones.clear(), db.costosFijos.clear(), db.ajustes.clear()]);
    await db.tareas.bulkAdd(datos.tareas || []);
    await db.sesiones.bulkAdd(datos.sesiones || []);
    await db.costosFijos.bulkAdd(datos.costosFijos || []);
    await db.ajustes.bulkAdd(datos.ajustes || []);
  });
}

// Sesión con id propio (la del cronómetro compartido: el mismo id en los dos dispositivos, así no se duplica).
export async function ponerSesion(s) {
  const sesion = { hecho: '', proximo: '', ...s, actualizada: s.actualizada || Date.now() };
  await db.sesiones.put(sesion);
  await guardarTarea(s.tareaId, {});
  return sesion;
}

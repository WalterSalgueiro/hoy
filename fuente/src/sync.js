// Sincronización con Supabase.
// Cada registro local (tarea, sesión, imagen) se guarda como una fila de la tabla "registros" de tu proyecto,
// visible solo para tu usuario. Se entra con GitHub una vez por dispositivo y la sesión se renueva sola.
// Al juntar cambios, por cada registro gana la versión modificada más recientemente (campo "actualizada");
// el servidor además ignora una versión más vieja que la guardada.
// Solo viaja lo que cambió: se traen las filas modificadas desde la última vez y se suben las que cambiaron acá.

const CONFIG = {
  url: 'https://ulclegdqtromavbzoimw.supabase.co',
  clave: 'sb_publishable_lX5d5fnSnSuont7c3xuJWA_c07gAShr',
  ...(window.APP_TAREAS_CONFIG?.supabase || {}),
};

const TABLAS = ['tareas', 'sesiones', 'imagenes'];
const BUCKET = 'imagenes';
const CLAVE_CONECTADO = 'sb-conectado';
// El tablero y la página del celular comparten dirección (y almacenamiento del navegador), pero cada uno guarda
// sus datos aparte: cada página lleva su propia marca de "hasta dónde traje" y de "qué subí".
const PAGINA_SYNC = /movil/.test(location.pathname) ? 'movil' : 'tablero';
const CLAVE_CURSOR = `sb-cursor-${PAGINA_SYNC}`; // última marca de servidor ya traída
const CLAVE_SUBIDO = `sb-subido-${PAGINA_SYNC}`; // { "tabla:id": actualizada } de lo que el servidor ya tiene
const CLAVE_TRAER = `sb-traer-${PAGINA_SYNC}`; // registros que el servidor rechazó por tener una versión más nueva
const MARGEN = 2 * 60 * 1000; // se vuelve a pedir un poco hacia atrás, por si una escritura llegó tarde
const PAGINA = 1000;

let cliente = null;
let sesion = null;
let cursorPendiente = null;

const leerJSON = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
let subido = leerJSON(CLAVE_SUBIDO, {});
let traer = leerJSON(CLAVE_TRAER, []); // ids "tabla:id"
try { localStorage.removeItem('sb-cursor'); localStorage.removeItem('sb-subido'); } catch { /* claves viejas compartidas */ }
const guardarSubido = () => { try { localStorage.setItem(CLAVE_SUBIDO, JSON.stringify(subido)); } catch { /* lleno: se vuelve a subir */ } };

// Se llama al abrir la app. Si se vuelve del inicio de sesión de GitHub, acá se completa.
export async function preparar() {
  const { createClient } = await import('@supabase/supabase-js');
  cliente = createClient(CONFIG.url, CONFIG.clave, {
    auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  const { data } = await cliente.auth.getSession();
  sesion = data.session;
  cliente.auth.onAuthStateChange((_e, s) => { sesion = s; });
  if (sesion) localStorage.setItem(CLAVE_CONECTADO, '1');
  // Se limpia de la dirección el código que deja el inicio de sesión.
  const u = new URL(location.href);
  if (u.searchParams.has('code') || u.searchParams.has('error')) {
    ['code', 'error', 'error_code', 'error_description'].forEach((p) => u.searchParams.delete(p));
    history.replaceState(history.state, '', u.toString());
  }
}

export const listo = () => !!cliente;
export const conectado = () => !!sesion;
export const conectadoAntes = () => localStorage.getItem(CLAVE_CONECTADO) === '1';
export const usuario = () => sesion?.user?.user_metadata?.user_name || sesion?.user?.email || '';

// Lleva a la página de GitHub; al volver, preparar() deja la sesión abierta.
export async function conectar() {
  if (!cliente) throw new Error('Supabase todavía no cargó');
  const destino = location.origin + location.pathname + location.search;
  const { error } = await cliente.auth.signInWithOAuth({ provider: 'github', options: { redirectTo: destino } });
  if (error) throw error;
  return new Promise(() => {}); // el navegador se va a GitHub
}

export async function desconectar() {
  await cliente?.auth.signOut();
  sesion = null;
  subido = {};
  [CLAVE_CONECTADO, CLAVE_CURSOR, CLAVE_SUBIDO, CLAVE_TRAER, 'sb-cursor', 'sb-subido'].forEach((k) => localStorage.removeItem(k));
}

function revisar(error) {
  if (!error) return;
  const m = `${error.message || ''} ${error.code || ''} ${error.status || ''}`;
  if (/JWT|401|403|not authenticated|PGRST301/i.test(m)) throw new Error('sesion');
  throw new Error(error.message || 'Supabase respondió con un error');
}

// Trae lo que cambió en el servidor desde la última vez. Devuelve { tareas, sesiones, imagenes } (solo lo cambiado).
export async function leer() {
  if (!sesion) throw new Error('sesion');
  const cursor = localStorage.getItem(CLAVE_CURSOR);
  const desde = cursor ? new Date(new Date(cursor).getTime() - MARGEN).toISOString() : null;
  const salida = { tareas: [], sesiones: [], imagenes: [] };
  let maximo = cursor;
  for (let a = 0; ; a += PAGINA) {
    let q = cliente.from('registros').select('tabla,id,datos,actualizada,modificado').order('modificado').order('id').range(a, a + PAGINA - 1);
    if (desde) q = q.gt('modificado', desde);
    const { data, error } = await q;
    revisar(error);
    for (const f of data) {
      if (f.tabla === 'crono') { if (!salida.crono || (f.datos?.actualizada || 0) > (salida.crono.actualizada || 0)) salida.crono = f.datos; continue; }
      if (salida[f.tabla]) salida[f.tabla].push(f.datos);
      subido[`${f.tabla}:${f.id}`] = Number(f.actualizada) || 0;
      if (!maximo || new Date(f.modificado) > new Date(maximo)) maximo = f.modificado;
    }
    if (data.length < PAGINA) break;
  }
  // Lo que el servidor rechazó la última vez (tenía una versión más nueva) se pide directamente.
  if (traer.length) {
    const ids = [...new Set(traer.map((k) => k.slice(k.indexOf(':') + 1)))];
    const { data, error } = await cliente.from('registros').select('tabla,id,datos,actualizada,modificado').in('id', ids);
    revisar(error);
    const yaVino = new Set([...TABLAS.flatMap((t) => salida[t].map((x) => `${t}:${x.id}`))]);
    for (const f of data) {
      const k = `${f.tabla}:${f.id}`;
      if (!traer.includes(k) || yaVino.has(k)) continue;
      if (salida[f.tabla]) salida[f.tabla].push(f.datos);
      subido[k] = Number(f.actualizada) || 0;
    }
    traerPendiente = true;
  }
  guardarSubido();
  cursorPendiente = maximo;
  return salida;
}

// Se llama cuando lo traído ya quedó guardado en este dispositivo: la próxima vez se pide desde ahí.
let traerPendiente = false;
export function confirmar() {
  if (cursorPendiente) localStorage.setItem(CLAVE_CURSOR, cursorPendiente);
  cursorPendiente = null;
  if (traerPendiente) { traer = []; localStorage.removeItem(CLAVE_TRAER); traerPendiente = false; }
}

// Sube los registros que cambiaron desde la última subida (recibe la lista completa ya unida).
export async function escribir(datos) {
  if (!sesion) throw new Error('sesion');
  const uid = sesion.user.id;
  const filas = [];
  for (const tabla of TABLAS) {
    for (const r of datos[tabla] || []) {
      const act = Number(r.actualizada) || 0;
      if (subido[`${tabla}:${r.id}`] === act) continue;
      const { blob, ...limpio } = r;
      filas.push({ user_id: uid, tabla, id: String(r.id), datos: limpio, actualizada: act });
    }
  }
  for (let i = 0; i < filas.length; i += 500) {
    const lote = filas.slice(i, i + 500);
    const { data, error } = await cliente.from('registros').upsert(lote, { onConflict: 'user_id,tabla,id' }).select('tabla,id');
    revisar(error);
    // El servidor ignora una versión más vieja que la que ya tiene: esas filas no vuelven, y se traen en la próxima lectura.
    const aceptadas = new Set((data || []).map((f) => `${f.tabla}:${f.id}`));
    for (const f of lote) {
      const k = `${f.tabla}:${f.id}`;
      if (aceptadas.has(k)) subido[k] = f.actualizada;
      else if (!traer.includes(k)) traer.push(k);
    }
    guardarSubido();
    try { localStorage.setItem(CLAVE_TRAER, JSON.stringify(traer)); } catch { /* sin lugar */ }
  }
  return filas.length;
}

// Junta dos listas por id. Gana la versión con "actualizada" más reciente; en empate, la de la segunda lista.
// Una tarea eliminada definitivamente gana siempre: una copia vieja tocada después en otro dispositivo no la revive.
export function fusionar(a = [], b = []) {
  const m = new Map();
  for (const x of [...a, ...b]) {
    const y = m.get(x.id);
    if (y && (x.estado === 'eliminada') !== (y.estado === 'eliminada')) {
      const [lapida, otra] = x.estado === 'eliminada' ? [x, y] : [y, x];
      m.set(x.id, (lapida.actualizada || 0) > (otra.actualizada || 0) ? lapida : { ...lapida, actualizada: (otra.actualizada || 0) + 1 });
      continue;
    }
    if (!y || (x.actualizada || 0) >= (y.actualizada || 0)) m.set(x.id, x);
  }
  return [...m.values()];
}

// ---------- Imágenes ----------
// Cada imagen es un archivo en la carpeta privada del usuario: imagenes/<usuario>/<id de la imagen>.
// En los registros queda la referencia "sb:<ruta>" (el campo se sigue llamando driveId).

export const idValido = (ref) => typeof ref === 'string' && ref.startsWith('sb:');

export async function subirImagen(blob, nombre = 'imagen', id = crypto.randomUUID()) {
  if (!sesion) throw new Error('sesion');
  const ruta = `${sesion.user.id}/${id}`;
  const { error } = await cliente.storage.from(BUCKET).upload(ruta, blob, { upsert: true, contentType: blob.type || 'application/octet-stream' });
  revisar(error);
  return `sb:${ruta}`;
}

export async function bajarImagen(ref) {
  if (!idValido(ref)) throw new Error('imagen sin copia en la nube');
  const { data, error } = await cliente.storage.from(BUCKET).download(ref.slice(3));
  revisar(error);
  return data;
}

export async function borrarArchivo(ref) {
  if (!idValido(ref)) return; // referencia vieja de Drive: no hay nada que borrar acá
  const { error } = await cliente.storage.from(BUCKET).remove([ref.slice(3)]);
  revisar(error);
}

// Firma barata para saber si dos conjuntos de datos son iguales sin compararlos enteros.
export function firma(tareas = [], sesiones = [], imagenes = []) {
  const t = tareas.map((x) => `${x.id}:${x.actualizada || 0}`).sort().join('|');
  const s = sesiones.map((x) => `${x.id}:${x.actualizada || 0}`).sort().join('|');
  const i = imagenes.map((x) => `${x.id}:${x.actualizada || 0}`).sort().join('|');
  return `${t}#${s}#${i}`;
}

// ---------- Cronómetro compartido ----------
// Un solo registro (tabla "crono", id "actual") con el cronómetro en marcha o { tareaId: null } si está parado.
// Gana el más reciente (campo "actualizada"); el servidor ignora uno más viejo.
export async function leerCrono() {
  if (!sesion) return null;
  const { data, error } = await cliente.from('registros').select('datos').eq('tabla', 'crono').eq('id', 'actual').maybeSingle();
  revisar(error);
  return data?.datos || null;
}
export async function escribirCrono(c) {
  if (!sesion) return false;
  const { error } = await cliente.from('registros').upsert([{ user_id: sesion.user.id, tabla: 'crono', id: 'actual', datos: c, actualizada: Number(c.actualizada) || Date.now() }], { onConflict: 'user_id,tabla,id' });
  revisar(error);
  return true;
}

// ---------- Avisos con la app cerrada ----------
// La antelación elegida en el celular (el último anotado), para que la compu advierta a la misma hora. Null si no hay.
export async function leerAntelacion() {
  if (!sesion) return null;
  const { data, error } = await cliente.from('avisos_celulares').select('config').order('creado', { ascending: false }).limit(1);
  revisar(error);
  return data?.[0]?.config || null;
}
// Anota este celular (o actualiza su antelación) para que el servidor le mande los avisos.
const claveBytes = (b64) => Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
export async function anotarCelular(reg, config) {
  if (!sesion) throw new Error('sesion');
  let sus = await reg.pushManager.getSubscription();
  if (!sus) {
    const r = await fetch(`${CONFIG.url}/functions/v1/avisos`);
    if (!r.ok) throw new Error(`El servidor de avisos respondió ${r.status}`);
    sus = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: claveBytes((await r.json()).clave) });
  }
  const { endpoint, keys } = sus.toJSON();
  const { error } = await cliente.from('avisos_celulares').upsert({ endpoint, user_id: sesion.user.id, claves: keys, config, zona: Intl.DateTimeFormat().resolvedOptions().timeZone }, { onConflict: 'endpoint' });
  revisar(error);
}
export async function borrarCelular(reg) {
  const sus = await reg.pushManager.getSubscription();
  if (!sus) return;
  if (sesion) revisar((await cliente.from('avisos_celulares').delete().eq('endpoint', sus.endpoint)).error);
  await sus.unsubscribe();
}

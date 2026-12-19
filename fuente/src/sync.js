// Sincronización con Google Drive.
// Los datos viven en un archivo oculto (app-tareas.json) dentro de la carpeta privada de la app en tu Drive
// ("appDataFolder"): no aparece entre tus archivos y solo esta app puede leerlo.
// La compu y el celular leen y escriben ese mismo archivo. Al juntar cambios, por cada tarea gana la versión
// modificada más recientemente (campo "actualizada").

const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const NOMBRE = 'app-tareas.json';
const CLAVE_TOKEN = 'drive-token';
const CLAVE_CONECTADO = 'drive-conectado';

let token = null;
let vence = 0;
let tokenClient = null;
let fileId = null;

function cargarGoogle() {
  return new Promise((resolve, reject) => {
    if (window.google?.accounts?.oauth2) return resolve();
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('No se pudo cargar el inicio de sesión de Google'));
    document.head.appendChild(s);
  });
}

// Se llama al abrir la app: deja todo listo para que "Conectar" abra la ventana de Google al instante.
export async function preparar(clientId) {
  await cargarGoogle();
  try {
    const guardado = JSON.parse(localStorage.getItem(CLAVE_TOKEN) || 'null');
    if (guardado && guardado.vence > Date.now() + 60_000) {
      token = guardado.token;
      vence = guardado.vence;
    }
  } catch { /* token guardado ilegible: se pide otro */ }
  tokenClient = window.google.accounts.oauth2.initTokenClient({ client_id: clientId, scope: SCOPE, callback: () => {} });
}

export const listo = () => !!tokenClient;
export const conectado = () => !!token && vence > Date.now() + 30_000;
export const conectadoAntes = () => localStorage.getItem(CLAVE_CONECTADO) === '1';

// Abre la ventana de Google. Tiene que llamarse directamente desde un clic (si no, el navegador la bloquea).
export function conectar() {
  return new Promise((resolve, reject) => {
    if (!tokenClient) return reject(new Error('Google todavía no cargó'));
    tokenClient.callback = (r) => {
      if (r.error) return reject(new Error(r.error));
      token = r.access_token;
      vence = Date.now() + Number(r.expires_in || 3600) * 1000;
      localStorage.setItem(CLAVE_TOKEN, JSON.stringify({ token, vence }));
      localStorage.setItem(CLAVE_CONECTADO, '1');
      resolve();
    };
    tokenClient.error_callback = (e) => reject(new Error(e?.type || 'cancelado'));
    tokenClient.requestAccessToken({ prompt: conectadoAntes() ? '' : 'consent' });
  });
}

export function desconectar() {
  token = null;
  vence = 0;
  fileId = null;
  localStorage.removeItem(CLAVE_TOKEN);
  localStorage.removeItem(CLAVE_CONECTADO);
}

async function api(url, opciones = {}) {
  const r = await fetch(url, { ...opciones, headers: { Authorization: `Bearer ${token}`, ...(opciones.headers || {}) } });
  if (r.status === 401) {
    token = null;
    localStorage.removeItem(CLAVE_TOKEN);
    throw new Error('sesion');
  }
  if (!r.ok) throw new Error(`Drive respondió ${r.status}`);
  return r;
}

async function buscarArchivo() {
  if (fileId) return fileId;
  const q = encodeURIComponent(`name='${NOMBRE}'`);
  const r = await api(`https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id)`);
  const j = await r.json();
  fileId = j.files?.[0]?.id || null;
  return fileId;
}

export async function leer() {
  const id = await buscarArchivo();
  if (!id) return null;
  const r = await api(`https://www.googleapis.com/drive/v3/files/${id}?alt=media`);
  return r.json();
}

export async function escribir(datos) {
  const id = await buscarArchivo();
  const cuerpo = JSON.stringify(datos);
  if (id) {
    await api(`https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=media`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: cuerpo,
    });
    return;
  }
  const limite = 'app-tareas-limite';
  const meta = { name: NOMBRE, parents: ['appDataFolder'], mimeType: 'application/json' };
  const body =
    `--${limite}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n` +
    `--${limite}\r\nContent-Type: application/json\r\n\r\n${cuerpo}\r\n--${limite}--`;
  const r = await api('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${limite}` },
    body,
  });
  fileId = (await r.json()).id;
}

// Junta dos listas por id. Gana la versión con "actualizada" más reciente; en empate, la de la segunda lista.
export function fusionar(a = [], b = []) {
  const m = new Map();
  for (const x of [...a, ...b]) {
    const y = m.get(x.id);
    if (!y || (x.actualizada || 0) >= (y.actualizada || 0)) m.set(x.id, x);
  }
  return [...m.values()];
}

// ---------- Imágenes ----------
// Cada imagen es un archivo aparte en la misma carpeta privada de la app; app-tareas.json guarda la lista.

export async function subirImagen(blob, nombre = 'imagen') {
  const form = new FormData();
  const meta = { name: `img-${nombre}`, parents: ['appDataFolder'] };
  form.append('metadata', new Blob([JSON.stringify(meta)], { type: 'application/json' }));
  form.append('file', blob);
  const r = await api('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', { method: 'POST', body: form });
  const { id } = await r.json();
  if (!id) throw new Error('Drive no devolvió el archivo');
  return id;
}

export async function bajarImagen(driveId) {
  const r = await api(`https://www.googleapis.com/drive/v3/files/${driveId}?alt=media`);
  return r.blob();
}

export async function borrarArchivo(driveId) {
  const r = await fetch(`https://www.googleapis.com/drive/v3/files/${driveId}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
  if (r.status === 401) { token = null; localStorage.removeItem(CLAVE_TOKEN); throw new Error('sesion'); }
  if (!r.ok && r.status !== 404) throw new Error(`Drive respondió ${r.status}`);
}

// Firma barata para saber si dos conjuntos de datos son iguales sin compararlos enteros.
export function firma(tareas = [], sesiones = [], imagenes = []) {
  const t = tareas.map((x) => `${x.id}:${x.actualizada || 0}`).sort().join('|');
  const s = sesiones.map((x) => x.id).sort().join('|');
  const i = imagenes.map((x) => `${x.id}:${x.actualizada || 0}`).sort().join('|');
  return `${t}#${s}#${i}`;
}

// Carpeta de Drive de cada objetivo: la aplicación guarda solo el enlace. La usan sus tareas y los subobjetivos que no tienen una propia.

// El enlace limpio, o null si no es de una carpeta de Drive.
export function limpiar(texto) {
  const crudo = (texto || '').trim();
  try {
    const u = new URL(/^[a-z]+:/i.test(crudo) ? crudo : `https://${crudo}`);
    return u.protocol === 'https:' && u.hostname === 'drive.google.com' && (/\/folders\/[\w-]+/.test(u.pathname) || (u.pathname === '/open' && u.searchParams.get('id'))) ? u.href : null;
  } catch { return null; }
}

// La carpeta que le corresponde a una tarea u objetivo: { url, de } con el objetivo que la tiene, o null.
export function carpetaDe(t, porId) {
  const vistos = new Set();
  for (let x = t; x && !vistos.has(x.id); x = x.padreId ? porId(x.padreId) : null) {
    vistos.add(x.id);
    const url = limpiar(x.carpeta);
    if (url) return { url, de: x };
  }
  return null;
}

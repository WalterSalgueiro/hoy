// Qué se le manda a cada celular en este minuto. No toca la red: recibe "db" y "enviar", así se puede probar.
import * as V from './avisos.js';

// Las reglas de la app trabajan con la hora local. El servidor corre en UTC, así que se le pasa la hora de pared
// de la zona del celular como si fuera UTC.
export function horaDePared(zona, ahora) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zona, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(new Date(ahora)).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
}

export async function procesar({ db, enviar, ahora = Date.now() }) {
  const celulares = await db.celulares();
  const tareas = new Map();
  const res = { celulares: celulares.length, enviados: 0, fallidos: 0, borrados: 0 };
  for (const c of celulares) {
    if (!c.config?.activo) continue;
    if (!tareas.has(c.user_id)) tareas.set(c.user_id, await db.tareas(c.user_id));
    const pared = horaDePared(c.zona, ahora);
    for (const x of V.pendientes(tareas.get(c.user_id), { ...V.POR_DEFECTO, ...c.config }, [], pared)) {
      if (!(await db.marcar(c.endpoint, x.clave))) continue; // ya se avisó
      const { titulo, cuerpo } = V.texto(x, pared);
      const estado = await enviar(c, { titulo, cuerpo, tag: x.clave }).catch(() => 0);
      if (estado >= 200 && estado < 300) { res.enviados++; continue; }
      if (estado === 404 || estado === 410) { await db.borrarCelular(c.endpoint); res.borrados++; break; } // el celular ya no recibe
      await db.desmarcar(c.endpoint, x.clave); // se vuelve a intentar en el próximo minuto
      res.fallidos++;
    }
  }
  return res;
}

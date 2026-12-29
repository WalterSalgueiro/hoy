// Qué se le manda a cada celular en este minuto. No toca la red: recibe "db" y "enviar", así se puede probar.
import * as V from './avisos.js';
import { TOPE } from './crono.js';

// Las reglas de la app trabajan con la hora local. El servidor corre en UTC, así que se le pasa la hora de pared
// de la zona del celular como si fuera UTC.
export function horaDePared(zona, ahora) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zona, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(new Date(ahora)).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
}

// Los mensajes de este minuto: lo que está por empezar y, con el cronómetro en marcha, la hora de fin y lo que se empieza a pisar.
// crono: { tareaId, inicio, finHora, siguio, titulo } con las horas reales; el resto va en hora de pared.
export function mensajes(tareas, config, crono, zona, ahora) {
  const pared = horaDePared(zona, ahora);
  const corrimiento = Math.round((pared - ahora) / 60000) * 60000;
  const c = crono?.tareaId && ahora < crono.inicio + TOPE ? crono : null;
  const llego = !!c?.finHora && ahora >= c.finHora;
  const pisa = c ? V.pisados(tareas, config, { id: c.tareaId, inicio: c.inicio + corrimiento, fin: c.finHora ? c.finHora + corrimiento : null, sigue: llego }, pared) : [];
  const con = c?.titulo || 'una tarea';
  const res = V.pendientes(tareas, config, [], pared, c?.tareaId).map((x) => {
    const { titulo, cuerpo } = V.texto(x, pared);
    return pisa.some((p) => p.clave === x.clave) ? { clave: x.clave, titulo, cuerpo: `${cuerpo} · Estás con ${con}`, corte: true } : { clave: x.clave, titulo, cuerpo };
  });
  const alEmpezar = pisa.filter((x) => x.etapa === 'inicio' && !res.some((m) => m.clave === x.clave));
  if (llego && ahora < c.finHora + V.GRACIA && !c.siguio) {
    res.push({ clave: `fin|${c.tareaId}|${c.finHora}`, titulo: `Llegó la hora de fin de ${con}`, cuerpo: [...pisa.map((x) => V.textoPisado(x, pared)), 'Tocá para parar o seguir'].join(' · '), corte: true, junto: alEmpezar.map((x) => `${x.clave}|inicio`) });
  }
  for (const x of alEmpezar) res.push({ clave: `${x.clave}|inicio`, titulo: V.textoPisado(x, pared), cuerpo: `Estás con ${con} · Tocá para parar o seguir`, corte: true });
  return res;
}

export async function procesar({ db, enviar, ahora = Date.now() }) {
  const celulares = await db.celulares();
  const tareas = new Map(), cronos = new Map();
  const res = { celulares: celulares.length, enviados: 0, fallidos: 0, borrados: 0 };
  for (const c of celulares) {
    if (!c.config?.activo) continue;
    if (!tareas.has(c.user_id)) {
      tareas.set(c.user_id, await db.tareas(c.user_id));
      cronos.set(c.user_id, await db.crono(c.user_id).catch(() => null)); // sin el cronómetro, los avisos de siempre salen igual
    }
    for (const { clave, junto = [], ...m } of mensajes(tareas.get(c.user_id), { ...V.POR_DEFECTO, ...c.config }, cronos.get(c.user_id), c.zona, ahora)) {
      if (!(await db.marcar(c.endpoint, clave))) continue; // ya se avisó
      const estado = await enviar(c, { ...m, tag: clave, ...(m.corte && !clave.startsWith('fin|') ? { clave: clave.replace(/\|inicio$/, '') } : {}) }).catch(() => 0);
      if (estado >= 200 && estado < 300) { res.enviados++; for (const k of junto) await db.marcar(c.endpoint, k); continue; }
      if (estado === 404 || estado === 410) { await db.borrarCelular(c.endpoint); res.borrados++; break; } // el celular ya no recibe
      await db.desmarcar(c.endpoint, clave); // se vuelve a intentar en el próximo minuto
      res.fallidos++;
    }
  }
  return res;
}

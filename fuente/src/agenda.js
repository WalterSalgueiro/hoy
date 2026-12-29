// Horas reservadas, rutinas y la línea de hora actual. Lo comparten el tablero y el celular.
//
// Tarea con hora: además de "compromiso" (el día) tiene "hora" ('HH:MM') y, opcionalmente, "horaFin".
//   Solo inicio = un momento; inicio y fin = un bloque.
// Rutina: un registro con estado 'rutina' y el campo "regla":
//   { frecuencia: 'diaria' | 'semanal' | 'cadaN' | 'mensual', dias: [0..6], cada: n, diaMes: n,
//     desde: 'AAAA-MM-DD', clase: 'tilde' | 'bloque' }
//   más "hora" y "horaFin" opcionales, y "registro": { 'AAAA-MM-DD': 'hecha' | 'salteada' | { movida: 'AAAA-MM-DD' } }.
//   En pausa: "pausada" (desde qué día) y, si tiene fecha, "vuelve" (el día que se reanuda sola). Las pausas ya terminadas quedan en
//   "pausas": [{ desde, hasta }] ("hasta" es el día en que volvió). "reglasAntes": [{ hasta, regla }] guarda la regla que valía hasta
//   el día de cada cambio, para que el cumplimiento de los días anteriores no cambie.
//   Cada día que toca genera una ocurrencia (no se guarda como tarea). Si un día no se hace, se pierde.

import * as C from './crono.js';

const aMs = (fecha, hhmm) => new Date(`${fecha}T${hhmm}:00`).getTime();
const diaSemana = (iso) => new Date(`${iso}T12:00`).getDay(); // 0 = domingo
const diasEntre = (a, b) => Math.round((new Date(`${b}T12:00`) - new Date(`${a}T12:00`)) / 864e5);

export const LETRAS = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];

// ¿Le toca a la rutina el día iso, según su regla? (sin contar salteos ni movidas)
export function tocaPorRegla(r, iso) {
  const g = (r.reglasAntes || []).find((x) => iso < x.hasta)?.regla || r.regla || { frecuencia: 'diaria' };
  const desde = g.desde || (r.creada ? isoDeMs(r.creada) : iso);
  if (iso < desde) return false;
  switch (g.frecuencia) {
    case 'semanal': return (g.dias || []).includes(diaSemana(iso));
    case 'cadaN': return diasEntre(desde, iso) % Math.max(1, Number(g.cada) || 1) === 0;
    case 'mensual': return Number(iso.slice(8, 10)) === Number(g.diaMes || 1);
    default: return true;
  }
}

// Hora de una rutina para un día: la propia de ese día (horasDia) o la de la regla.
export function horaRutina(r, iso) {
  const d = r.horasDia && Object.prototype.hasOwnProperty.call(r.horasDia, iso) ? r.horasDia[iso] : null;
  return d ? { hora: d.hora || null, horaFin: d.horaFin || null, cambiada: true } : { hora: r.hora || null, horaFin: r.horaFin || null, cambiada: false };
}

// ¿Está en pausa ese día? El día en que vuelve ya no lo está.
export const enPausa = (r, iso) => (!!r.pausada && iso >= r.pausada && !(r.vuelve && iso >= r.vuelve))
  || (r.pausas || []).some((p) => iso >= p.desde && iso < p.hasta);
// Una pausa que terminó, sola o a mano, pasa a "pausas"; así esos días siguen sin contar.
const cerrarPausa = (r, hoy) => {
  const hasta = r.vuelve && r.vuelve < hoy ? r.vuelve : hoy;
  return { pausada: null, vuelve: null, ...(r.pausada && r.pausada < hasta ? { pausas: [...(r.pausas || []), { desde: r.pausada, hasta }] } : {}) };
};
// Cambios a guardar al pausar ("vuelve" es opcional) y al reanudar.
export const alPausar = (r, hoy, vuelve = null) => ({ ...cerrarPausa(r, hoy), pausada: hoy, vuelve });
export const alReanudar = (r, hoy) => cerrarPausa(r, hoy);
// El día en que empieza: el elegido o, en las viejas que no lo tienen, el de su creación.
const isoDeMs = (ms) => new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 10);
export const empiezaRutina = (r) => r.regla?.desde || (r.creada ? isoDeMs(r.creada) : null);
export const porEmpezar = (r, hoy) => empiezaRutina(r) > hoy;
// Cambios a guardar al cambiar la regla: hasta ayer sigue valiendo la anterior.
// Con "empieza" se eligió otra fecha de inicio: lo anterior a ese día deja de contar.
export function alCambiarRegla(r, regla, hoy, empieza = null) {
  if (empieza && empieza !== empiezaRutina(r)) {
    const con = alCambiarRegla(r, regla, hoy);
    const antes = (con.reglasAntes || r.reglasAntes || []).filter((x) => x.hasta > empieza).map((x) => ({ ...x, regla: { ...x.regla, desde: empieza } }));
    return { regla: { ...regla, desde: empieza }, reglasAntes: antes };
  }
  const g = r.regla;
  const igual = g && ['frecuencia', 'cada', 'diaMes'].every((k) => g[k] === regla[k]) && String([...(g.dias || [])].sort()) === String([...(regla.dias || [])].sort());
  const antes = r.reglasAntes || [];
  if (!g || igual || (g.desde && g.desde >= hoy) || antes.at(-1)?.hasta === hoy) return { regla };
  return { regla, reglasAntes: [...antes, { hasta: hoy, regla: g }].slice(-12) };
}

// Desde qué día cuenta el cumplimiento: el "Empieza el" elegido (o el día en que se creó).
export const inicioRutina = (r) => (r.reglasAntes?.[0]?.regla || r.regla)?.desde || (r.creada ? isoDeMs(r.creada) : '');
// "Reiniciar desde hoy": empieza hoy, sin borrar lo registrado antes.
export const alReiniciar = (r, hoy) => ({ regla: { ...(r.regla || { frecuencia: 'diaria', clase: 'tilde' }), desde: hoy }, reglasAntes: [] });
export const sePuedeReiniciar = (r, hoy) => (r.esGrupo || r.regla?.clase !== 'bloque') && inicioRutina(r) < hoy && !enPausa(r, hoy);

export function tocaRutina(r, iso) {
  if (enPausa(r, iso)) return false;
  const reg = r.registro || {};
  const propio = reg[iso];
  const movidaAqui = Object.values(reg).some((v) => v && typeof v === 'object' && v.movida === iso);
  if (movidaAqui) return true;
  if (propio === 'salteada' || (propio && typeof propio === 'object' && propio.movida)) return false;
  return tocaPorRegla(r, iso);
}

// ---------- Grupos de rutinas ----------
// Un grupo es una rutina con esGrupo: true y pasos: [ids de rutinas] en orden. Cada paso conserva su ámbito y su regla.
export const esGrupo = (r) => !!(r && r.estado === 'rutina' && r.esGrupo);
export function grupoDe(tareas) {
  const m = new Map();
  for (const g of tareas) if (esGrupo(g)) for (const id of g.pasos || []) m.set(id, g);
  return m;
}
export function durPaso(p) {
  if (p.duracion) return p.duracion;
  if (p.hora && p.horaFin) { const d = aMin(p.horaFin) - aMin(p.hora); if (d > 0) return d; }
  return 15;
}
// Pasos del grupo para un día, con su estado.
export function pasosDelDia(g, tareas, iso) {
  const por = new Map(tareas.map((t) => [t.id, t]));
  return (g.pasos || []).map((id) => por.get(id)).filter((p) => p && p.estado === 'rutina').map((p) => {
    const v = (p.registro || {})[iso];
    return { id: p.id, titulo: p.titulo, padreId: p.padreId, toca: tocaRutina(p, iso), hecha: v === 'hecha', salteada: v === 'salteada', dur: durPaso(p), limite: p.limite || null };
  });
}

// Ocurrencias de rutinas para un día: objetos de solo lectura que se dibujan como tareas.
// Las rutinas que son pasos de un grupo no salen solas: van dentro de la ocurrencia del grupo.
export function ocurrencias(tareas, iso) {
  const enGrupo = grupoDe(tareas);
  const res = [];
  for (const r of tareas) {
    if (r.estado !== 'rutina' || enGrupo.has(r.id) || !tocaRutina(r, iso)) continue;
    const base = {
      id: `r:${r.id}:${iso}`,
      rutinaId: r.id,
      virtual: true,
      titulo: r.titulo,
      padreId: r.padreId,
      fecha: iso,
      compromiso: iso,
      ...horaRutina(r, iso),
      clase: r.regla?.clase || 'tilde',
      hecha: (r.registro || {})[iso] === 'hecha',
      ordenHoy: r.ordenHoy ?? null,
      trasHora: r.trasHora || null,
      creada: r.creada || 0,
      estado: 'activa',
    };
    if (esGrupo(r)) {
      const pasos = pasosDelDia(r, tareas, iso);
      const tocan = pasos.filter((p) => p.toca);
      if (!tocan.length) continue;
      const dur = tocan.reduce((a, p) => a + p.dur, 0);
      const fin = base.hora ? aMin(base.hora) + dur : null;
      Object.assign(base, {
        grupo: true,
        clase: 'grupo',
        pasos,
        horaFin: base.hora ? `${String(Math.floor(Math.min(fin, 1439) / 60)).padStart(2, '0')}:${String(Math.min(fin, 1439) % 60).padStart(2, '0')}` : null,
        hechos: tocan.filter((p) => p.hecha || p.salteada).length,
        total: tocan.length,
        hecha: tocan.every((p) => p.hecha || p.salteada) && tocan.some((p) => p.hecha),
        actual: tocan.find((p) => !p.hecha && !p.salteada) || null,
        durTotal: dur,
      });
    }
    res.push(base);
  }
  return res;
}

// Texto corto de la regla: "L-M-V · 07:00–08:00 · solo bloque".
export function resumenRegla(r) {
  const g = r.regla || { frecuencia: 'diaria' };
  let cada = 'Todos los días';
  if (g.frecuencia === 'semanal') cada = (g.dias || []).length ? [1, 2, 3, 4, 5, 6, 0].filter((d) => g.dias.includes(d)).map((d) => LETRAS[d]).join('-') : 'Sin días';
  if (g.frecuencia === 'cadaN') cada = `Cada ${g.cada || 1} días`;
  if (g.frecuencia === 'mensual') cada = `El ${g.diaMes || 1} de cada mes`;
  const hora = r.hora ? ` · ${r.hora}${r.horaFin ? `–${r.horaFin}` : ''}` : '';
  return `${cada}${hora}${g.clase === 'bloque' ? ' · solo bloque' : ''}`;
}

// La misma regla en palabras: "lunes", "lunes a viernes", "sábado y domingo", "cada 3 días" · 07:00.
const SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const DESDE_LUNES = [1, 2, 3, 4, 5, 6, 0];
export function reglaEnPalabras(r) {
  const g = r.regla || { frecuencia: 'diaria' };
  let cada = 'todos los días';
  if (g.frecuencia === 'semanal') {
    const ds = DESDE_LUNES.filter((d) => (g.dias || []).includes(d)), i = ds.map((d) => DESDE_LUNES.indexOf(d));
    const seguidos = ds.length > 2 && i.at(-1) - i[0] === ds.length - 1, n = ds.map((d) => SEMANA[d]);
    cada = !ds.length ? 'sin días' : ds.length === 7 ? cada : seguidos ? `${n[0]} a ${n.at(-1)}` : n.length === 1 ? n[0] : `${n.slice(0, -1).join(', ')} y ${n.at(-1)}`;
  }
  if (g.frecuencia === 'cadaN') cada = g.cada > 1 ? `cada ${g.cada} días` : cada;
  if (g.frecuencia === 'mensual') cada = `el ${g.diaMes || 1} de cada mes`;
  return `${cada}${r.hora ? ` · ${r.hora}${r.horaFin ? `–${r.horaFin}` : ''}` : ''}${g.clase === 'bloque' ? ' · solo ocupa horario' : ''}`;
}

// "Limpiar el horno, sábados" → { titulo, regla }. Null si después de una coma no hay un "cada cuánto".
const llano = (x) => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
const NOMBRES = SEMANA.map(llano);
const numDia = (x) => { const n = x.trim().replace(/^(los|el|cada) /, ''); return NOMBRES.indexOf(NOMBRES.includes(n) ? n : n.replace(/s$/, '')); };
function reglaDicha(texto) {
  const que = llano(texto);
  let x;
  if (/^(todos los dias|cada dia|diaria|diario)$/.test(que)) return { frecuencia: 'diaria' };
  if (/^(los )?fin(es)? de semana$/.test(que)) return { frecuencia: 'semanal', dias: [6, 0] };
  if ((x = que.match(/^cada (\d{1,2}) dias$/)) && x[1] > 0) return { frecuencia: 'cadaN', cada: Number(x[1]) };
  if ((x = que.match(/^el (\d{1,2}) de cada mes$/)) && x[1] >= 1 && x[1] <= 31) return { frecuencia: 'mensual', diaMes: Number(x[1]) };
  if ((x = que.match(/^(?:de )?(.+) a (.+)$/))) {
    const a = DESDE_LUNES.indexOf(numDia(x[1])), b = DESDE_LUNES.indexOf(numDia(x[2]));
    return a < 0 || b < 0 ? null : { frecuencia: 'semanal', dias: a <= b ? DESDE_LUNES.slice(a, b + 1) : [...DESDE_LUNES.slice(a), ...DESDE_LUNES.slice(0, b + 1)] };
  }
  const dias = [...new Set(que.split(/,| y /).map(numDia))];
  return dias.includes(-1) ? null : { frecuencia: 'semanal', dias };
}
export function leerRegla(texto) {
  const partes = texto.split(',');
  for (let i = 1; i < partes.length; i += 1) {
    const titulo = partes.slice(0, i).join(',').trim(), regla = titulo && reglaDicha(partes.slice(i).join(','));
    if (regla) return { titulo, regla };
  }
  return null;
}

export function duracion(hora, horaFin) {
  if (!hora || !horaFin) return '';
  const min = Math.round((aMs('2000-01-01', horaFin) - aMs('2000-01-01', hora)) / 60000);
  if (min <= 0) return '';
  const h = Math.floor(min / 60), r = min % 60;
  return h ? (r ? `${h} h ${r}` : `${h} h`) : `${min} min`;
}

function lapso(ms) {
  const m = Math.max(1, Math.ceil(ms / 60000));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

// Estado de una tarea u ocurrencia con hora, en su día.
//   futuro / pronto (últimos 30 min) · curso (dentro del bloque) · atrasada (pasó sin tildarse) · termino (bloque sin tilde)
//   progreso: 0–1 dentro del bloque.
export function estadoHora(t, ahora = Date.now()) {
  const dia = t.compromiso || t.fecha;
  if (!t.hora || !dia) return null;
  const ini = aMs(dia, t.hora);
  const fin = t.horaFin ? aMs(dia, t.horaFin) : ini;
  const sinTilde = t.clase === 'bloque';
  if (ahora < ini) {
    const falta = ini - ahora;
    return { estado: falta <= 30 * 60000 ? 'pronto' : 'futuro', texto: `en ${lapso(falta)}`, ini, fin };
  }
  if (ahora < fin) return { estado: 'curso', texto: `quedan ${lapso(fin - ahora)}`, progreso: (ahora - ini) / (fin - ini), ini, fin };
  if (sinTilde) return { estado: 'termino', texto: '', ini, fin };
  return { estado: 'atrasada', texto: `atrasada ${lapso(ahora - fin)}`, ini, fin };
}

// Para la línea de hora: ¿ya pasó (va arriba), está en curso (justo debajo) o está pendiente?
// Arriba van las citas, franjas y rutinas solo bloque que terminaron (ocultables) y, justo sobre la línea, las tareas atrasadas.
export function lugarEnElDia(t, cuentaEvento, ahora = Date.now()) {
  if (t.tipo === 'cita' || t.tipo === 'info') {
    const c = cuentaEvento(t, ahora);
    if (!c) return 'pendiente';
    if (c.estado === 'termino') return 'pasado';
    if (c.estado === 'ahora') return 'curso';
    return 'pendiente';
  }
  const e = estadoHora(t, ahora);
  if (!e) return 'pendiente';
  if (e.estado === 'termino') return 'pasado';
  if (e.estado === 'curso') return 'curso';
  if (e.estado === 'atrasada') return 'atrasada'; // justo arriba de la línea, siempre visible
  return 'pendiente';
}

// Progreso (0–1) de una cita o franja en curso.
export function progresoEvento(t, finDe, ahora = Date.now()) {
  if (!t.inicio) return 0;
  const ini = aMs(t.fecha, t.inicio);
  const fin = finDe(t);
  return fin > ini ? Math.min(1, Math.max(0, (ahora - ini) / (fin - ini))) : 0;
}

export const horaActual = () => new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });

// ---------- Superposiciones de horario ----------
// Franjas del día: tareas con hora, citas e informaciones con hora y rutinas con hora.
// Sin hora de fin es un momento puntual: solo choca si cae dentro de un bloque.
const aMin = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
export function franjasDelDia(tareas, iso, esEvento) {
  const fr = [];
  for (const t of tareas) {
    if (t.estado !== 'activa') continue;
    if (esEvento(t)) { if (t.fecha === iso && t.inicio) fr.push({ id: t.id, titulo: t.titulo, hora: t.inicio, horaFin: t.fin || null }); }
    else if (t.compromiso === iso && t.hora) fr.push({ id: t.id, titulo: t.titulo, hora: t.hora, horaFin: t.horaFin || null });
  }
  for (const o of ocurrencias(tareas, iso)) if (o.hora) fr.push({ id: o.id, titulo: o.titulo, hora: o.hora, horaFin: o.horaFin });
  return fr;
}
export function superposiciones(franjas) {
  const choques = new Map();
  const ini = (f) => aMin(f.hora), fin = (f) => (f.horaFin ? aMin(f.horaFin) : null);
  const anotar = (a, b) => { if (!choques.has(a.id)) choques.set(a.id, []); choques.get(a.id).push(b); };
  for (let i = 0; i < franjas.length; i++) {
    for (let j = i + 1; j < franjas.length; j++) {
      const a = franjas[i], b = franjas[j];
      const fa = fin(a), fb = fin(b);
      let cruce = false;
      if (fa != null && fb != null) cruce = ini(a) < fb && ini(b) < fa;
      else if (fa != null) cruce = ini(a) <= ini(b) && ini(b) < fa;
      else if (fb != null) cruce = ini(b) <= ini(a) && ini(a) < fb;
      if (cruce) { anotar(a, b); anotar(b, a); }
    }
  }
  return choques;
}
export const textoChoque = (otros) => `Se superpone con ${otros.map((o) => `${o.titulo} (${o.hora}${o.horaFin ? `–${o.horaFin}` : ''})`).join(', ')}`;

// ---------- Orden del día ----------
// Lo que tiene hora va por hora de inicio (a la misma hora, primero lo que termina antes). Lo que no tiene hora va al final,
// salvo que se haya intercalado a mano: "trasHora" ("día|HH:MM"; "*" en las rutinas, vale todos los días) dice después de qué hora
// va, y así conserva su lugar aunque lo de al lado cambie de horario. Entre lo que no tiene hora manda "ordenHoy";
// lo que nunca se movió usa su creación en negativo, y por eso lo nuevo queda primero.
const iniDe = (t, esEvento) => (esEvento(t) ? t.inicio : t.hora) || null;
export function ordenDelDia(items, esEvento, iso) {
  const ini = (t) => iniDe(t, esEvento);
  const fin = (t) => aMin((esEvento(t) ? t.fin : t.horaFin) || ini(t));
  const con = items.filter(ini).sort((a, b) => aMin(ini(a)) - aMin(ini(b)) || fin(a) - fin(b) || (a.creada || 0) - (b.creada || 0));
  const clave = (t) => t.ordenHoy ?? -(t.creada || 0);
  const lugar = (t) => {
    const [dia, hora] = (t.trasHora || '').split('|');
    if (!hora || (dia !== '*' && dia !== iso)) return Infinity;
    return hora === 'inicio' ? 0 : con.filter((x) => ini(x) <= hora).length;
  };
  const sin = items.filter((t) => !ini(t)).map((t) => ({ t, en: lugar(t) })).sort((a, b) => a.en - b.en || clave(a.t) - clave(b.t));
  const res = [];
  con.forEach((t, i) => { res.push(...sin.filter((x) => x.en === i).map((x) => x.t), t); });
  return [...res, ...sin.filter((x) => x.en >= con.length).map((x) => x.t)];
}
// Se soltó a mano algo sin hora. items: todo lo del día, en orden; visibles: los ids como quedaron en pantalla.
// Devuelve lo que hay que guardar: [{ id, ordenHoy, trasHora? }].
export function intercalar(items, visibles, id, esEvento, iso) {
  const por = new Map(items.map((t) => [t.id, t]));
  const hora = (x) => (por.has(x) ? iniDe(por.get(x), esEvento) : null);
  const i = visibles.indexOf(id);
  let trasHora = null;
  if (visibles.slice(i + 1).some(hora)) {
    const previa = visibles.slice(0, i).filter(hora).pop();
    trasHora = `${por.get(id)?.virtual ? '*' : iso}|${previa ? hora(previa) : 'inicio'}`;
  }
  const real = (x) => por.get(x)?.rutinaId || x;
  // Lo que no se ve (una búsqueda, algo que ya pasó) queda en su lugar.
  const cola = visibles.filter((x) => !hora(x)), aLaVista = new Set(cola);
  const orden = items.filter((t) => !iniDe(t, esEvento)).map((t) => (aLaVista.has(t.id) ? cola.shift() : t.id)).concat(cola);
  return orden.map((x, n) => ({ id: real(x), ordenHoy: n, ...(x === id ? { trasHora } : {}) }));
}
// Al planificar algo para otro día o sacarle la hora, queda primero entre lo que no tiene hora.
export const alFinalDeLasHoras = (ahora = Date.now()) => ({ ordenHoy: -ahora, trasHora: null });
export function conLugar(antes, cambios, ahora = Date.now()) {
  if (!antes || 'ordenHoy' in cambios) return cambios;
  const otroDia = cambios.compromiso && cambios.compromiso !== antes.compromiso;
  const sinHora = ['hora', 'inicio'].some((c) => c in cambios && !cambios[c] && antes[c]);
  return otroDia || sinHora ? { ...cambios, ...alFinalDeLasHoras(ahora) } : cambios;
}

// ---------- Huecos libres ----------
// items: lo que se ve debajo de la línea, en el orden de la lista. desde/hasta en minutos del día.
// Devuelve { arriba: hueco|null, despues: Map(índice → hueco) }.
// Un hueco va justo después del elemento que termina; un momento puntual no corta el hueco.
export const MIN_HUECO = 15;
const aHHMM = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export function huecos(items, esEvento, { desde = 360, hasta = 1439 } = {}) {
  const ini = (t) => (esEvento(t) ? t.inicio : t.hora) || null;
  const fin = (t) => (esEvento(t) ? t.fin : t.horaFin) || null;
  const conHora = items.map((t, i) => ({ t, i })).filter((x) => ini(x.t));
  const res = { arriba: null, despues: new Map() }; // sin bloques con hora, todo el resto de la jornada es un solo hueco
  let cursor = desde, ultimo = -1;
  // Los momentos (sin fin) no restan tiempo, pero dividen la fila del hueco para respetar el orden del reloj.
  const puntos = conHora.filter((x) => !fin(x.t)).map((x) => ({ i: x.i, m: aMin(ini(x.t)) }));
  const poner = (x, y, despues) => {
    if (y - x < MIN_HUECO) return;
    const h = { ini: aHHMM(x), fin: aHHMM(y), min: y - x, finJornada: y === hasta };
    if (despues < 0) { if (!res.arriba) res.arriba = h; } else if (!res.despues.has(despues)) res.despues.set(despues, h);
  };
  const colocar = (a, b, despues) => {
    if (b <= a) return;
    let inicio = a, tras = despues;
    for (const p of puntos.filter((q) => q.m >= a && q.m < b && q.i > despues).sort((q, r) => q.m - r.m)) {
      poner(inicio, p.m, tras);
      inicio = p.m; tras = p.i;
    }
    poner(inicio, b, tras);
  };
  for (const { t, i } of conHora) {
    const f = fin(t);
    if (!f) continue; // puntual: no ocupa
    const a = aMin(ini(t)), b = aMin(f);
    colocar(cursor, Math.min(a, hasta), ultimo);
    cursor = Math.max(cursor, b);
    ultimo = i;
  }
  colocar(cursor, hasta, ultimo);
  return res;
}
export const duracionTexto = (min) => { const h = Math.floor(min / 60), m = min % 60; return h ? (m ? `${h} h ${m} min` : `${h} h`) : `${m} min`; };

// Tiempo corto para tarjetas: 25′, 1h, 1h30.
export const minCorto = (min) => { const h = Math.floor(min / 60), m = min % 60; return h ? (m ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`) : `${m}′`; };

// Resumen del tiempo trabajado hoy en una tarea, para la tarjeta única del diario / Hecho hoy.
// sesiones: todas; timer: {tareaId, inicio} o null; terminada: si se tachó hoy.
// Devuelve { total (min), n, texto, dif (min, solo terminadas con plan) } o null si no hay nada que mostrar.
export function resumenTiempo(t, sesiones, { timer = null, terminada = false, desde, ahora = Date.now() } = {}) {
  const propias = sesiones.filter((s) => s.tareaId === t.id && !s.borrada && s.fin >= desde);
  let ms = propias.reduce((acc, s) => acc + C.durSesion(s, desde), 0);
  let n = propias.length;
  if (timer && timer.tareaId === t.id) { ms += C.corridoMs(timer, ahora, desde); if (!propias.some((s) => s.inicio === timer.inicio)) n += 1; }
  const total = Math.round(ms / 60000);
  const plan = t.hora && t.horaFin ? (() => { const [a, b] = [t.hora, t.horaFin].map((x) => { const [h, m] = x.split(':').map(Number); return h * 60 + m; }); return b > a ? b - a : 0; })() : 0;
  if (total < 1) return null;
  const partes = [`⏱ ${minCorto(total)}${n > 1 ? ` (${n})` : ''}`];
  if (t.limite) {
    // Con límite diario: se compara contra el límite (no contra el plan).
    const resta = t.limite - total;
    partes.push(`límite ${minCorto(t.limite)}${resta >= 0 && terminada ? ' ✓' : ''}`);
    if (resta > 0 && !terminada) partes.push(`quedan ${minCorto(resta)}`);
    return { total, n, plan, dif: resta < 0 ? -resta : null, texto: partes.join(' · ') };
  }
  if (plan) partes.push(`plan ${minCorto(plan)}`);
  const dif = terminada && plan ? total - plan : null;
  return { total, n, plan, dif, texto: partes.join(' · ') };
}

// ---------- Vista Rutinas ----------
export const isoMas = (iso, n) => { const d = new Date(`${iso}T12:00`); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const minutosBloque = (a, b) => (a && b ? Math.max(0, aMin(b) - aMin(a)) : 0);

// El inicio de un grupo, si se eligió uno posterior al día en que se creó; '' si es el de siempre.
const elegido = (r) => { const i = inicioRutina(r); return r.creada && i > isoDeMs(r.creada) ? i : ''; };
// Cómo le fue a una rutina un día: 'h' hecha, 's' salteada o movida, 'n' no hecha, 'x' no tocaba o en pausa, 'p' hoy pendiente, 'f' futuro.
// Un bloque cuenta como cumplido si no se salteó. Con "grupo", es un paso: si el grupo no salió ese día, no tocaba.
export function estadoDia(r, iso, hoy, grupo = null) {
  if (iso > hoy) return 'f';
  // Antes de "Empieza el" no cuenta nada, tampoco lo que se haya hecho.
  if (iso < inicioRutina(r)) return 'x';
  const reg = r.registro || {}, v = reg[iso];
  const inicio = grupo ? inicioRutina(grupo) : '';
  const elegidoGrupo = grupo ? elegido(grupo) : '';
  if (iso < elegidoGrupo) return 'x';
  if (v === 'hecha') return 'h';
  if (v) return 's';
  const cae = (x) => Object.values(x.registro || {}).some((y) => y?.movida === iso) || tocaPorRegla(x, iso);
  if (enPausa(r, iso) || !cae(r)) return 'x';
  // Antes de que existiera el grupo, el paso era una rutina suelta. Si al grupo se le eligió un inicio posterior, cuenta desde ahí.
  if (grupo && (iso >= inicio || elegidoGrupo)) {
    if ((grupo.registro || {})[iso]) return 's';
    if (enPausa(grupo, iso) || !cae(grupo)) return 'x';
  }
  if (!grupo && r.regla?.clase === 'bloque' && iso < hoy) return 'h';
  return iso === hoy ? 'p' : 'n';
}
// Un grupo: hecho si se hicieron todos los pasos que tocaban; 'm' (a medias) si se hicieron algunos.
export function estadoGrupo(g, pasos, iso, hoy) {
  if (iso > hoy) return 'f';
  const tocan = pasos.map((p) => estadoDia(p, iso, hoy, g)).filter((e) => e !== 'x');
  if (!tocan.length) return 'x';
  const cuentan = tocan.filter((e) => e !== 's');
  if (!cuentan.length) return 's';
  if (cuentan.every((e) => e === 'h')) return 'h';
  if (iso === hoy) return 'p';
  return cuentan.includes('h') ? 'm' : 'n';
}
export const pasosDe = (g, tareas) => (g.pasos || []).map((id) => tareas.find((t) => t.id === id)).filter((p) => p?.estado === 'rutina');
// Cuántas se cumplieron de las que tocaban. A medias no suma como hecha.
export const contarDias = (dias) => ({ dias, hechas: dias.filter((e) => e === 'h').length, tocaban: dias.filter((e) => 'hnm'.includes(e)).length });
const ultimos7 = (hoy) => [-6, -5, -4, -3, -2, -1, 0].map((n) => isoMas(hoy, n));
export const semanaRutina = (r, hoy, grupo = null) => contarDias(ultimos7(hoy).map((iso) => estadoDia(r, iso, hoy, grupo)));
export function semanaGrupo(g, tareas, hoy) {
  const pasos = pasosDe(g, tareas);
  return contarDias(ultimos7(hoy).map((iso) => estadoGrupo(g, pasos, iso, hoy)));
}
// Las últimas 4 semanas, de lunes a domingo; la última es la de hoy.
export function cuatroSemanas(hoy) {
  const lunes = isoMas(hoy, -((diaSemana(hoy) + 6) % 7) - 21);
  return Array.from({ length: 28 }, (_, i) => isoMas(lunes, i));
}

// Minutos fijos por día (promedio de los próximos 7 días) de un conjunto de rutinas.
export function minutosFijos(rutinas, hoy) {
  let total = 0;
  for (let i = 0; i < 7; i++) {
    const iso = isoMas(hoy, i);
    for (const r of rutinas) if (!enPausa(r, iso) && !r.esGrupo && tocaPorRegla(r, iso)) { const h = horaRutina(r, iso); total += minutosBloque(h.hora, h.horaFin); }
  }
  return Math.round(total / 7);
}

// Momento del día según la hora de la regla.
export function momentoRutina(r, hoy) {
  if (enPausa(r, hoy)) return 'pausa';
  if (!r.hora) return 'sin';
  const m = aMin(r.hora);
  return m < 720 ? 'manana' : m < 1140 ? 'tarde' : 'noche';
}

// Rutinas (de la regla) que se pisan con esta algún día de los próximos 7.
export function choquesRutina(r, todas, hoy) {
  if (!r.hora) return [];
  const res = new Set();
  for (let i = 0; i < 7; i++) {
    const iso = isoMas(hoy, i);
    if (enPausa(r, iso) || !tocaPorRegla(r, iso)) continue;
    const a = horaRutina(r, iso);
    for (const o of todas) {
      if (o.id === r.id || enPausa(o, iso) || !o.hora || !tocaPorRegla(o, iso)) continue;
      const b = horaRutina(o, iso);
      if (!a.hora || !b.hora) continue;
      const [a1, a2] = [aMin(a.hora), a.horaFin ? aMin(a.horaFin) : aMin(a.hora) + 1];
      const [b1, b2] = [aMin(b.hora), b.horaFin ? aMin(b.horaFin) : aMin(b.hora) + 1];
      if (a1 < b2 && b1 < a2) res.add(o.titulo);
    }
  }
  return [...res];
}

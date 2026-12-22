// Destino sugerido para una idea de "A clasificar": el ámbito u objetivo más probable,
// según las palabras del título y a dónde fueron ideas parecidas antes. Lo usan la compu y el celular.

const VACIAS = new Set('para con sin por los las del una unos unas que como cuando donde este esta estos estas ese esa eso hay hacer ver ir dar mas muy todo toda todos todas algo nada desde hasta entre sobre tras antes despues hoy manana tarde noche'.split(' '));
const norm = (x) => (x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
// Palabras con algo de significado, reducidas a una raíz simple (sin plural ni terminación verbal corta).
export function palabras(titulo) {
  return norm(titulo).split(/[^a-z0-9ñ]+/).filter((w) => w.length >= 4 && !VACIAS.has(w)).map((w) => w.replace(/(es|s)$/, '').replace(/(ar|er|ir)$/, '').slice(0, 7));
}

// Devuelve { id, camino } o null.
export function sugerirDestino(titulo, tareas) {
  const clave = new Set(palabras(titulo));
  if (!clave.size) return null;
  const por = new Map(tareas.map((t) => [t.id, t]));
  const conHijas = new Set(tareas.filter((t) => t.padreId).map((t) => t.padreId));
  const esDestino = (t) => t && t.estado === 'activa' && !t.sistema && (t.objetivo || t.ambito || conHijas.has(t.id)) && t.tipo !== 'cita' && t.tipo !== 'info';
  const puntos = new Map();
  const sumar = (id, n) => { if (esDestino(por.get(id))) puntos.set(id, (puntos.get(id) || 0) + n); };
  const coinciden = (t) => palabras(t).filter((w) => clave.has(w)).length;
  for (const t of tareas) {
    if (esDestino(t)) { const c = coinciden(t.titulo) + coinciden(t.resultado || ''); if (c) sumar(t.id, 3 * c); }
    if (t.padreId && t.estado !== 'sin_clasificar' && t.estado !== 'descartada' && t.estado !== 'eliminada' && t.padreId !== 'sueltas') {
      const c = coinciden(t.titulo);
      if (c) sumar(t.padreId, 2 * c);
    }
  }
  let mejor = null;
  for (const [id, n] of puntos) if (!mejor || n > mejor.n || (n === mejor.n && profundidad(id, por) > profundidad(mejor.id, por))) mejor = { id, n };
  if (!mejor || mejor.n < 2) return null;
  return { id: mejor.id, camino: caminoDe(mejor.id, por) };
}
function profundidad(id, por) { let n = 0, t = por.get(id); while (t?.padreId && n < 20) { n += 1; t = por.get(t.padreId); } return n; }
export function caminoDe(id, por) {
  const partes = [];
  let t = por.get(id), n = 0;
  while (t && n < 20) { if (!t.sistema) partes.unshift(t.titulo); t = por.get(t.padreId); n += 1; }
  return partes.join(' › ');
}
// "hace 3 días" (o "de hoy") para la antigüedad de una idea.
export function antiguedad(creada, ahora = Date.now()) {
  const d0 = new Date(ahora); d0.setHours(0, 0, 0, 0);
  const dc = new Date(creada || ahora); dc.setHours(0, 0, 0, 0);
  const dias = Math.round((d0 - dc) / 864e5);
  return { dias, texto: dias <= 0 ? 'de hoy' : dias === 1 ? 'de ayer' : `hace ${dias} días`, vieja: dias >= 3 };
}

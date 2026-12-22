// Lógica pura: no toca la base de datos ni la pantalla.

export const DIA = 86400000;

export const hoyISO = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

// Días entre hoy y una fecha 'AAAA-MM-DD' (positivo = falta, negativo = pasó)
export function diasHasta(fechaISO) {
  const hoy = Date.parse(hoyISO());
  return Math.round((Date.parse(fechaISO) - hoy) / DIA);
}

export const ETIQUETAS = {
  proposito: {
    logro: 'Logro',
    mantenimiento: 'Mantenimiento',
    exploracion: 'Exploración',
    habito: 'Construcción de hábito',
    prevencion: 'Prevención',
    reactiva: 'Reactiva',
    espera: 'Espera',
    decision: 'Decisión',
    disfrute: 'Disfrute',
  },
  impulso: { con: 'Con impulso propio', sin: 'Sin impulso' },
  disparador: {
    fecha: 'Fecha',
    tiempo: 'Tiempo transcurrido',
    estado: 'Estado o necesidad',
    evento: 'Evento',
    ritmo: 'Ritmo fijo',
  },
  consecuencia: { gradual: 'Gradual', abrupta: 'Abrupta' },
  importancia: { 1: 'Baja', 2: 'Media', 3: 'Alta' },
};

// ---------- Sugerencia de clasificación a partir del texto ----------

const REGLAS = [
  { re: /\b(pagar|abonar|vence|vencimiento|factura|impuesto|cuota)\b/i,
    s: { proposito: 'mantenimiento', impulso: 'sin', disparador: 'evento', consecuencia: 'abrupta', divisible: false, minutos: 10 } },
  { re: /\b(turno|m[eé]dico|dentista|chequeo|control|backup|seguro)\b/i,
    s: { proposito: 'prevencion', impulso: 'sin', consecuencia: 'abrupta', divisible: false } },
  { re: /\b(llamar|telefonear|responder|contestar|mandar|enviar)\b/i,
    s: { divisible: false, minutos: 15 } },
  { re: /\b(leer|investigar|probar|explorar|curiosear)\b/i,
    s: { proposito: 'exploracion', divisible: true } },
  { re: /\b(decidir|elegir|definir si)\b/i, s: { proposito: 'decision' } },
  { re: /\b(esperar|seguimiento|reclamar)\b/i, s: { proposito: 'espera', divisible: false, minutos: 5 } },
  { re: /\b(limpiar|ordenar|lavar|regar|comprar)\b/i,
    s: { proposito: 'mantenimiento', impulso: 'sin', consecuencia: 'gradual' } },
];

export function sugerirClasificacion(titulo) {
  const base = { proposito: 'logro', impulso: 'sin', disparador: null, consecuencia: 'gradual', divisible: true, minutos: null, importancia: 2 };
  for (const regla of REGLAS) if (regla.re.test(titulo)) Object.assign(base, regla.s);
  return base;
}

// ---------- Árbol ----------

export function indexar(tareas) {
  const porId = new Map(tareas.map((t) => [t.id, t]));
  const hijas = new Map();
  for (const t of tareas) {
    const k = t.padreId ?? null;
    if (!hijas.has(k)) hijas.set(k, []);
    hijas.get(k).push(t);
  }
  return { porId, hijas };
}

export function ancestros(tarea, idx) {
  const camino = [];
  let actual = tarea.padreId ? idx.porId.get(tarea.padreId) : null;
  while (actual) {
    camino.unshift(actual);
    actual = actual.padreId ? idx.porId.get(actual.padreId) : null;
  }
  return camino;
}

export function descendientes(tarea, idx) {
  const res = [];
  const pila = [...(idx.hijas.get(tarea.id) || [])];
  while (pila.length) {
    const t = pila.pop();
    res.push(t);
    pila.push(...(idx.hijas.get(t.id) || []));
  }
  return res;
}

const viva = (t) => t.estado === 'activa';

export const hijasVivas = (tarea, idx) => (idx.hijas.get(tarea.id) || []).filter(viva);

// La importancia baja: una tarea vale al menos lo que vale el objetivo al que sirve.
export function importanciaEfectiva(tarea, idx) {
  let max = tarea.importancia || 1;
  for (const a of ancestros(tarea, idx)) max = Math.max(max, a.importancia || 1);
  return max;
}

export function progreso(tarea, idx) {
  const ds = descendientes(tarea, idx).filter((t) => t.estado !== 'descartada' && t.estado !== 'eliminada' && t.estado !== 'sin_clasificar');
  if (!ds.length) return null;
  return { hechas: ds.filter((t) => t.estado === 'completada').length, total: ds.length };
}

// ---------- Sesiones ----------

export function ultimaSesion(tareaId, sesiones) {
  let ultima = null;
  for (const s of sesiones) if (s.tareaId === tareaId && (!ultima || s.fin > ultima.fin)) ultima = s;
  return ultima;
}

export function ultimaActividad(tarea, sesiones) {
  const s = ultimaSesion(tarea.id, sesiones);
  return Math.max(tarea.creada, s ? s.fin : 0);
}

// ---------- Puntaje: importancia y consecuencia, nunca energía ----------

export function disponible(tarea) {
  return !tarea.desde || tarea.desde <= hoyISO();
}

export function puntaje(tarea, idx, sesiones) {
  const motivos = [];
  const imp = importanciaEfectiva(tarea, idx);
  let p = imp * 100;
  if (imp === 3) motivos.push(tarea.importancia === 3 ? 'importancia alta' : 'sirve a un objetivo importante');

  if (tarea.hasta) {
    const d = diasHasta(tarea.hasta);
    const factor = tarea.consecuencia === 'abrupta' ? 1.5 : 1;
    if (d < 0) { p += 90 * factor; motivos.push(`venció hace ${-d} día${d === -1 ? '' : 's'}`); }
    else if (d <= 10) { p += (60 - d * 6) * factor; motivos.push(d === 0 ? 'vence hoy' : `vence en ${d} día${d === 1 ? '' : 's'}`); }
  }

  // Lo que no tiene impulso propio recibe la urgencia que le falta.
  const dias = Math.floor((Date.now() - ultimaActividad(tarea, sesiones)) / DIA);
  const peso = tarea.consecuencia === 'abrupta' ? 3 : 2;
  p += Math.min(dias * peso, 60);
  if (dias >= 3) motivos.push(`sin tocar hace ${dias} días`);

  return { puntaje: p, motivos };
}

// Tareas que se pueden proponer: activas, disponibles, sin impulso propio y sin hijas vivas.
export function candidatas(tareas, idx) {
  // Un objetivo sin tareas adentro no se propone: primero hay que darle pasos.
  return tareas.filter((t) => viva(t) && !t.objetivo && t.impulso !== 'con' && disponible(t) && hijasVivas(t, idx).length === 0);
}

export function propuestasParaHueco(minutos, tareas, sesiones) {
  const idx = indexar(tareas);
  const res = [];
  for (const t of candidatas(tareas, idx)) {
    if (t.divisible === false) {
      if (t.minutos != null ? t.minutos > minutos : minutos < 15) continue;
    }
    const { puntaje: p, motivos } = puntaje(t, idx, sesiones);
    const ult = ultimaSesion(t.id, sesiones);
    res.push({
      tarea: t,
      puntaje: p,
      motivos,
      camino: ancestros(t, idx),
      accion: t.divisible === false ? 'Hacer' : 'Avanzar con',
      proximo: ult?.proximo || null,
    });
  }
  return res.sort((a, b) => b.puntaje - a.puntaje);
}

// El próximo paso sube: desde una tarea objetivo, el paso concreto más profundo y prioritario.
export function proximoPaso(tarea, tareas, sesiones) {
  const idx = indexar(tareas);
  let actual = tarea;
  for (;;) {
    const vivas = hijasVivas(actual, idx);
    if (!vivas.length) break;
    vivas.sort((a, b) => puntaje(b, idx, sesiones).puntaje - puntaje(a, idx, sesiones).puntaje);
    actual = vivas[0];
  }
  const ult = ultimaSesion(actual.id, sesiones);
  return { tarea: actual, texto: ult?.proximo || actual.titulo };
}

// ---------- Formato ----------

export function formatoMinutos(min) {
  const h = Math.floor(min / 60), m = min % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export function formatoFecha(ms) {
  return new Date(ms).toLocaleDateString('es-AR', { day: 'numeric', month: 'short' });
}

export function haceCuanto(ms) {
  const d = Math.floor((Date.now() - ms) / DIA);
  if (d <= 0) return 'hoy';
  if (d === 1) return 'ayer';
  return `hace ${d} días`;
}

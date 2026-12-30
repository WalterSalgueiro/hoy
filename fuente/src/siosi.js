// "Sí o sí hoy" y "Después": las dos tareas de hoy que se destacan en la lista, cada una en su lugar por hora.
// En la tarea se guarda siosi: { dia, orden }. Los lugares salen de ahí: la primera sin hacer es "Sí o sí hoy"
// y la segunda, "Después". Por eso al completar la primera la otra sube sola, y al destildarla vuelve a bajar.
import { esEvento } from './eventos.js';

export const NOMBRES = { uno: 'Sí o sí hoy', dos: 'Después' };
export const HORA_AVISO = '18:00'; // si a esa hora sigue sin hacer, avisa el celular
const orden = (a, b) => a.siosi.orden - b.siosi.orden;
const marcadas = (tareas, dia, estado) => tareas.filter((t) => t.estado === estado && t.siosi?.dia === dia && t.compromiso === dia && !esEvento(t)).sort(orden);

// { uno, dos, hechas } de ese día.
export function lugares(tareas, dia) {
  const [uno = null, dos = null] = marcadas(tareas, dia, 'activa');
  return { uno, dos, hechas: marcadas(tareas, dia, 'completada') };
}
export const lugarDe = (id, { uno, dos }) => (uno?.id === id ? 'uno' : dos?.id === id ? 'dos' : null);
// Las que quedaron sin hacer con la marca de su día: van primeras y se pregunta si hoy también.
export const quedaron = (tareas, hoy) => tareas.filter((t) => t.estado === 'activa' && t.siosi && t.siosi.dia === t.compromiso && t.compromiso < hoy && !esEvento(t))
  .sort((a, b) => b.compromiso.localeCompare(a.compromiso) || orden(a, b));
export const quedo = (t, hoy) => !!t.siosi && t.siosi.dia === t.compromiso && t.compromiso < hoy;
export const primeroLasMarcadas = (viejas, hoy) => {
  const antes = quedaron(viejas, hoy);
  return [...antes, ...viejas.filter((t) => !antes.includes(t))];
};

// Pone una tarea en un lugar. Devuelve { cambios: [{ id, … }], texto } con lo que se corre.
export function alMarcar(tareas, t, lugar, hoy) {
  const otras = marcadas(tareas, hoy, 'activa').filter((x) => x.id !== t.id);
  const enUno = lugar === 'uno' || !otras.length;
  const ordenes = tareas.filter((x) => x.id !== t.id && x.siosi?.dia === hoy).map((x) => x.siosi.orden);
  let n = ordenes.length ? Math.max(...ordenes) + 1 : 0;
  if (enUno && otras.length) {
    const sigue = otras[0].siosi.orden, antes = ordenes.filter((x) => x < sigue); // después de las ya hechas, antes de la que baja
    n = antes.length ? (Math.max(...antes) + sigue) / 2 : sigue - 1;
  }
  const salen = otras.slice(1);
  const partes = [`${NOMBRES[enUno ? 'uno' : 'dos']}: ${t.titulo}`];
  const estaba = lugarDe(t.id, lugares(tareas, hoy));
  if (enUno && otras[0] && estaba !== 'uno') partes.push(`"${otras[0].titulo}" baja a Después`);
  if (!enUno && estaba === 'uno') partes.push(`"${otras[0].titulo}" sube a Sí o sí hoy`);
  salen.slice(0, 1).forEach((x) => partes.push(`"${x.titulo}" vuelve a la lista`));
  return {
    cambios: [
      { id: t.id, siosi: { dia: hoy, orden: n }, ...(t.compromiso === hoy ? {} : { compromiso: hoy }), ...(t.desde && t.desde > hoy ? { desde: null } : {}) },
      ...salen.map((x) => ({ id: x.id, siosi: null })),
    ],
    texto: partes.join(' · '),
  };
}
// La palabra "SIOS" sola, al principio o al final de lo que se escribe, destaca la tarea y no queda en el nombre.
export function conSios(texto) {
  const x = (texto || '').trim();
  const titulo = (x.match(/^sios[\s,;:.–-]+(\S.*)$/i) || x.match(/^(.*[^\s,;:.–-])[\s,;:.–-]+sios$/i))?.[1];
  return titulo ? { titulo, marca: true } : { titulo: x, marca: false };
}
export const lugarLibre = (tareas, hoy) => (lugares(tareas, hoy).uno ? 'dos' : 'uno');
export const pista = (texto, tareas, hoy) => (conSios(texto).marca ? `★ ${NOMBRES[lugarLibre(tareas, hoy)]}` : '');
export const alQuitar = (t) => ({ cambios: [{ id: t.id, siosi: null }], texto: `Sin marca: ${t.titulo}` });

// Qué se ofrece para una tarea: [lugar, texto, elegido]. "Después" solo si ya hay otra en "Sí o sí hoy".
export function opciones(tareas, t, hoy) {
  if (t.estado !== 'activa' || esEvento(t)) return [];
  const l = lugares(tareas, hoy), actual = lugarDe(t.id, l);
  const hayOtra = [l.uno, l.dos].some((x) => x && x.id !== t.id);
  return [['uno', NOMBRES.uno, actual === 'uno'], ...(hayOtra || actual === 'dos' ? [['dos', NOMBRES.dos, actual === 'dos']] : [])];
}

// El orden del día es por hora. Las destacadas sin hora van primeras entre lo que no tiene hora.
export function enOrden(items, { uno, dos }, conHora) {
  const sinHora = [uno, dos].map((d) => d && items.find((t) => t.id === d.id && !conHora(t))).filter(Boolean);
  if (!sinHora.length) return items;
  const resto = items.filter((t) => !sinHora.includes(t)), corte = resto.findLastIndex(conHora) + 1;
  return [...resto.slice(0, corte), ...sinHora, ...resto.slice(corte)];
}
export const clase = (lugar) => (lugar ? ` ss-fila ss-${lugar}` : '');
export const punto = (lugar) => (lugar ? `<span class="ss-punto">${NOMBRES[lugar]}</span>` : '');
// Se pregunta arriba de Hoy.
export const pregunta = (viejas, { esc }) => viejas.map((t) => `<div class="ss-pregunta" data-pregunta="${t.id}">
      <span>Quedó sin hacer: <b>${esc(t.titulo)}</b><br>¿Hoy también es sí o sí?</span>
      <button type="button" data-a="siosiOtra" data-id="${t.id}" data-v="si">Sí</button><button type="button" data-a="siosiOtra" data-id="${t.id}" data-v="no">No</button>
    </div>`).join('');

// "Sí o sí hoy" y "Después": las dos tareas de hoy que van fijas arriba de todo.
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
export const alQuitar = (t) => ({ cambios: [{ id: t.id, siosi: null }], texto: `Sin marca: ${t.titulo}` });

// Qué se ofrece para una tarea: [lugar, texto, elegido]. "Después" solo si ya hay otra en "Sí o sí hoy".
export function opciones(tareas, t, hoy) {
  if (t.estado !== 'activa' || esEvento(t)) return [];
  const l = lugares(tareas, hoy), actual = lugarDe(t.id, l);
  const hayOtra = [l.uno, l.dos].some((x) => x && x.id !== t.id);
  return [['uno', NOMBRES.uno, actual === 'uno'], ...(hayOtra || actual === 'dos' ? [['dos', NOMBRES.dos, actual === 'dos']] : [])];
}

// Lo que va arriba de Hoy. tildar: la acción de la casilla; abrir: atributos del título; boton: el del cronómetro.
export function tarjetas({ uno, dos, hechas }, { esc, tildar, abrir, boton }) {
  const tarjeta = (t, lugar) => !t ? '' : `<div class="siosi ss-${lugar}" data-siosi="${t.id}">
      <button type="button" class="ss-caja" data-a="${tildar}" data-id="${t.id}" aria-label="Completar: ${esc(t.titulo)}"></button>
      <button type="button" class="ss-t" ${abrir(t)}><small>${NOMBRES[lugar]}</small><b>${esc(t.titulo)}</b></button>
      ${t.hora ? `<span class="ss-hora">${t.hora}</span>` : ''}${boton(t)}
    </div>`;
  const lista = hechas.map((t) => `<button type="button" class="ss-hecha" data-a="${tildar}" data-id="${t.id}" title="Volver a dejarla sin hacer" aria-label="Hecho: ${esc(t.titulo)}. Tocá para volver a dejarla sin hacer">✓ Hecho: ${esc(t.titulo)}</button>`).join('');
  return uno || lista ? `<section class="ss-arriba" aria-label="Lo primero de hoy">${lista}${tarjeta(uno, 'uno')}${tarjeta(dos, 'dos')}</section>` : '';
}
export const punto = (lugar) => (lugar ? `<span class="ss-punto">${lugar === 'uno' ? 'Sí o sí' : NOMBRES.dos}</span>` : '');
export const pregunta = (viejas, { esc }) => viejas.map((t) => `<div class="ss-pregunta" data-pregunta="${t.id}">
      <span>Quedó sin hacer: <b>${esc(t.titulo)}</b><br>¿Hoy también es sí o sí?</span>
      <button type="button" data-a="siosiOtra" data-id="${t.id}" data-v="si">Sí</button><button type="button" data-a="siosiOtra" data-id="${t.id}" data-v="no">No</button>
    </div>`).join('');

// Elegir y nombrar un día: los mismos atajos y el mismo formato en toda la aplicación (compu y celular).
import { isoMas } from './agenda.js';

const deHoy = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// "sáb 26 dic"; con el año, si no es el actual.
export const fechaDia = (iso) => {
  const txt = new Date(`${iso}T12:00`).toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/[.,]/g, '');
  return iso.slice(0, 4) === deHoy().slice(0, 4) ? txt : `${txt} ${iso.slice(0, 4)}`;
};
// "Hoy", "Mañana" o "sáb 26 dic".
export const nombreDia = (iso) => (iso === deHoy() ? 'Hoy' : iso === isoMas(deHoy(), 1) ? 'Mañana' : fechaDia(iso));
// Dentro de una frase: "hoy", "mañana" o "el sáb 26 dic".
export const enFrase = (iso) => (iso === deHoy() ? 'hoy' : iso === isoMas(deHoy(), 1) ? 'mañana' : `el ${fechaDia(iso)}`);

export const atajosDia = () => ['Hoy', 'Mañana', 'Pasado mañana'].map((nombre, n) => [nombre, isoMas(deHoy(), n)]);

// Fila de botones: Hoy, Mañana, Pasado mañana, Otro día… y, si corresponde, Sin fecha.
//   clase: la de los botones · elegido: el día marcado · valor: el que trae el calendario · sinFecha: si va ese botón.
export function chipsDia(clase, { elegido = null, valor = elegido, sinFecha = false } = {}) {
  const atajos = atajosDia(), otro = elegido && !atajos.some(([, iso]) => iso === elegido);
  return `${atajos.map(([t, iso]) => `<button type="button" class="${clase} ${iso === elegido ? 'on' : ''}" data-dia="${iso}">${t}</button>`).join('')}<label class="${clase} otro-dia ${otro ? 'on' : ''}"><span>${otro ? fechaDia(elegido) : 'Otro día…'}</span><input type="date" name="fecha" min="${deHoy()}" value="${valor || ''}" aria-label="Otro día" /></label>${sinFecha ? `<button type="button" class="${clase}" data-sinfecha>Sin fecha</button>` : ''}`;
}
// El día escrito al final: "Pedir presupuesto mañana", "Llamar el lunes" → { titulo, dia }. Null si no hay.
// Los días de la semana son siempre el próximo. "de mañana", "por la mañana" o "los lunes" no son un día para planificar.
const SEMANA = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
export function leerDia(texto) {
  const m = texto.trim().match(/^(.*?\S),?\s+(?:(?:para|el|este|próximo|proximo)\s+)*(hoy|pasado\s+mañana|pasado\s+manana|mañana|manana|domingo|lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado)$/i);
  if (!m || /(?:^|\s)(?:de|del|a|la|las|los|por|cada|todos|hasta|desde|antes)$/i.test(m[1])) return null;
  const que = m[2].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ');
  const n = { hoy: 0, manana: 1, 'pasado manana': 2 }[que] ?? ((SEMANA.indexOf(que) - new Date().getDay() + 6) % 7) + 1;
  return { titulo: m[1], dia: isoMas(deHoy(), n) };
}
// Marca otro día en la fila, sin redibujarla.
export function marcarDia(el, iso) {
  let atajo = false;
  el.querySelectorAll('button[data-dia]').forEach((b) => { const si = b.dataset.dia === iso; b.classList.toggle('on', si); atajo ||= si; });
  const otro = el.querySelector('.otro-dia');
  otro.classList.toggle('on', !atajo);
  otro.querySelector('span').textContent = atajo ? 'Otro día…' : fechaDia(iso);
}
// Una tarea de un día anterior que se hizo y no se marcó: cuenta en su día, con la hora en que terminaba o al final del día.
export const cuandoEra = (t) => new Date(`${t.compromiso}T${t.horaFin > t.hora ? t.horaFin : t.hora || '23:59'}:00`).getTime();
export const diaPasado = (iso) => (iso === isoMas(deHoy(), -1) ? 'ayer' : `el ${fechaDia(iso)}`);
// Al planificar no se eligen días que ya pasaron. "actual" es el que ya tenía, que se puede conservar.
export const yaPaso = (iso, actual = null) => !!iso && iso < deHoy() && iso !== actual;

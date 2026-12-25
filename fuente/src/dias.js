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
// Marca otro día en la fila, sin redibujarla.
export function marcarDia(el, iso) {
  let atajo = false;
  el.querySelectorAll('button[data-dia]').forEach((b) => { const si = b.dataset.dia === iso; b.classList.toggle('on', si); atajo ||= si; });
  const otro = el.querySelector('.otro-dia');
  otro.classList.toggle('on', !atajo);
  otro.querySelector('span').textContent = atajo ? 'Otro día…' : fechaDia(iso);
}
// Al planificar no se eligen días que ya pasaron. "actual" es el que ya tenía, que se puede conservar.
export const yaPaso = (iso, actual = null) => !!iso && iso < deHoy() && iso !== actual;

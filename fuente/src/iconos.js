// Íconos de los tipos de rutina, iguales en el celular y en la compu.
const svg = (dibujo) => `<svg class="ico-tipo" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${dibujo}</svg>`;
export const GRUPO = svg('<path d="M8 3h8"/><path d="M5.5 7h13"/><rect x="3" y="11" width="18" height="10" rx="2.5"/>');
export const HORARIO = svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>');
export const CARPETA = svg('<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2.5 3h7A2.5 2.5 0 0 1 21 10.5V17a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17z"/>');
export const SOSTENER = svg('<path d="M4 12a8 8 0 0 1 14-5l2 2M20 12a8 8 0 0 1-14 5l-2-2M20 4v5h-5M4 20v-5h5"/>');
export const SIN_DEFINIR = svg('<circle cx="12" cy="12" r="9" stroke-dasharray="3.5 3.5"/>');

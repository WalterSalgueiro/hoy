// Modo prueba: abrir la app con ?dia=AAAA-MM-DD hace que se comporte como si fuera ese día
// (misma hora del reloj). Sirve para probar lo que depende de la fecha sin esperar.
// Se importa antes que todo lo demás, porque cambia el reloj que usa toda la app.
const pedido = new URLSearchParams(location.search).get('dia');
export const MODO_PRUEBA = /^\d{4}-\d{2}-\d{2}$/.test(pedido || '') && !Number.isNaN(Date.parse(pedido)) ? pedido : null;

if (MODO_PRUEBA) {
  const DateReal = Date;
  const ahora = new DateReal();
  const objetivo = new DateReal(`${MODO_PRUEBA}T00:00:00`);
  objetivo.setHours(ahora.getHours(), ahora.getMinutes(), ahora.getSeconds(), ahora.getMilliseconds());
  const corrimiento = objetivo.getTime() - ahora.getTime();
  class DatePrueba extends DateReal {
    constructor(...args) {
      if (args.length) super(...args);
      else super(DateReal.now() + corrimiento);
    }
    static now() { return DateReal.now() + corrimiento; }
  }
  globalThis.Date = DatePrueba;
}

// Franja visible mientras dura el modo prueba.
export function franjaPrueba(extra = '') {
  if (!MODO_PRUEBA) return '';
  const d = new Date(MODO_PRUEBA + 'T12:00').toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'short' });
  const salir = location.pathname + location.hash;
  return `<div class="franja-prueba" role="status">
      <b>Modo prueba: ${d}</b>
      <span>Es una copia de tus datos: lo que cambies acá no toca los reales ni Drive.</span>
      ${extra}
      <a href="${salir}">Salir</a>
    </div>`;
}

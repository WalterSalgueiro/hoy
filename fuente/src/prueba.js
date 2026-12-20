// Modo prueba: abrir la app con ?dia=AAAA-MM-DD hace que se comporte como si fuera ese día
// (misma hora del reloj). Sirve para probar lo que depende de la fecha sin esperar.
// Se importa antes que todo lo demás, porque cambia el reloj que usa toda la app.
const params = new URLSearchParams(location.search);
const pedido = params.get('dia');
const pedidoHora = params.get('hora');
const hoyReal = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const diaValido = /^\d{4}-\d{2}-\d{2}$/.test(pedido || '') && !Number.isNaN(Date.parse(pedido));
export const HORA_PRUEBA = /^([01]\d|2[0-3]):[0-5]\d$/.test(pedidoHora || '') ? pedidoHora : null;
// ?dia= y/o ?hora= activan el modo prueba (solo hora: hoy a esa hora).
export const MODO_PRUEBA = diaValido ? pedido : HORA_PRUEBA ? hoyReal() : null;

if (MODO_PRUEBA) {
  const DateReal = Date;
  const ahora = new DateReal();
  const objetivo = new DateReal(`${MODO_PRUEBA}T00:00:00`);
  if (HORA_PRUEBA) {
    const [h, m] = HORA_PRUEBA.split(':').map(Number);
    objetivo.setHours(h, m, 0, 0); // arranca en esa hora y sigue corriendo
  } else {
    objetivo.setHours(ahora.getHours(), ahora.getMinutes(), ahora.getSeconds(), ahora.getMilliseconds());
  }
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
      <b>Modo prueba: ${d}${HORA_PRUEBA ? `, ${HORA_PRUEBA}` : ''}</b>
      <span>Es una copia de tus datos: lo que cambies acá no toca los reales ni Drive.</span>
      ${extra}
      <a href="${salir}">Salir</a>
    </div>`;
}

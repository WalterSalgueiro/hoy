// Celular: si la página se arma más ancha que la pantalla (por ejemplo, porque el navegador o la app
// instalada pide la versión de escritorio y no respeta la configuración para celular), se corrige sola:
// primero se vuelve a fijar el ancho de la pantalla; si el navegador no lo respeta, se agranda el contenido
// para que ocupe la pantalla como corresponde.
const tactil = () => matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
const anchoPantalla = () => Math.min(screen.width, screen.height) <= 600 && innerWidth > innerHeight ? Math.max(screen.width, screen.height) : screen.width;
const demasiadoAncho = () => tactil() && screen.width > 0 && document.documentElement.clientWidth > anchoPantalla() * 1.25;

export const diagnostico = () => ({
  ancho: document.documentElement.clientWidth,
  pantalla: `${screen.width}×${screen.height}`,
  dpr: devicePixelRatio,
  escala: window.visualViewport ? Math.round(visualViewport.scale * 100) / 100 : '-',
  zoom: document.documentElement.style.zoom || '1',
  instalada: matchMedia('(display-mode: standalone)').matches,
});

let anchoCorregido = 0;
// --zoom deja que el resto de la app descuente el agrandado donde el navegador mide sin él (altos de pantalla, teclado).
function agrandar(valor) {
  const html = document.documentElement;
  html.style.zoom = valor;
  if (valor) html.style.setProperty('--zoom', valor); else html.style.removeProperty('--zoom');
}

function corregir() {
  const html = document.documentElement;
  agrandar('');
  anchoCorregido = innerWidth;
  if (!demasiadoAncho()) return;
  const meta = document.querySelector('meta[name="viewport"]');
  meta?.setAttribute('content', `width=${anchoPantalla()}, initial-scale=1, minimum-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover`);
  requestAnimationFrame(() => setTimeout(() => {
    if (demasiadoAncho()) agrandar(String(Math.round((html.clientWidth / anchoPantalla()) * 100) / 100));
    anchoCorregido = innerWidth;
  }, 120));
}

corregir();
// El teclado solo cambia el alto: ahí no se toca nada, porque sacar y volver a poner el agrandado hace saltar la pantalla.
addEventListener('resize', () => {
  clearTimeout(corregir.t);
  corregir.t = setTimeout(() => { if (Math.abs(innerWidth - anchoCorregido) > 8) corregir(); }, 200);
});
addEventListener('orientationchange', () => setTimeout(corregir, 300));

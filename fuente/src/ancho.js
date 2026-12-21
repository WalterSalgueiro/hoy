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

function corregir() {
  const html = document.documentElement;
  html.style.zoom = '';
  if (!demasiadoAncho()) return;
  const meta = document.querySelector('meta[name="viewport"]');
  meta?.setAttribute('content', `width=${anchoPantalla()}, initial-scale=1, minimum-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover`);
  requestAnimationFrame(() => setTimeout(() => {
    if (demasiadoAncho()) html.style.zoom = String(Math.round((html.clientWidth / anchoPantalla()) * 100) / 100);
  }, 120));
}

corregir();
addEventListener('resize', () => { clearTimeout(corregir.t); corregir.t = setTimeout(corregir, 200); });
addEventListener('orientationchange', () => setTimeout(corregir, 300));

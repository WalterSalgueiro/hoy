// Modo claro, oscuro o automático del celular. Se guarda en ese teléfono; sin elegir, va en oscuro.
// movil.html aplica lo mismo antes de dibujar, para que no haya un destello de otro color al abrir.
const CLAVE = 'temaMovil';
export const TEMAS = [['claro', '☀', 'Claro', ''], ['oscuro', '🌙', 'Oscuro', ''], ['auto', '🌗', 'Automático', 'Sigue el modo del teléfono']];
const sistemaClaro = matchMedia('(prefers-color-scheme: light)');

let elegido = 'oscuro';
try { const g = localStorage.getItem(CLAVE); if (TEMAS.some(([v]) => v === g)) elegido = g; } catch {}

export const temaElegido = () => elegido;
function aplicar() {
  const claro = elegido === 'claro' || (elegido === 'auto' && sistemaClaro.matches);
  document.documentElement.classList.toggle('claro', claro);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', claro ? '#f4f6fa' : '#0f1115');
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', claro ? 'light' : 'dark');
}
export function elegirTema(v) {
  elegido = v;
  try { localStorage.setItem(CLAVE, v); } catch {}
  aplicar();
}
sistemaClaro.addEventListener('change', aplicar);
aplicar();

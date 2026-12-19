import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

// Dos páginas: el tablero (index.html) y la vista del celular (movil.html).
// base './' hace que los archivos compilados funcionen publicados en cualquier carpeta (por ejemplo, GitHub Pages).
// Número de versión: año_mes_día_hora_minuto (hora de Buenos Aires) del momento en que se arma la app.
const p = Object.fromEntries(
  new Intl.DateTimeFormat('es-AR', { timeZone: 'America/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date()).map((x) => [x.type, x.value])
);
const VERSION = `${p.year}_${p.month}_${p.day}_${p.hour}_${p.minute}`;

export default defineConfig({
  base: './',
  define: { __VERSION__: JSON.stringify(VERSION) },
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        movil: fileURLToPath(new URL('./movil.html', import.meta.url)),
      },
    },
  },
});

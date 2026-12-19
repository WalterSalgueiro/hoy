import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

// Dos páginas: el tablero (index.html) y la vista del celular (movil.html).
// base './' hace que los archivos compilados funcionen publicados en cualquier carpeta (por ejemplo, GitHub Pages).
export default defineConfig({
  base: './',
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        movil: fileURLToPath(new URL('./movil.html', import.meta.url)),
      },
    },
  },
});

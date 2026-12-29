# App de tareas — código

Esta carpeta tiene el código de la app. La raíz del repo es la versión publicada (la que se abre en el celular y en https://waltersalgueiro.github.io/hoy/).

## En una compu nueva (una sola vez)

1. Instalar [Git](https://git-scm.com/download/win) y [Node.js](https://nodejs.org) (versión LTS).
2. En una terminal, dentro de Documentos:
   ```
   git clone https://github.com/WalterSalgueiro/hoy.git
   ```
3. Abrir la carpeta `hoy\fuente` y hacer doble clic en `actualizar.bat`.

## Todos los días

Doble clic en `hoy\fuente\actualizar.bat`: trae los últimos cambios, instala lo que falte y abre la app en http://localhost:5173.

Los datos no están en el repo: viven en el navegador y se sincronizan con Supabase.

Para continuar el desarrollo, con cualquier IA o sin ella, empezá por `AGENTS.md`, en la raíz del repo.

# Hoy: guía para continuar la app con cualquier IA

Escrita el 29/12/2026 sobre el commit `4301db2` (versión publicada 2026_12_28_14_30).
Es para cualquier asistente (ChatGPT, Claude u otro) o persona que siga la app, sin depender de conversaciones anteriores.

## Antes de empezar

1. Leé esta guía, `PENDIENTES.md` y `como-se-trabaja.md`.
2. Leé la última entrada del "Protocolo y registro de traspasos" del Ecosistema de Autonomía Digital (Google Drive de Walter; es privado). Si otra IA está editando la app, no edites a la vez.
3. Traé la última versión de `main` y mirá los últimos commits.

Si no podés abrir alguna de estas fuentes, decilo antes de cambiar algo.

## Reglas de trabajo (las fija Walter)

1. Mientras se conversa sobre una mejora o un error, no se modifica la aplicación.
2. Cuando Walter cierra el tema, el cambio se anota en `PENDIENTES.md`, con el detalle de en qué consiste.
3. Los pendientes se incorporan solo cuando Walter dice "Ejecutar lista".
4. Antes de decidir sobre cuentas, seguridad, respaldos o infraestructura, consultá las "Instrucciones del Ecosistema".
5. Respondé en español. No afirmes que algo se probó o se publicó sin haberlo verificado.
6. El repositorio es público: nada de datos reales de Walter, contraseñas, claves secretas ni archivos de backup, tampoco en ejemplos o pruebas.

## Qué es la app

Organizador personal de tareas, rutinas, citas, listas y objetivos. Tiene dos páginas: el tablero de la compu (`index.html`) y la vista del celular (`movil.html`). Se abre en https://waltersalgueiro.github.io/hoy/.

La app no usa ninguna IA para funcionar. Depende de GitHub Pages (publicación), GitHub (inicio de sesión) y Supabase (datos y avisos).

Principios que guían las decisiones:

- No todas las tareas pesan lo mismo: la app da apoyo donde falta motivación.
- Se prioriza por importancia y consecuencia, nunca por energía.
- La acción genera motivación: pasos chicos y avance visible.
- La app no adivina la disponibilidad: el usuario es la autoridad sobre su tiempo.
- Estructura fija: ámbito → objetivo → tarea. Los títulos solo separan tareas. "Sin ámbito" es una categoría operativa.
- "Paso" se usa solo en los grupos de rutinas; en los objetivos se dice "tarea".

## Dónde está cada cosa

| Lugar | Qué es |
| --- | --- |
| raíz del repo | La versión publicada, ya compilada. No se edita a mano, salvo `config.js`. |
| `fuente/` | El código. Vite, JavaScript sin framework, Dexie y SortableJS. |
| `fuente/src/main.js` | Tablero de la compu |
| `fuente/src/movil.js`, `rutinas.js` | Vista del celular y su pestaña Rutinas |
| `fuente/src/mundo.js`, `objetivos.js` | Pantalla completa de un ámbito u objetivo, y pestaña Objetivos |
| `fuente/src/agenda.js` | Reglas de horarios, rutinas y cumplimiento |
| `fuente/src/foco.js`, `estructura.js`, `depende.js` | Riesgo de atraso, títulos y dependencias entre tareas |
| `fuente/src/siosi.js`, `siosi.css` | "Sí o sí hoy" y "Después": reglas, orden y aspecto en la compu y el celular |
| `fuente/src/eventos.js`, `listas.js`, `lista.js`, `crono.js`, `papelera.js` | Citas, listas reutilizables, notas con casillas, cronómetro y Papelera |
| `fuente/src/db.js` | Guardado en el navegador (IndexedDB) |
| `fuente/src/sync.js` | Sincronización con Supabase |
| `pruebas/` | Pruebas automáticas, con datos inventados |
| `fuente/supabase.sql`, `fuente/supabase/` | Tablas, permisos y función `avisos` |

Cada archivo empieza con un comentario que explica qué hace y sus reglas. Leelo antes de cambiarlo.

## Datos

- Cada tarea, sesión o imagen es una fila JSON en la tabla `registros` de Supabase, visible solo para su dueño. Ante dos versiones, gana la que tiene `actualizada` más reciente.
- Las rutinas y las listas también son registros de `tareas`, con `estado` `'rutina'` o `'lista'`.
- Lo borrado definitivamente deja un registro vacío con estado `'eliminada'`. No quites esas marcas: evitan que otro dispositivo lo reviva.
- La clave que figura en `sync.js` es la pública; lo que protege los datos son los permisos por fila (RLS). No los desactives.
- El plan gratuito de Supabase no hace copias automáticas. La app exporta un backup JSON a mano, que no incluye las imágenes. Pedile a Walter uno antes de cambiar la forma en que se guardan los datos.

## Correr, probar y publicar

```
cd fuente
npm install
npm run dev      # abre en http://localhost:5173
npm run build    # deja la versión compilada en fuente/dist
```

- **Modo prueba:** agregá `?dia=AAAA-MM-DD&hora=HH:MM` a la dirección. Trabaja sobre una copia y no toca los datos reales.
- **Pruebas automáticas:** `cd pruebas && node correr.mjs`. La instalación y el detalle están en `como-se-trabaja.md`.
- **Publicar:** solo con "Ejecutar lista" ya dicho, y con los pasos de `como-se-trabaja.md`. Código y versión compilada van a `main` en el mismo commit; GitHub Pages publica la raíz.
- **Volver atrás:** revertir ese commit y subirlo.
- **Función `avisos`:** no se actualiza al publicar la app. Usa código de `agenda.js`, `avisos.js`, `eventos.js`, `crono.js` y `siosi.js`; si un cambio en esos archivos afecta los avisos, hay que reinstalarla en Supabase.

## Al terminar

1. Tildá en `PENDIENTES.md` lo publicado, con la versión.
2. Contale a Walter qué cambió, qué se probó y con qué datos.
3. Si fue un avance importante, agregá una entrada al final del registro de traspasos: fecha e IA | tarea y estado | resultado y evidencia (commit) | pendiente o bloqueo | próximo paso y responsable. Releé el documento antes de escribir y no dupliques entradas.

# Cómo se prueba, se publica y se instala

Complementa a `AGENTS.md`. Escrito el 29/12/2026 sobre la versión 2026_12_28_14_30.

## Pruebas

Abren la app compilada en Chromium con datos inventados y una imitación de Supabase (`comun.js`). Nunca salen a internet ni tocan los datos de Walter. La carpeta `pruebas/` va en la raíz del repo, al lado de `fuente/`.

```
cd fuente  && npm install && npx vite build
cd ../pruebas && npm install && npx playwright install chromium   # una sola vez
node correr.mjs                             # todas (43, unos 3 minutos)
node correr.mjs mundo.js "hora.js cel"      # solo algunas
```

`correr.mjs` levanta la app en el puerto 4173, corre cuatro a la vez y muestra el detalle de las que fallan. Las capturas quedan en `/tmp/vid`; algunas pruebas dejan `.png` en su carpeta, que no se suben.

- **Sin navegador:** `reglas.mjs`, `regla.mjs`, `estructura.mjs`, `leerdia.mjs`, `motor.mjs` (el motor de los avisos).
- **Con parámetro:** `hora.js` y `orden.js` (`cel`, `compu`); `rutinas.js` (nada, `compu`, `claro`); `dias.js` (nada, `compu`); `tipos.js` (`oscuro`, `claro`, `compu`, `compuclaro`); `foco.js` (`oscuro`); `pasos.js` (`oscuro`, `movil`); `mundo.js` y `objetivos.js` (nada, `claro`).
- **Sin parámetro:** `movil`, `ficha`, `cinco`, `listas`, `modulo`, `papelera`, `grupo`, `teclado`, `nueve`, `sw`, `atras`, `tema`, `semana`, `tipos-ancha` (`.js`).

**Falla de a ratos:** `orden.js compu`, en "franja libre pone hora"; ya pasaba en versiones anteriores. Repetila sola antes de sospechar del cambio.
**Dependen del reloj:** varias usan la fecha y la hora reales; cerca de la medianoche de Buenos Aires pueden fallar.
Muchas buscan textos de la pantalla: si cambiás una palabra, actualizá la prueba. No las aflojes para que pasen.

## Compilar y publicar

Solo con la orden "Ejecutar lista". Desde la raíz del repo, en `main` y al día:

```
(cd fuente && npx vite build)
git status --short fuente/package-lock.json      # si aparece sin seguimiento, borrarlo: no se versiona
git rm -rq --cached assets && rm -r assets && cp -r fuente/dist/. .
git add -A && git status --short                 # revisar qué se sube
git commit -m "Qué cambia para Walter" && git push origin main
```

GitHub Pages publica en uno o dos minutos: confirmá que "deploy" terminó bien en los checks del commit. El número de versión es la hora de compilación y se ve al pie del celular. `config.js` y `sw.js` salen de `fuente/public/`: un cambio hecho solo en la raíz se pierde al publicar.

## Función `avisos` (Supabase, proyecto "hoy")

Hay que reinstalarla si cambian `supabase/avisos/*` o la parte de `agenda.js`, `avisos.js`, `eventos.js`, `crono.js` o `siosi.js` que usa. Está instalada la versión 4, del 29/12/2026. Los archivos se juntan en uno solo:

```
cd fuente && mkdir -p /tmp/av
cp supabase/avisos/index.ts supabase/avisos/motor.js src/{avisos,agenda,eventos,crono,siosi}.js /tmp/av/
npx esbuild /tmp/av/index.ts --bundle --format=esm --charset=utf8 "--external:npm:*" --outfile=/tmp/av/salida/index.js
```

1. Correr `node correr.mjs motor.mjs`.
2. Subir `salida/index.js` como función `avisos`, con entrada `index.js` y **verificación de JWT desactivada**: la llama el reloj de la base, que se identifica con el encabezado `x-reloj`. Hasta ahora se hizo con el conector de Supabase; por el panel o su CLI no está probado.
3. Un GET a la función tiene que devolver `{ "clave": … }`.

Las tablas y el reloj se crean con `supabase/avisos.sql`, que se puede repetir. La función genera sus claves de envío la primera vez y las guarda en `avisos_servidor`. No borrar esa fila: los celulares anotados dejarían de recibir avisos.

## Decisiones y trampas del código

- **El celular y la compu son dos apps** con código común. Una regla nueva va en el archivo compartido (`agenda.js`, `dias.js`, etc.), no en `main.js` y `movil.js` por separado.
- **La pantalla se redibuja entera** en cada cambio, y además sola cada cierto tiempo. Lo que tenga que sobrevivir (campo a medio escribir, cuadro abierto, arrastre) hay que conservarlo a propósito: ver `render()`.
- **Error conocido, sin corregir:** en el celular, el redibujado de cada 30 segundos corta el gesto de deslizar para eliminar (el botón "Eliminar" desaparece). Los avisos y el arrastre para ordenar sí lo tienen en cuenta. `papelera.js` espera para esquivarlo.
- **Todo cambio de datos debe poder deshacerse** y actualizar `actualizada`; si no, la otra pantalla lo pisa. En la compu: `registrar(...)` antes de guardar.
- **Cambiar la regla de una rutina** pasa por `alCambiarRegla`, que guarda la anterior en `reglasAntes` para no alterar el pasado. No escribir `regla` directamente.
- **Las fechas son texto `AAAA-MM-DD` en hora local.** No usar `toISOString()` sobre la hora actual: después de las 21 devuelve el día siguiente.
- **`compromiso`** es el día planificado, **`desde`** hasta cuándo está diferida y **`hasta`** la fecha límite.
- **Elegir fecha en el celular:** el calendario de Android avisa varias veces mientras se elige; por eso existe `empezarFecha`. No guardar en el primer aviso.
- **En la pantalla de un objetivo**, la ayuda del campo "Tarea nueva" ocupa lugar aunque no se vea; si se la quita, lo de abajo salta y se pierde el clic.

# Hoy: pendientes

Cambios acordados con Walter que todavía no están en la app. Se incorporan solo cuando dice "Ejecutar lista".
Esta es la lista vigente desde el 29/12/2026. Reemplaza a "Futuras actualizaciones" del documento "Visión de la app de tareas", que queda como historial.

- [x] **Listas (Súper, Farmacia…): casilla con ✓, editar y desactivar ítems, y títulos separadores (celular y compu).** Publicada el 1/1/2027, versión 2027_01_01_21_19.
  - **✓ significa "ya está",** igual que dentro de una tarea. Cada ítem lleva una casilla a la izquierda: vacía es que falta; con ✓ y el nombre más suave, que ya está. Se quita la etiqueta "falta".
  - **Lo cargado se conserva:** lo que hoy dice "falta" queda con la casilla vacía, y el resto, con ✓. Lo que se agrega entra con la casilla vacía.
  - "Desmarcar todo" pasa a ser "Tildar todo", y se suma "Destildar todo" para empezar de nuevo.
  - **⋯ en cada ítem:** "Cambiar nombre", "Desactivar" (o "Activar") y "Borrar".
  - **Desactivado:** queda en su lugar, atenuado y sin casilla. No se cuenta como que falta, "Tildar todo" y "Destildar todo" no lo tocan, y no aparece en las tareas que usan la lista. Se reactiva desde el ⋯ o al volver a agregarlo por el nombre.
  - **Títulos separadores:** botón "＋ Título" al lado de "Agregar" (por ejemplo, "Lácteos"). Se renombran, se arrastran y se borran como los ítems; al borrar uno, sus ítems quedan. No se cuentan. Dentro de una tarea se ven solo si tienen algo debajo.

- [x] **"Sin hacer": completar una tarea que se hizo y no se marcó (las dos vistas del celular y compu).** Publicada el 1/1/2027, versión 2027_01_01_21_19.
  - Casilla a la izquierda de cada tarea de "Sin hacer". Al tocarla, queda completada y sale de la lista.
  - **Cuenta como hecha el día en que estaba planificada, no hoy.** No suma en "Hecho hoy" y aparece en su fecha al ver todo lo completado en la compu.
  - **Hora:** si tenía horario, queda con esa hora; si no, al final de ese día.
  - **Aviso:** "Completada ayer: Comprar pilas", con Deshacer, que la devuelve a "Sin hacer".
  - Si era "Sí o sí hoy", también desaparece la pregunta "¿Hoy también es sí o sí?".
  - Si en realidad se hizo hoy, sigue como ahora: se pasa a hoy y se tilda en la lista del día.

- [x] **Avisos del celular: detectar que falta el permiso y decirlo (las dos vistas).** Publicada el 1/1/2027, versión 2027_01_01_21_19.
  - **Corrige un error:** si el celular pierde el permiso de notificaciones, o se instala la app en otro, "Avisarme en este celular" sigue prendido aunque los avisos no lleguen, y "Probar" solo dice "No se pudo mostrar el aviso".
  - **Al abrir la app** se revisa el permiso. Si los avisos están prendidos y falta, aparece en Hoy que dejaron de funcionar, con el botón "Permitir avisos".
  - **En el cuadro de Avisos:** dice que falta el permiso y muestra el mismo botón. Si Android ya no deja pedirlo, explica cómo activarlo: información de la app, Notificaciones, y también las de Chrome.
  - Al dar el permiso, el celular queda anotado para recibirlos con la app cerrada, sin apagar y prender el interruptor.
  - **"Probar"** dice el motivo real y qué hacer. Si la app todavía se está preparando, espera en lugar de fallar.

- [x] **Celular: deslizar una tarea a la derecha la pasa a mañana (en las dos vistas).** Publicada el 30/12/2026, versión 2026_12_30_19_28.
  - **Gesto:** en la lista de Hoy, al deslizar a la derecha aparece detrás "Mañana". Si se pasa un tercio del ancho y se suelta, la tarea se va a mañana, sin otro paso. Si se suelta antes, vuelve a su lugar. Deslizar a la izquierda sigue mostrando "Eliminar".
  - **Hora:** conserva el inicio y el fin. Sin hora, pasa sin hora.
  - **Aviso:** "Pasada para mañana, 16:00", con Deshacer.
  - **Si se superpone** con algo de mañana, se pasa igual y mañana se ve con el ⚠.
  - **"Sí o sí hoy" o "Después":** pierde la marca al pasar. Si era la primera, sube la segunda.
  - **Cronómetro en marcha en esa tarea:** se para y guarda el tiempo trabajado.
  - **No se mueven con el gesto** las rutinas (tienen "saltear") ni las citas e informaciones.
  - **Corrige un error:** la actualización de la pantalla cada 30 segundos corta el gesto si justo se está deslizando (hoy pasa con "Eliminar"). Tiene que esperar a que se suelte.

- [x] **Celular: mantener apretada una tarea y soltarla sin moverla abre el cuadro de horario (en las dos vistas).** Publicada el 30/12/2026, versión 2026_12_30_19_28.
  - Se abre directo el cuadro para elegir inicio y fin. Si la tarea ya tiene hora, abre el mismo cuadro para cambiarla; tocar la hora sigue funcionando.
  - **En la simple:** si se mantiene apretada y se mueve, cambia de lugar como hasta ahora; si se suelta en el mismo sitio, abre el horario.
  - **En la avanzada:** "+ hora" y los puntitos para arrastrar siguen igual.
  - **No cambian:** deslizar a los costados, y el ▶ apretado, que abre "Empecé hace…".

- [x] **Escribir "SIOS" al agregar una tarea de hoy la destaca (celular, en las dos vistas, y cuadro de Hoy de la compu).** Publicada el 30/12/2026, versión 2026_12_30_19_28.
  - **Cómo se escribe:** la palabra "SIOS" sola, en mayúsculas o minúsculas, al principio o al final. Se borra del nombre: "Pagar la luz sios" queda como "Pagar la luz".
  - **Dónde va:** a "Sí o sí hoy" si está libre; si está ocupado, a "Después". Si los dos están ocupados, entra en "Después" y la que estaba ahí vuelve a la lista común.
  - **Aviso:** muestra en qué lugar quedó, con Deshacer. Deshacer quita la marca (y devuelve la que salió), pero no borra la tarea.
  - **Mientras se escribe:** al reconocer la palabra, debajo aparece "★ Sí o sí hoy" o "★ Después", según adónde va.
  - **Solo para tareas de hoy:** en citas, informaciones u otro día no se aplica y la palabra queda en el nombre.

- [x] **Sacar el número de tareas con fondo azul (celular, en las dos vistas, y compu).** Publicada el 30/12/2026, versión 2026_12_30_19_28.
  - **Celular:** desaparece el número al lado del "+" en el título de Hoy.
  - **Compu:** desaparece el número de "Hecho hoy". El de "A clasificar" queda, porque cambia de color cuando alguna idea lleva 3 días o más.

- [x] **Celular: accesos directos en el ícono de la app para agregar.** Publicada el 30/12/2026, versión 2026_12_30_19_28.
  - Al mantener apretado el ícono de HOY aparece un menú con "Nueva tarea", "Nueva cita" y "Nueva información" (Chrome en Android muestra hasta tres). Donde el celular lo permita, cada una se puede arrastrar a la pantalla de inicio como un ícono aparte.
  - Al tocar uno, se abre la app con el cuadro de agregar listo en ese tipo y el cursor en el nombre. Se puede cambiar de tipo, como ahora. Al guardar o cerrar, queda en Hoy.
  - Van en `shortcuts` de `manifest-movil.webmanifest`, con íconos PNG. La app tiene que estar instalada desde Chrome, y el menú puede tardar en aparecer: Chrome revisa el cambio una vez por día y lo aplica con la app cerrada, cargando y con wifi. Si no aparece, desinstalar y volver a instalar.

- [x] **"Sí o sí hoy" y "Después": en su lugar por hora, destacadas solo por el aspecto (compu y las dos vistas del celular).** Publicada el 29/12/2026, versión 2026_12_29_19_28.
  - Reemplaza las tarjetas fijas de arriba. La lista queda siempre ordenada por hora y cada una aparece una sola vez, en el lugar que le toca.
  - Se distinguen por el recuadro, el color ámbar y la etiqueta: "Sí o sí hoy" con fondo y letra más grande, "Después" con borde fino.
  - **Con hora:** a la izquierda van el inicio, el fin y la duración, como en las demás. Conservan el ⚠ y el tiempo que falta.
  - **Sin hora:** van primeras entre las tareas sin hora.
  - **Al completarse:** se comportan como cualquier tarea hecha, sin el renglón "✓ Hecho: …" arriba; y el celular vuelve a abrir en la hora actual.
  - No cambian: cómo se marcan, que la segunda suba al completar la primera, la pregunta del día siguiente y el aviso de las 18:00.

- [x] **Reiniciar el cumplimiento de una rutina o de un grupo (compu y celular).** Publicada el 29/12/2026, versión 2026_12_29_15_13.
  - Nada anterior a "Empieza el" cuenta: ni lo hecho, ni lo salteado, ni lo pendiente. Esos días se ven como "no tocaba" en los últimos 7 días y en el calendario, y el cumplimiento arranca de cero. En un grupo vale también para sus pasos.
  - Corrige un error: hoy, al cambiar la fecha, los días hechos siguen sumando y los que quedaron a medias pasan a verse como hechos.
  - Botón "Reiniciar desde hoy" en cada grupo y en cada rutina suelta: pone hoy en "Empieza el", con Deshacer. Para otro día se sigue usando "Empieza el".
  - No se borra nada: lo tildado queda guardado y, si se vuelve a la fecha de antes, cuenta de nuevo.

- [x] **Vista simple del celular: ocultar las rutinas que solo ocupan horario (las que no se tildan).** Publicada el 29/12/2026, versión 2026_12_29_15_13.
  - Quedan ocultas todo el día, también mientras están en curso. En la vista avanzada se siguen viendo.
  - Su horario sigue ocupado: los huecos libres no lo cuentan. Con un bloque de 11:30 a 12:40 se ve "libre 10:45–11:30" y después "libre 12:40–19:30".
  - Los choques se siguen marcando: una tarea que se superpone con una de ellas conserva el ⚠.
  - El número al lado del "+" deja de contarlas en la vista simple.
  - Los avisos antes de empezar no cambian. No lleva botón para mostrarlas.

- [x] **"Sí o sí hoy": destacar una tarea de Hoy, y una segunda por debajo (compu y las dos vistas del celular).** Publicada el 29/12/2026, versión 2026_12_29_15_13.
  - **Dos lugares, una tarea en cada uno,** fijos arriba de todo en Hoy. "Sí o sí hoy": fondo y borde ámbar, letra más grande. "Después": debajo, borde ámbar fino, sin fondo; destaca menos que la primera y más que el resto.
  - **Cómo se marca:** desde la ficha de la tarea o con el clic derecho en la compu, eligiendo "Sí o sí hoy" o "Después". Si no estaba planificada para hoy, pasa a hoy.
  - **Si el primer lugar está ocupado,** la nueva entra ahí, la que estaba baja a "Después" y se avisa, con Deshacer. Si había otra en "Después", vuelve a la lista común.
  - **Al completar la primera,** la segunda sube sola a "Sí o sí hoy" y arriba queda, chico, "✓ Hecho: …". El segundo lugar queda libre. Si se completa antes la segunda, la primera sigue igual. Si se destilda la primera, vuelve a su lugar y la otra baja a "Después".
  - **Si tiene hora,** se ve arriba y también en su lugar del día.
  - **Si termina el día sin hacerse,** al día siguiente aparece primera en "Sin hacer de días anteriores", con la marca, y se pregunta si hoy también. No pasa sola. Vale para las dos.
  - **Recordatorio:** si a las 18:00 la "Sí o sí hoy" sigue sin hacer, un aviso en el celular, solo con los avisos activados. Requiere reinstalar la función `avisos`.

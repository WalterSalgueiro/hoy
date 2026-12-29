# Hoy: pendientes

Cambios acordados con Walter que todavía no están en la app. Se incorporan solo cuando dice "Ejecutar lista".
Esta es la lista vigente desde el 29/12/2026. Reemplaza a "Futuras actualizaciones" del documento "Visión de la app de tareas", que queda como historial.

- [ ] **"Sí o sí hoy" y "Después" debajo de la línea de la hora, sin duplicado (compu y las dos vistas del celular).**
  - **Lugar:** las dos van juntas, justo debajo de la línea roja, tengan hora o no. Si hay algo en curso, la línea cruza ese bloque y las dos quedan enseguida debajo. El lugar lo da la importancia y no la hora: una destacada de las 21:00 se ve antes que una cita de las 19:30.
  - **Sin duplicado:** cada una aparece una sola vez; ya no se repite en su horario.
  - **Con hora:** a la izquierda van el inicio, el fin y la duración, como en las demás tareas con hora. Conservan el ⚠ si se superponen con algo y el tiempo que falta. Sin hora, quedan sin esa columna.
  - **Huecos libres:** su horario sigue ocupado, aunque la tarjeta esté arriba.
  - **Si se le pasa la hora,** no se mueve de ahí y se marca como atrasada.
  - **"✓ Hecho: …"** también pasa debajo de la línea.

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

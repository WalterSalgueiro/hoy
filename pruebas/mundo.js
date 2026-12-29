const K = require('./comun.js'); const { srv, ver, dato } = K; const S = (x) => new Promise((r) => setTimeout(r, x));
const claro = process.argv[2] === 'claro', I = K.iso, hoy = I(), hora = new Date(`${hoy}T09:10:00-03:00`), a = hora.getTime() - 864e5;
const T = (id, titulo, x) => srv.filas.set(`tareas:${id}`, { user_id: 'U1', tabla: 'tareas', id, actualizada: a, modificado: new Date(a).toISOString().replace('Z', '000+00:00'), datos: { id, actualizada: a, titulo, creada: a, completada: null, notas: '', estado: 'activa', padreId: 'sueltas', ...x } });
srv.filas.clear(); K.semilla(); for (const k of [...srv.filas.keys()]) if (/tareas:(t1|t2|t3|r1)$|sesiones/.test(k)) srv.filas.delete(k);
const O = (id, t, x) => T(id, t, { objetivo: true, padreId: 'hogar', ...x });
O('coc', 'Renovar la cocina', { hasta: I(20), atraso: 1, resultado: 'La cocina está lista para usar.\n- Más lugar de guardado\n- Dentro del presupuesto', carpeta: 'https://drive.google.com/drive/folders/abc123', titulos: [{ id: 'mue', nombre: 'Muebles' }] });
T('c1', 'Medir el bajomesada', { padreId: 'coc', tituloId: 'mue', compromiso: hoy, orden: 1 }); T('c2', 'Elegir el color', { padreId: 'coc', tituloId: 'mue', orden: 2, minutos: 45 }); T('c3', 'Pedir tres presupuestos', { padreId: 'coc', tituloId: 'mue', orden: 3 }); T('c4', 'Comprar la grifería', { padreId: 'coc', orden: 4 });
T('ch', 'Buscar fotos', { padreId: 'coc', estado: 'completada', completada: a }); T('cr', 'Estudiar opciones', { padreId: 'coc', estado: 'rutina', regla: { frecuencia: 'diaria', clase: 'tilde', desde: I(-9) }, registro: { [I(-1)]: 'hecha' } });
O('luz', 'Instalación eléctrica', { padreId: 'coc' }); T('l1', 'Definir las luces', { padreId: 'luz', compromiso: I(9) }); O('ban', 'Arreglar el baño', { padreId: 'coc', resultado: 'Sin humedad' }); T('b1', 'Llamar al plomero', { padreId: 'ban' });
O('lav', 'Ordenar el lavadero', { resultado: 'Todo a mano' }); T('s1', 'Cambiar la lamparita', { padreId: 'hogar' }); T('ot', 'Trabajo largo', { compromiso: I(3), minutos: 480 }); T('ra', 'Planificar el menú', { padreId: 'alim', estado: 'rutina', regla: { frecuencia: 'semanal', dias: [0], clase: 'tilde', desde: I(-60) } });
(async () => {
  const b = await K.chromium.launch(), p = await K.pagina(b, 'compu', { hora, colorScheme: claro ? 'light' : 'dark', viewport: { width: 1440, height: 1000 } }, "localStorage.setItem('vistaObj','objetivos');");
  p.setDefaultTimeout(6000);
  const foto = (n) => p.screenshot({ path: `/tmp/vid/mu-${n}${claro ? '-c' : ''}.png` }), txt = (s) => p.locator(s).allInnerTexts().then((x) => x.join(' | ').replace(/\s+/g, ' ')), av = async () => (await S(150), txt('#deshacer.visible'));
  const arr = async (d, h, fy = 0.6) => { const x = await p.locator(d).first().boundingBox(), y = await p.locator(h).first().boundingBox(); await p.mouse.move(x.x + 60, x.y + x.height / 2); await p.mouse.down(); await p.mouse.move(x.x + 80, x.y + x.height / 2 + 9, { steps: 3 }); await p.mouse.move(y.x + 90, y.y + y.height * fy, { steps: 6 }); if (h.foto) await foto(h.foto); await p.mouse.up(); await S(350); };
  await foto('tab');
  ver('ámbito plegado muestra sus objetivos', await p.locator('.objetivo[data-id=hogar] .objetivo[data-id=lav]').isVisible());
  ver('sin "paso" en Objetivos', !/paso/i.test(await txt('.columna-obj')), await txt('.columna-obj'));
  // conversión
  ver('aviso de subobjetivos', /Quedan 2 subobjetivos/.test(await txt('.conv-aviso')));
  await p.click('.conv-aviso button'); await S(200); await foto('conv');
  ver('propuesta', /Pasa a ser un objetivo de Cuidado del Hogar/.test(await txt('.conv-fila[data-id=ban]')) && /Queda como título en "Renovar la cocina", con su tarea/.test(await txt('.conv-fila[data-id=luz]')), await txt('.conv-fila'));
  await p.click('.conv [data-si]'); await S(500);
  ver('conversión', /1 pasó a objetivo y 1 a título/.test(await av()) && !(await p.locator('.conv-aviso').count()), await av());
  await S(2500); ver('guardada', dato('ban').padreId === 'hogar' && dato('l1').padreId === 'coc' && dato('l1').tituloId === 'luz' && dato('coc').titulos.length === 2 && dato('luz').estado === 'descartada', [dato('l1'), dato('coc').titulos]);
  // entrar
  await p.locator('.objetivo[data-id=hogar]').first().scrollIntoViewIfNeeded(); await foto('tab-b');
  await p.locator('.objetivo[data-id=coc] .ob-nombre').first().click(); await S(600); await foto('obj');
  ver('detalles plegados', !/Se logra cuando/.test(await txt('.mu-cab'))); await p.click('[data-a=muDetalles]'); await S(200); await foto('det'); const cab = await txt('.mu-cab'); ver('fecha límite', /Fecha límite .* si se atrasa, /.test(cab), cab); ver('cabecera', /Renovar la cocina/.test(cab) && /faltan 20 días/.test(cab) && /Se logra cuando la cocina está lista para usar: más lugar de guardado y dentro del presupuesto\./.test(cab) && /Carpeta de Drive/.test(cab) && /Lo logré/.test(cab), cab);
  ver('solo ese mundo', !(await p.locator('.columnas').count()));
  ver('rutina, una línea', /La rutina que lo empuja últimos 7 días Estudiar opciones todos los días 1 de 6/.test(await txt('.mu-cols')), await txt('.mu-cols'));
  ver('casi lleno', (await txt('.mu-dh small.lleno')).includes('casi lleno') && await p.locator('.mu-dh small.lleno').count() === 1, await txt('.mu-dh'));
  ver('más adelante', /Definir las luces/.test(await txt('.mu-luego')));
  // nueva
  await p.fill('#mu-nuevo', 'Pedir muestras mañana'); ver('pista', /"Pedir muestras" para mañana/.test(await txt('#mu-pista'))); await p.keyboard.press('Enter'); await S(400);
  ver('tarea nueva en mañana', /Pedir muestras/.test(await txt(`.mu-d[data-dia="${I(1)}"]`)) && await p.evaluate(() => document.activeElement.id) === 'mu-nuevo');
  await p.fill('#mu-nuevo', 'Pintura:'); await p.keyboard.press('Enter'); await S(400); ver('título nuevo', /Pintura/.test(await txt('.mu-parte')) && /Enter guarda en Pintura/.test(await txt('#mu-pista')), await txt('.mu-parte'));
  await p.fill('#mu-nuevo', 'Elegir pintura'); await p.keyboard.press('Enter'); await S(400); ver('entra en el título', /Pintura \+ tarea × Elegir pintura/.test(await txt('.mu-grupo')), await txt('.mu-grupo'));
  // dependencias
  const t = (id) => `.mu-lista .mu-t[data-t="${id}"]`;
  await arr(t('c3'), t('c1')); ver('va después de una', /Va después de "Medir el bajomesada"/.test(await av()) && await p.locator(`${t('c3')} .mu-espera`).count() === 1, await av());
  await arr(t('c3'), t('c2')); ver('ofrece todas', /Que espere a todas/.test(await av())); await p.locator('#deshacer button', { hasText: 'todas' }).click(); await S(400);
  ver('marco', await p.locator('.mu-marco .mu-t').count() === 2 && await p.locator('.mu-marco + .mu-ram ' + '.mu-t[data-t=c3]').count() === 1); await foto('marco');
  await arr(t('c1'), t('c3')); ver('sin círculos', /quedarían esperándose/.test(await txt('#aviso')));
  await arr(t('c3'), `.mu-d[data-dia="${hoy}"]`, 0.2); ver('planifica y avisa', /Planificada para hoy · ⚠ antes va "Elegir el color"/.test(await av()), await av());
  await p.locator(`${t('c1')} .caja`).click(); await S(400); ver('una completada: todavía espera', await p.locator(`${t('c3')} .mu-espera`).count() === 1 && !(await p.locator('.mu-marco').count()));
  await p.locator(`${t('c2')} .caja`).click(); await S(400); ver('ya podés', /ya podés: "Pedir tres presupuestos"/.test(await av()) && await p.locator(`${t('c3')} .caja`).count() === 1, await av());
  // cuadro
  await p.locator(`${t('c4')} .mu-dia`).click(); await S(200); await foto('cuadro'); await p.locator('.mu-cuadro label', { hasText: 'Elegir pintura' }).click(); await S(400); ver('desde el cuadro', await p.locator(`${t('c4')} .mu-espera`).count() === 1 && /espera a: Elegir pintura/.test(await txt(t('c4')).then((x) => x)) || await p.locator(`${t('c4')} .mu-espera`).count() === 1, await txt(t('c4')));
  await p.locator('.mu-cuadro input[data-espera]:checked').click(); await S(400); ver('desmarcar libera', await p.locator(`${t('c4')} .caja`).count() === 1); await p.keyboard.press('Escape'); await S(200); ver('Esc cierra solo el cuadro', await p.locator('.mundo').count() === 1 && !(await p.locator('.mu-cuadro').count()));
  await p.locator(`${t('c4')} .mu-min`).click(); await p.keyboard.type('90'); await p.keyboard.press('Enter'); await S(400); ver('minutos', /1 h 30/.test(await txt(t('c4'))));
  // títulos
  await arr('.mu-parte[data-titulo=luz]', '.mu-parte[data-titulo=mue]', 0.1); ver('mover un título', (await txt('.mu-parte')).indexOf('Instalación') < (await txt('.mu-parte')).indexOf('Muebles') && !(await p.locator('.mu-parte input').count()), await txt('.mu-parte'));
  await p.locator('.mu-parte[data-titulo=mue] .mu-tn').click(); await p.keyboard.press('Control+A'); await p.keyboard.type('Mobiliario'); await p.keyboard.press('Enter'); await S(400); ver('renombrar', /Mobiliario/.test(await txt('.mu-parte')));
  await p.locator('.mu-parte[data-titulo=mue]').hover(); await p.locator('.mu-parte[data-titulo=mue] .mu-quitar').click(); await S(400); ver('quitar: la tarea queda', !/Mobiliario/.test(await txt('.mu-parte')) && await p.locator(t('c3')).count() === 1);
  await arr(t('c4'), '.mu-grupo:has([data-titulo=luz]) .mu-t', 0.1); ver('pasar a un título', await p.locator('.mu-grupo:has([data-titulo=luz]) ' + t('c4')).count() === 1, await av());
  await p.locator('.mundo [data-a=muHechas]').click(); await S(300); ver('hechas', /Buscar fotos/.test(await txt('.mu-t.hecha')));
  // ficha y clic derecho
  await p.locator(`${t('c3')} .mu-nom`).click(); await S(500); ver('ficha', await p.locator('.ficha').count() === 1); await p.keyboard.press('Escape'); await S(150);
  await p.locator(t('c3')).click({ button: 'right' }); await S(150); ver('clic derecho', await p.locator('.mf-acciones').count() === 1); await p.keyboard.press('Escape'); await S(150);
  // ámbito
  await p.keyboard.press('Escape'); await S(400); await foto('amb'); ver('Esc sube al ámbito', /Ámbito · un área/.test(await txt('.mu-cab')) && !/Casa en orden/.test(await txt('.mundo')));
  const am = await txt('.mu-cols'); ver('ámbito', /Para lograr 3 objetivos/.test(am) && /Para sostener/.test(am) && /Planificar el menú/.test(am) && /Cambiar la lamparita/.test(am) && /Sin humedad/.test(am), am);
  await p.locator('.mu-cols [data-a=objetivoNuevo]').click(); await p.keyboard.type('Pintar el frente'); await p.keyboard.press('Enter'); await S(600); await p.keyboard.press('Escape'); await S(400); ver('objetivo nuevo', /Pintar el frente/.test(await txt('.mu-obj')));
  await p.keyboard.press('Escape'); await S(400); ver('Esc vuelve al tablero', await p.locator('.columnas').count() === 1); await foto('tab2');
  // lo logré
  await p.locator('.ob[data-id=coc] .ob-nombre').click(); await S(500); await p.locator('.mu-accs [data-a=completarObjetivo]').click(); await S(200); await foto('logro'); ver('pregunta por las rutinas', /Quedan \d tareas/.test(await txt('.corte')) && /Pasa a Cuidado del Hogar/.test(await txt('.corte')), await txt('.corte'));
  await p.locator('.corte [data-si]').click(); await S(600); ver('logrado, vuelve al ámbito', /Ámbito/.test(await txt('.mu-estado')) && /su rutina pasó a Cuidado del Hogar/.test(await av()), await av());
  await S(2500); ver('rutina en el ámbito', dato('cr').padreId === 'hogar' && dato('cr').estado === 'rutina' && dato('coc').estado === 'completada'); 
  await p.locator('#deshacer button', { hasText: 'Deshacer' }).click().catch(() => p.keyboard.press('Control+Z')); await S(600);
  await p.setViewportSize({ width: 1000, height: 900 }); await S(200); ver('no se sale a 1000', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await foto('1000');
  K.fin(); await b.close(); process.exit(0);
})().catch((e) => { console.log('ERROR', e.message.slice(0, 700), K.errores); process.exit(1); });

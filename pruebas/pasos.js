const K = require('./comun.js'); const { ver, dato, srv } = K; const S = (x) => new Promise((r) => setTimeout(r, x)); require('fs').mkdirSync('/tmp/vid', { recursive: true });
const I = K.iso, hoy = I(), hora = new Date(`${hoy}T09:10:00-03:00`), a = hora.getTime() - 3 * 864e5, URLD = 'https://drive.google.com/drive/folders/1AbC_d';
const T = (id, titulo, x) => srv.filas.set(`tareas:${id}`, { user_id: 'U1', tabla: 'tareas', id, actualizada: a, modificado: new Date(a).toISOString().replace('Z', '000+00:00'), datos: { id, actualizada: a, titulo, creada: a, completada: null, notas: '', estado: 'activa', padreId: 'sueltas', ...x } });
srv.filas.clear(); K.semilla(); for (const k of [...srv.filas.keys()]) if (/tareas:(t1|t2|t3|r1|viaje|alim)|sesiones/.test(k)) srv.filas.delete(k);
const O = (id, t, x) => T(id, t, { objetivo: true, padreId: 'hogar', ...x });
O('cur', 'Terminar el curso', { hasta: I(9), atraso: 2, resultado: 'Certificado' }); T('c1', 'Entregar el trabajo final', { padreId: 'cur', compromiso: hoy, orden: 1 }); T('c2', 'Pedir el certificado', { padreId: 'cur', orden: 2 });
O('coc', 'Renovar la cocina', { resultado: 'Cocina lista', carpeta: process.argv[2] === 'movil' ? URLD : undefined }); O('mue', 'Muebles', { padreId: 'coc' }); T('m1', 'Mover la mesa', { padreId: 'mue', ...(process.argv[2] === 'movil' ? { compromiso: hoy } : {}) });
T('p1', 'Pagar cuenta', { padreId: 'eco', compromiso: hoy }); T('at', 'Tarea atrasada', { padreId: 'eco', compromiso: I(-2) }); T('su', 'Suelta', {}); T('di', 'Llevar al aeropuerto', { desde: I(6), padreId: 'eco' }); T('fu', 'Escribir correo', { padreId: 'cur', compromiso: I(3), hora: '10:30' });
(async () => {
  const parte = process.argv[2] || 'oscuro', b = await K.chromium.launch(); let n = 0;
  if (parte === 'movil') {
    const p = await K.pagina(b, 'movil', { hora, hasTouch: true, isMobile: true }); p.setDefaultTimeout(6000); const foto = () => p.screenshot({ path: `/tmp/vid/p-m${++n}.png` });
    await S(800);
    await p.locator('text=Mover la mesa').first().click(); await S(500); await foto();
    const l = p.locator('.hoja-ficha a.fi-fila'); ver('carpeta heredada', await l.getAttribute('href') === URLD && /Abrir en Drive · Renovar la cocina/.test(await l.innerText()), await p.locator('.hoja-ficha').innerText().catch(() => 'sin ficha'));
    await p.locator('.hoja-ficha [data-cerrar]').first().click(); await S(300); await p.locator('text=Pagar cuenta').first().click(); await S(500); ver('sin carpeta, nada', !(await p.locator('.hoja-ficha a.fi-fila').count()) && await p.locator('.hoja-ficha').count() === 1);
    ver('sin errores', !K.errores.length, K.errores); await b.close(); return K.fin();
  }
  const p = await K.pagina(b, 'compu', { hora, ...(parte === 'claro' ? { colorScheme: 'light' } : {}) }, "if(!localStorage.getItem('vistaObj'))localStorage.setItem('vistaObj','objetivos');localStorage.setItem('verDiferidas','1');"); p.setDefaultTimeout(6000);
  const foto = () => p.screenshot({ path: `/tmp/vid/p-${parte[0]}${++n}.png` }), f = (id) => p.locator(`.ob[data-id="${id}"]`), creada = (t) => [...srv.filas.values()].map((x) => x.datos).find((x) => x.titulo === t), on = () => p.locator('.fo-nuevo .on').innerText(), foco = () => p.evaluate(() => document.activeElement.id === 'paso-foco' && !document.activeElement.value);
  // + Paso
  ver('+ Paso en los dos', await f('cur').locator('[data-a=pasoFoco]').count() === 1 && await f('coc').locator('[data-a=pasoFoco]').count() === 1);
  await f('cur').locator('[data-a=pasoFoco]').click(); await S(300); ver('abre con foco', await foco()); ver('arranca sin día', await on() === 'Sin día');
  await p.keyboard.type('Pedir presupuesto mañana'); ver('reconoce el día', await on() === 'Mañana' && /"Pedir presupuesto" para mañana/.test(await p.innerText('.fo-nuevo p')), await p.innerText('.fo-nuevo')); await foto(); await p.keyboard.press('Enter'); await S(600); ver('sigue abierto', await foco() && await on() === 'Sin día');
  await p.keyboard.type('Revisar'); await p.click(`.fo-nuevo [data-dia="${I(2)}"]`); ver('botón', await p.inputValue('#paso-foco') === 'Revisar'); await p.keyboard.press('Enter'); await S(600);
  await p.keyboard.type('Leer el lunes'); await p.click('.fo-nuevo [data-sinfecha]'); ver('Sin día deja el texto', /"Leer el lunes" sin día/.test(await p.innerText('.fo-nuevo p'))); await p.keyboard.press('Enter'); await S(500);
  await p.fill('.fo-nuevo input[type=date]', I(20)); await p.fill('#paso-foco', 'Otro'); ver('otro día', /\d/.test(await on())); await f('cur').locator('[data-a=pasoFoco]').click(); await S(3200);
  ver('Listo guarda y cierra', !(await p.locator('.fo-nuevo').count()) && creada('Otro')?.compromiso === I(20), creada('Otro')); ver('guardados', creada('Pedir presupuesto')?.compromiso === I(1) && creada('Pedir presupuesto')?.padreId === 'cur' && creada('Revisar')?.compromiso === I(2) && creada('Leer el lunes') && !creada('Leer el lunes').compromiso, [creada('Pedir presupuesto'), creada('Leer el lunes')]);
  await f('coc').locator('[data-a=pasoFoco]').click(); await S(300); await p.keyboard.type('algo viernes'); await foto(); await p.keyboard.press('Escape'); await S(300); ver('Esc cierra sin guardar', !(await p.locator('.fo-nuevo').count()));
  // carpeta
  await f('coc').locator('.ob-nombre').click(); await S(400); ver('sin carpeta no hay botón', !(await p.locator('.con-carpeta').count()));
  await p.click('.mu-accs [data-a=editarT]'); await S(200); await p.fill('[name=carpeta]', 'https://docs.google.com/x'); await p.click('#confirmar .primario'); await S(200); ver('rechaza otro enlace', await p.locator('.ob-cuadro').count() === 1); await p.fill('[name=carpeta]', URLD); await foto(); await p.keyboard.press('Enter'); await S(3200);
  ver('guarda la carpeta', dato('coc').carpeta === URLD && !dato('coc').hasta, dato('coc')); ver('botón en el objetivo', await p.locator('.con-carpeta').getAttribute('href') === URLD); await p.locator('[data-a=salirMundo]').first().click(); await S(300);
  // pestaña Tareas
  await p.click('.pestana[data-v=tareas]'); await S(400); await foto(); const fila = (id) => p.locator(`.fila-tarea[data-drag-id="${id}"]`), dia = async (id) => (await fila(id).locator('.ft-dia').innerText()).trim();
  ver('días', await dia('p1') === 'hoy' && await dia('m1') === '+ día' && / 10:30$/.test(await dia('fu')) && await fila('at').locator('.ft-dia.atrasada').count() === 1, [await dia('p1'), await dia('m1'), await dia('fu'), await dia('at')]);
  ver('objetivo inmediato', await fila('m1').locator('.ft-obj').innerText() === 'Muebles' && /Cuidado del Hogar › Renovar la cocina › Muebles/.test(await fila('m1').locator('.ft-obj').getAttribute('title')) && /Economía/.test(await fila('p1').innerText()));
  ver('diferidas aparte y plegadas', !(await fila('di').count()) && /Diferidas\s*1/.test(await p.innerText('.ft-diferidas')));
  const num = async (v) => Number(await p.innerText(`.fr-chip[data-v=${v}] .seg-n`)); const total = await num('todas'); ver('cuentas', total === await p.locator('.fila-tarea').count() && (await p.locator('.fr-chip[data-v=vencen]').count()) === ([...srv.filas.values()].some((x) => x.datos.hasta && !x.datos.objetivo && x.datos.estado === 'activa') ? 1 : 0), [total, await p.locator('.fila-tarea').count(), await p.innerText('.fila-filtros')]);
  await p.click('.ft-diferidas button'); await S(300); ver('despliega', await fila('di').count() === 1 && await num('todas') === total && /\d/.test(await dia('di'))); await foto();
  await fila('m1').locator('.ft-dia').click(); await S(200); await p.locator('#selector-desde button', { hasText: 'Mañana' }).first().click(); await S(500); ver('cambia el día', await dia('m1') === 'mañana');
  await fila('di').locator('.ft-dia').click(); await S(200); ver('la diferida abre lo suyo', await p.locator('#selector-desde').count() === 1); await p.keyboard.press('Escape');
  await fila('m1').locator('[data-editable], .item-texto').first().click(); await S(600); const l = p.locator('.ficha a.fi-fila'); ver('ficha con carpeta heredada', await l.getAttribute('href') === URLD && /Renovar la cocina/.test(await l.innerText())); await foto(); await p.keyboard.press('Escape');
  await fila('m1').locator('.ft-obj').click(); await S(400); ver('filtra por objetivo', await p.locator('.fila-tarea').count() === 1); await p.click('[data-a=quitarFiltro]'); await S(300);
  const ord = () => p.$$eval('[data-lista=tareas] .fila-tarea', (x) => x.map((y) => y.dataset.dragId)), o1 = await ord(); const c1 = await fila(o1[0]).boundingBox(), c2 = await fila(o1[2]).boundingBox();
  await p.mouse.move(c1.x + 200, c1.y + 14); await p.mouse.down(); await p.mouse.move(c1.x + 200, c1.y + 40, { steps: 5 }); await p.mouse.move(c2.x + 200, c2.y + c2.height - 4, { steps: 12 }); await S(200); await p.mouse.up(); await S(600); const o2 = await ord(); ver('se arrastra', o2.join() !== o1.join() && o2.length === o1.length, [o1, o2]);
  // el que sigue
  for (const t of ['Pedir presupuesto', 'Revisar', 'Otro', 'Escribir correo']) { await p.locator('.fila-tarea', { hasText: t }).locator('.caja').click(); await S(500); }
  ver('con otro planificado no pregunta', !(await p.locator('#deshacer.con-opciones').count()), await p.innerText('#deshacer'));
  await p.locator('.fila-tarea', { hasText: 'Entregar el trabajo' }).locator('.caja').click(); await S(600); await foto(); const av = await p.innerText('#deshacer'); ver('ofrece el que sigue', /"Terminar el curso" sigue "[^"]+", sin día/.test(av) && /Planificar\s*Otra tarea\s*Deshacer/.test(av), av);
  await p.locator('#deshacer button', { hasText: 'Planificar' }).click(); await S(300); await foto(); await p.locator('#selector-desde button', { hasText: 'Mañana' }).first().click(); await S(500); await p.click('.pestana[data-v=objetivos]'); await S(300); ver('planificado', await p.locator('.ob.n2[data-id=cur], .ob.n1[data-id=cur]').count() === 1, await f('cur').innerText());
  await p.click('.pestana[data-v=tareas]'); await S(300); await p.locator('.fila-tarea', { has: p.locator('.ft-dia', { hasText: 'mañana' }) }).filter({ hasText: 'Terminar el curso' }).locator('.caja').click(); await S(500); await p.locator('#deshacer button', { hasText: /tarea/ }).click(); await S(500); ver('otro paso lleva al campo', await foco() && await f('cur').locator('.fo-nuevo').count() === 1); await foto();
  ver('no se sale', await p.$$eval('.lista-objetivos .ob-cab, .lista-objetivos .ob-cab > :not(.asa)', (x) => x.every((y) => y.scrollWidth <= y.clientWidth + 1 || getComputedStyle(y).display === 'inline' || y.matches('input'))));
  ver('sin errores', !K.errores.length, K.errores); await b.close(); K.fin();
})().catch((e) => { console.log('ERR', e.message.slice(0, 700), K.errores); process.exit(1); });

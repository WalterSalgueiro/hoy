const K = require('./comun.js'); const { ver, dato, srv } = K;
const S = (x) => new Promise((r) => setTimeout(r, x));
(async () => {
  K.semilla();
  const hoy0 = new Date(); const hm = (d) => d.toLocaleTimeString('en-GB', { timeZone: 'America/Argentina/Buenos_Aires', hour: '2-digit', minute: '2-digit' });
  const hora = new Date(`${K.iso()}T15:00:00-03:00`), m = hora.getTime(), hoy = K.iso(), a = m - 3 * 864e5, MIN = 60000;
  const P = (tabla, id, datos) => srv.filas.set(`${tabla}:${id}`, { user_id: 'U1', tabla, id, actualizada: a, modificado: new Date(a).toISOString().replace('Z', '000+00:00'), datos: { id, actualizada: a, ...datos } });
  const T = (id, titulo, x) => P('tareas', id, { titulo, creada: a, completada: null, notas: '', estado: 'activa', padreId: 'hogar', ...x });
  const Se = (id, tareaId, inicio, fin, x = {}) => P('sesiones', id, { tareaId, inicio, fin, hecho: '', proximo: '', ...x });
  T('n1', 'Uno con notas', { compromiso: hoy, notas: 'hola', limite: 60, ordenHoy: 10 }); T('n2', 'Dos con casillas', { compromiso: hoy, notas: '- [ ] a\n- [x] b', ordenHoy: 11 });
  T('p1', 'Próxima', { compromiso: hoy, hora: '15:20', horaFin: '15:50', ordenHoy: 5 }); T('p2', 'Después', { compromiso: hoy, hora: '16:20', ordenHoy: 6 });
  T('c1', 'Cita pasada', { tipo: 'cita', fecha: hoy, inicio: '10:00', fin: '11:00' }); T('c2', 'Cita futura', { tipo: 'cita', fecha: hoy, inicio: '18:00', fin: '19:00', ordenHoy: 7 });
  T('v1', 'Vencida', { compromiso: hoy, hora: '12:00', horaFin: '12:30' }); T('h1', 'Ya hecha', { estado: 'completada', completada: m - 36e5, compromiso: hoy });
  Se('s-n1', 'n1', m - 200 * MIN, m - 180 * MIN); Se('s-ay', 'n1', m - 1440 * MIN, m - 1400 * MIN); Se('s-ay2', 'n1', m - 2880 * MIN, m - 2850 * MIN);
  Se('crono-n2-' + (m - 25 * MIN), 'n2', m - 25 * MIN, m - 1 * MIN);
  P('imagenes', 'im9', { tareaId: 'n1', nombre: 'x.png', creada: a, driveId: 'sb:U1/im9' }); P('imagenes', 'im8', { tareaId: 'n1', nombre: 'y.png', creada: a + 1, driveId: 'sb:U1/im8' });
  const b = await K.chromium.launch();
  const simple = "localStorage.setItem('vistaMovil','simple');";
  const q = await K.pagina(b, 'movil', { hora, hasTouch: true, isMobile: true, viewport: { width: 384, height: 820 } }, simple);
  const F = (id) => q.locator(`.tarea[data-id="${id}"]`);
  const pas = (await q.$$eval('.pasadas .titulo, .atrasadas .titulo', (e) => e.map((x) => x.textContent.trim()))).join('|');
  ver('oculta lo hecho y lo pasado', !/Cita pasada|Ya hecha/.test(pas) && /Vencida/.test(pas) && /Uno con notas/.test(pas), pas);
  ver('sin tirador', await q.locator('.asa').count() === 0);
  const n1 = q.locator('.pendientes .tarea[data-id=n1]');
  ver('sin 📝 ⏳ ⏱ ni imagen', !/📝|⏳|⏱/.test(await n1.innerText()) && await n1.locator('.chip-img').count() === 0, await n1.innerText());
  ver('queda ☑ 1/2', /☑ 1\/2/.test(await q.locator('.pendientes .tarea[data-id=n2]').innerText()));
  const cu = await q.$$eval('.tarea .cuenta', (e) => e.map((x) => x.closest('.tarea').dataset.id + ':' + x.textContent)); ver('pastilla: la próxima y las citas', cu.join() === 'p1:20′,c2:3h', cu);
  await q.screenshot({ path: '/tmp/vid/n-simple.png' });
  // apretada + arrastrar
  const cdp = await q.context().newCDPSession(q);
  const T_ = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const cen = async (l) => { const r = await l.boundingBox(); return [r.x + 130, r.y + r.height / 2]; };
  const orden = () => q.$$eval('.pendientes .tarea', (e) => e.map((x) => x.dataset.id));
  await q.locator('.pendientes .tarea[data-id=n2]').scrollIntoViewIfNeeded();
  let o1 = await orden(); let [x, y] = await cen(q.locator('.pendientes .tarea[data-id=n2]')); const [, y2] = await cen(n1);
  await T_('touchStart', x, y); await S(100); await q.clock.runFor(400); for (let i = 1; i <= 8; i++) { await T_('touchMove', x, y + (y2 - 25 - y) * i / 8); await q.clock.runFor(40); await S(30); } await T_('touchEnd'); await q.clock.runFor(500); await S(100);
  let o2 = await orden(); ver('apretada y arrastrada: reordena', o2.indexOf('n2') === o1.indexOf('n2') - 1, [o1, o2]); ver('al soltar no abre la ficha', await q.locator('#hoja-ficha').count() === 0);
  // apretar sin mover abre el horario; deslizar rápido = eliminar; mantener ▶ = empecé hace
  [x, y] = await cen(n1); await T_('touchStart', x, y); await S(50); await q.clock.runFor(500); await T_('touchEnd'); await q.clock.runFor(100); await S(150); ver('apretar y soltar abre el horario', await q.locator('#hoja-horario').count() === 1 && await q.locator('.hoja-fondo').count() === 1); await q.evaluate(() => document.getElementById('hoja-horario')?.remove());
  await q.clock.runFor(1000); await T_('touchStart', x, y); for (let i = 1; i <= 6; i++) { await T_('touchMove', x - 18 * i, y); await S(10); } await T_('touchEnd'); await S(100); ver('deslizar sigue eliminando', await q.locator('#fondo-borrar').count() === 1);
  await q.touchscreen.tap(100, 30); await q.clock.runFor(500);
  const sc = await q.evaluate(() => scrollY); [x, y] = await cen(q.locator('.pendientes .tarea[data-id=p2]'));
  for (const [v] of [[1]]) { await T_('touchStart', x, y); for (let i = 1; i <= 8; i++) { await T_('touchMove', x, y - 20 * i); await S(15); } await T_('touchEnd'); await S(300); ver('deslizar vertical desplaza', await q.evaluate(() => scrollY) !== sc || await q.evaluate(() => document.documentElement.scrollHeight <= innerHeight + scrollY + 2), sc); }
  await q.addStyleTag({ content: '[data-a=tema]{display:none!important}' }); await S(200); const pl = await n1.locator('.timer').boundingBox(); await T_('touchStart', pl.x + 15, pl.y + 15); await S(50); await q.clock.runFor(600); await T_('touchEnd'); await S(100); ver('▶ apretado: empecé hace', await q.locator('#hoja-empece').count() === 1);
  await q.tap('#hoja-empece [data-cerrar]'); await q.clock.runFor(1000);
  // ficha
  await n1.locator('.titulo').tap(); await S(200); ver('tocar el nombre abre la ficha', await q.locator('#hoja-ficha').count() === 1);
  await q.screenshot({ path: '/tmp/vid/n-ficha.png' });
  ver('más plegado', await q.locator('[data-posible]').count() === 0); await q.tap('[data-mas]'); ver('más abre', await q.locator('.fi-mas button').count() === 3); await q.screenshot({ path: '/tmp/vid/n-mas.png' });
  await q.locator('[data-ver-foto=im8]').tap(); await S(300); ver('imagen en grande', await q.locator('#visor').isVisible() && await q.evaluate(() => { const r = document.querySelector('#visor').getBoundingClientRect(); return !!document.elementFromPoint(200, 400).closest('#visor') && document.querySelector('.visor-tira').scrollLeft > 100; }));
  await q.goBack(); await S(200); ver('atrás: cierra la imagen, queda la ficha', await q.locator('#visor').count() === 0 && await q.locator('#hoja-ficha').count() === 1);
  await q.locator('[data-ver-foto=im9]').tap(); await S(200); await q.tap('.visor-cerrar'); await S(200); ver('× igual', await q.locator('#visor').count() === 0 && await q.locator('#hoja-ficha').count() === 1 && await q.evaluate(() => history.state?.capas === 2));
  // días anteriores
  await q.locator('.fi-antes > summary').tap(); await q.locator('.fi-dia-antes > summary').first().tap(); await S(100);
  ver('días anteriores', await q.locator('.fi-dia-antes').count() === 2, await q.locator('.fi-antes').innerText()); await q.locator('.fi-antes').scrollIntoViewIfNeeded(); await q.screenshot({ path: '/tmp/vid/n-antes.png' });
  await q.fill('[data-ses="s-ay"][data-campo=fin]', '15:10'); await q.locator('[data-ses="s-ay"][data-campo=fin]').blur(); await S(900); ver('corrige ayer', dato('s-ay', 'sesiones').fin === m - 1430 * MIN, dato('s-ay', 'sesiones')); ver('sigue desplegado', await q.locator('[data-ses="s-ay"][data-campo=fin]').isVisible());
  await q.tap('[data-borrar-ses="s-ay"]'); await S(900); ver('borra ayer', dato('s-ay', 'sesiones').borrada); await q.tap('#aviso-movil button'); await S(900); ver('deshace', !dato('s-ay', 'sesiones').borrada);
  // ▶ de la ficha con límite, descartar
  await q.tap('[data-timer-ficha]'); await S(200); await q.tap('#hoja-cuanto .primario'); await S(200); ver('ficha: corriendo', /Pausar/.test(await q.locator('.fi-hacer').innerText()));
  await q.clock.runFor(3 * MIN); await q.tap('.fi-cerrar'); await S(300); await q.screenshot({ path: '/tmp/vid/n-barra.png' });
  const ses = (t) => [...srv.filas.values()].filter((x) => x.tabla === 'sesiones' && x.datos.tareaId === t && !x.datos.borrada).map((x) => x.datos);
  await q.tap('[data-a=descartarCrono]'); await S(900); ver('descartado corriendo', !(await q.isVisible('#barra-crono')) && ses('n1').length === 3, ses('n1'));
  await q.tap('#aviso-movil button'); await S(300); ver('deshacer lo vuelve a correr', /Pausar/.test(await q.textContent('#barra-crono')));
  await q.tap('[data-a=barraPlay]'); await S(900); ver('pausado: guardado', ses('n1').length === 4); await q.tap('[data-a=descartarCrono]'); await S(900); ver('descartado en pausa', ses('n1').length === 3 && !(await q.isVisible('#barra-crono')));
  await q.tap('#aviso-movil button'); await S(900); ver('deshace en pausa', ses('n1').length === 4); await q.tap('[data-a=descartarCrono]'); await S(900);
  // retomado
  const an = ses('n2')[0]; await q.locator('.pendientes .tarea[data-id=n2] .timer').tap(); await S(200); await q.clock.runFor(2 * MIN); await q.tap('[data-a=descartarCrono]'); await S(900);
  ver('retomado: conserva lo anterior', ses('n2').length === 1 && ses('n2')[0].fin === an.fin && !ses('n2')[0].pausas, ses('n2'));
  await q.clock.runFor(1000); await q.locator('.pendientes .tarea[data-id=n2] .timer').tap(); await S(200); await q.clock.runFor(2 * MIN); await q.tap('[data-a=barraPlay]'); await S(900); ver('tramo con pausa', ses('n2').length === 1 && ses('n2')[0].pausas?.length === 1, ses('n2'));
  // corregir fin: la pausa queda afuera
  await q.tap('[data-a=cerrarBarra]'); await q.clock.runFor(1000); await q.locator('.pendientes .tarea[data-id=n2] .titulo').tap(); await S(200); await q.fill('.fi-tramo [data-campo=fin]', '14:45'); await q.locator('.fi-tramo [data-campo=fin]').first().blur(); await S(400);
  ver('pausa afuera no descuenta', /10′/.test(await q.locator('.fi-tramo .fi-dur').first().innerText()) && await q.locator('.fi-pausas').count() === 0, await q.locator('.fi-tramos').innerText());
  await q.tap('[data-completar]'); await S(900); ver('completar desde la ficha', dato('n2').estado === 'completada' && await q.locator('#hoja-ficha').count() === 0 && await q.locator('.tarea[data-id=n2]').count() === 0); await q.tap('#aviso-movil button'); await S(900); ver('deshace completar', dato('n2').estado === 'activa');
  await q.locator('.pendientes .tarea[data-id=n2] .titulo').tap(); await S(200); await q.tap('[data-eliminar]'); await S(900); ver('eliminar desde la ficha', dato('n2').estado === 'descartada'); await q.tap('#aviso-movil button'); await S(900); ver('deshace eliminar', dato('n2').estado === 'activa');
  await q.context().close();
  // compu
  const c = await K.pagina(b, 'compu', { hora });
  const cr = c.locator('.columna-hoy [data-drag-id=n2] .crono');
  await cr.click(); await S(300); await c.clock.runFor(2 * MIN); await c.locator('.columna-hoy').screenshot({ path: '/tmp/vid/n-compu.png' });
  await c.click('.crono-x'); await S(400); ver('compu: descarta', await c.locator('.crono.on').count() === 0); await c.click('#deshacer button'); await S(400); ver('compu: deshace', await c.locator('.crono.on').count() === 1);
  await c.locator('.crono.on').click(); await S(400); const n0 = ses('n2').length; await c.clock.runFor(2000); await S(900); const n1_ = ses('n2').length; await c.click('#deshacer button'); await S(200); await c.clock.runFor(3000); await S(900); console.log('compu tramos', n0, n1_, ses('n2').length); ver('compu: descarta al pausar', ses('n2').length === n1_ - 1);
  await c.locator('.columna-hoy [data-drag-id=n1] [data-a=ficha]').first().click(); await S(400); await c.locator('.fi-dia summary').first().click();
  await c.fill('.fi-dia [data-ses="s-ay"][data-campo=inicio]', '15:05'); await c.locator('.fi-dia [data-ses="s-ay"][data-campo=inicio]').blur(); await S(400); ver('compu: corrige ayer', /5 m/.test(await c.locator('.fi-dia').first().innerText()), await c.locator('.fi-dia').first().innerText());
  await c.screenshot({ path: '/tmp/vid/n-compu2.png' });
  await c.click('.fi-dia [data-borrar-ses="s-ay"]'); await S(400); ver('compu: borra ayer', await c.locator('[data-ses="s-ay"]').count() === 0); await c.clock.runFor(2500); await S(600); const bo = dato('s-ay', 'sesiones').borrada; await c.click('#deshacer button'); await S(300); await c.clock.runFor(2500); await S(600); ver('compu: deshace borrar', bo && !dato('s-ay', 'sesiones').borrada, dato('s-ay', 'sesiones'));
  await b.close(); K.fin();
})().catch((e) => { console.log('ERR', e.message.slice(0, 700), K.errores); process.exit(1); });

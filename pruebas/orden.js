const K = require('./comun.js'); const { ver, dato, srv } = K; const S = (x) => new Promise((r) => setTimeout(r, x));
const hoy = K.iso(), hora = new Date(`${hoy}T09:00:00-03:00`), m = hora.getTime(), a = m - 864e5; const ayer = K.iso(-1), antes = K.iso(-3);
const T = (id, titulo, x) => srv.filas.set(`tareas:${id}`, { user_id: 'U1', tabla: 'tareas', id, actualizada: a, modificado: new Date(a).toISOString().replace('Z', '000+00:00'), datos: { id, actualizada: a, titulo, creada: a, completada: null, notas: '', estado: 'activa', padreId: 'hogar', ...x } });
const R = (id, titulo, x, clase = 'tilde') => T(id, titulo, { estado: 'rutina', regla: { frecuencia: 'diaria', clase, desde: K.iso(-9) }, ...x });
function base() {
  srv.filas.clear(); K.semilla(); for (const k of [...srv.filas.keys()]) if (/tareas:(t1|t2|t3|r1)|sesiones/.test(k)) srv.filas.delete(k);
  T('x', 'Sin hora vieja', { compromiso: hoy, creada: a - 5000, ordenHoy: 0 }); T('g', 'Gimnasio', { compromiso: hoy, hora: '15:00', horaFin: '16:00', ordenHoy: 1 });
  T('d', 'Dentista', { tipo: 'cita', fecha: hoy, inicio: '11:30', fin: '12:00' }); T('l', 'Larga', { compromiso: hoy, hora: '10:00', horaFin: '11:20' }); T('c', 'Corta', { compromiso: hoy, hora: '10:00', horaFin: '10:20' });
  R('al', 'Almuerzo', { hora: '13:00', horaFin: '13:45' }, 'bloque'); R('de', 'Desayuno', { hora: '08:45', horaFin: '09:20' }, 'bloque'); R('ce', 'Pasado', { hora: '07:00', horaFin: '07:30' }, 'bloque'); R('ej', 'Ejercicio', { hora: '18:00', horaFin: '18:30', horasDia: { [hoy]: { hora: '18:10', horaFin: '18:30' } } });
  R('gr', 'Mañana', { esGrupo: true, pasos: ['p1', 'p2', 'p3'], hora: '09:30' }); R('p1', 'Preparar mate', {}); R('p2', 'Tomar vitaminas', {}); R('p3', 'Regar', {});
  T('v1', 'Vieja de ayer', { compromiso: ayer, hora: '10:00' }); T('v2', 'Vieja de antes', { compromiso: antes }); T('v3', 'Otra de antes', { compromiso: antes });
}
const f = (id) => (id.startsWith('r:') ? id.split(':')[1] : id);
async function celular(b) {
  base(); const o = { hora, hasTouch: true, isMobile: true, viewport: { width: 384, height: 820 } };
  const p = await K.pagina(b, 'movil', o, "localStorage.setItem('vistaMovil','simple');");
  const orden = async () => (await p.$$eval('.pendientes .tarea', (e) => e.map((x) => x.dataset.id))).map(f).join(); const txt = (s) => p.locator(s).first().innerText();
  ver('cel: por hora y sin hora al final', await orden() === 'gr,c,l,d,g,ej,x', await orden());
  ver('cel: sin objetivo', !/◎|Hogar/.test(await txt('.pendientes')), await txt('.pendientes')); ver('cel: rutina sin 🔁', !/🔁|solo hoy/.test(await txt('.pendientes')));
  ver('cel: las de solo horario no se ven', !/Almuerzo|Desayuno/.test(await txt('.pendientes'))); ver('cel: pasada oculta', !(await p.locator('text=Pasado').count()));
  const G = '.tarea[data-id^="r:gr"]'; ver('cel: grupo plegado', /0\/3 · Preparar mate/.test(await txt(G)) && !/vitaminas/.test(await txt(G)), await txt(G)); await p.screenshot({ path: '/tmp/vid/o1.png' });
  await p.tap(`${G} .gr-cab .caja`); await S(300); ver('cel: tilda el paso', /1\/3 · Tomar vitaminas/.test(await txt(G)), await txt(G)); await p.tap('#aviso-movil button'); await S(300); ver('cel: deshace', /0\/3 · Preparar/.test(await txt(G)));
  await p.tap(`${G} .gr-tit`); await S(200); ver('cel: abre los pasos', await p.locator('.gp').count() === 3); await p.screenshot({ path: '/tmp/vid/o2.png' }); await p.tap(`${G} .gr-tit`);
  // viejas
  ver('cel: 3 sin hacer', /3 sin hacer de días anteriores/.test(await txt('.viejas')), await txt('.viejas')); await p.tap('.vj-cab'); await S(200); await p.screenshot({ path: '/tmp/vid/o3.png' }); ver('cel: orden y objetivo', /◎ Cuidado del Hogar[\s\S]*Vieja de ayer[\s\S]*de ayer/.test(await txt('.viejas')));
  await p.tap('[data-a=viejaA][data-id=v2]:first-child'); await S(900); ver('cel: a hoy, primera sin hora', /ej,v2,x$/.test(await orden()) && dato('v2').compromiso === hoy, await orden()); await p.tap('#aviso-movil button'); await S(900); ver('cel: deshacer', dato('v2').compromiso === antes && /3 sin/.test(await txt('.viejas')));
  await p.locator('[data-elige=vieja][data-id=v3]').fill(K.iso(4)); await S(900); ver('cel: otro día', dato('v3').compromiso === K.iso(4));
  await p.tap('[data-a=viejaHora][data-id=v1]'); await S(200); await p.tap('[data-en="10"]'); await S(900); ver('cel: + hora la pasa a hoy', dato('v1').compromiso === hoy && dato('v1').hora === '09:10', dato('v1')); await p.tap('[data-a=viejaA][data-id=v2][data-v=""]'); await S(900); ver('cel: sin fecha y se va la línea', !dato('v2').compromiso && !(await p.locator('.viejas').count()));
  // nueva y cambio de hora
  const nueva = async (t) => { await p.tap('[data-a=agregar]'); await S(300); await p.locator('.hoja-fondo input[type=text], .hoja-fondo input:not([type])').first().fill(t); await p.keyboard.press('Enter'); await S(900); };
  await nueva('Nueva'); const N = [...srv.filas.values()].find((x) => x.datos.titulo === 'Nueva').id; ver('cel: nueva, primera sin hora', (await orden()).endsWith(`ej,${N},x`), await orden());
  // arrastre en simple: cambia de lugar sin tomar hora
  const cdp = await p.context().newCDPSession(p); const caja = async (s) => { await p.locator(s).first().scrollIntoViewIfNeeded(); return p.locator(s).first().boundingBox(); };
  const arr = async (de, y2) => { const r = await p.locator(de).first().boundingBox(); const x = r.x + r.width / 2; let y = r.y + r.height / 2; const t = (type, yy) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: yy }] }); await t('touchStart', y); await S(100); await p.clock.runFor(450); await S(100); for (let i = 1; i <= 14; i++) { await t('touchMove', y + (y2 - y) * i / 14); await S(25); await p.clock.runFor(30); } await S(200); await t('touchEnd'); await p.clock.runFor(700); await S(900); };
  await caja('.pendientes .tarea[data-id=x]'); const dg = await p.locator('.pendientes .tarea[data-id=g]').boundingBox(); await arr('.pendientes .tarea[data-id=x]', dg.y + 4);
  ver('cel: intercalada sin hora', /d,x,g/.test(await orden()) && !dato('x').hora && /\|11:30/.test(dato('x').trasHora), [await orden(), dato('x')]);
  const oo = await orden(); const dd = await p.locator('.pendientes .tarea[data-id=g]').boundingBox(); await arr('.pendientes .tarea[data-id=g]', dd.y - 150); ver('cel: con hora no se arrastra', await orden() === oo && dato('g').hora === '15:00', await orden());
  await p.locator('.tarea[data-id=l] .hora-cita').tap(); await S(300); await p.tap('[data-mas]'); await p.fill('#hoja-horario [name=ini]', '20:00'); await p.tap('#hoja-horario [type=submit]'); await S(900); ver('cel: cambia hora y se reordena', /ej,l,/.test(await orden()) && /d,x,g/.test(await orden()), await orden());
  await p.locator('.tarea[data-id=l] .hora-cita').tap(); await S(300); await p.tap('[data-sinhora]'); await S(900); ver('cel: sin la hora, primera', (await orden()).endsWith(`ej,l,${N}`), await orden());
  await p.tap('[data-a=cambiarVista]'); await S(400); await p.screenshot({ path: '/tmp/vid/o4.png', fullPage: true }); ver('avanzada: objetivo y tirador', /◎/.test(await txt('.pendientes')) && await p.locator('.tarea[data-id=g] .asa').count() === 0 && await p.locator('.tarea[data-id=x] .asa').count() === 1);
  ver('avanzada: línea fina', /13:00\s*Almuerzo · 45′\s*13:45/.test(await txt('.pendientes .tarea[data-id^="r:al"]')), await txt('.pendientes .tarea[data-id^="r:al"]')); ver('avanzada: en curso termina en', /termina en 20′/.test(await txt('.pendientes .tarea[data-id^="r:de"]')), await txt('.pendientes .tarea[data-id^="r:de"]'));
  // avanzada: sobre franja libre toma la hora
  const hu = '.hueco[data-hueco-ini="16:00"]'; await caja('.tarea[data-id=l]'); const h = await p.locator(hu).boundingBox(), as = await p.locator('.tarea[data-id=l] .asa').boundingBox();
  const t = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] }); const x0 = as.x + as.width / 2, y0 = as.y + as.height / 2; await t('touchStart', x0, y0); for (let i = 1; i <= 16; i++) { await t('touchMove', x0, y0 + (h.y + h.height * 0.55 - y0) * i / 16); await S(25); await p.clock.runFor(30); } await S(250); await t('touchEnd'); await p.clock.runFor(700); await S(900);
  ver('avanzada: franja libre pone hora', dato('l').hora === '16:00', [dato('l').hora, dato('l').trasHora, await orden()]); await p.tap('.pendientes .tarea[data-id^="r:al"] .ro-t'); await S(400); ver('avanzada: la línea abre la ficha', await p.locator('#hoja-ficha').count() === 1); await p.evaluate(() => document.getElementById('hoja-ficha')?.remove()); await p.context().close();
}
async function compu(b) {
  base(); const p = await K.pagina(b, 'compu', { hora, viewport: { width: 1440, height: 1100 } }); const H = '.columna-hoy [data-lista=hoy]';
  const orden = async () => (await p.$$eval(`${H} > [data-drag-id]`, (e) => e.map((x) => x.dataset.dragId))).map(f).join(); const fila = (id) => p.locator(`${H} > [data-drag-id="${id}"]`);
  ver('compu: por hora', await orden() === 'de,gr,c,l,d,al,g,ej,x', await orden()); ver('compu: sin botón ⇅', !(await p.locator('[data-a=ordenarPorHora]').count())); ver('compu: nombre nuevo', await p.locator('[title="Mostrar lo que ya pasó"]').count() === 1); await p.locator('.columna-hoy').screenshot({ path: '/tmp/vid/oc1.png' });
  await p.click('[data-a=verPasadas]'); await S(300); ver('compu: ocultar', await p.locator('[title="Ocultar lo que ya pasó"]').count() === 1 && await p.locator('.pasadas-hoy .rutina-bloque').count() === 1);
  await p.click(`${H} [data-drag-id^="r:al"] .ro-t`); await p.clock.runFor(400); await S(300); await p.screenshot({ path: '/tmp/vid/oc3.png' }); ver('compu: la línea abre la ficha', await p.locator('button:has-text("Solo bloque")').count() > 0); await p.keyboard.press('Escape'); await S(300); await p.keyboard.press('Escape');
  await p.fill('#ingreso-hoy', 'Nueva'); await p.keyboard.press('Enter'); await S(500); await p.clock.runFor(2500); await S(600); const N = [...srv.filas.values()].find((x) => x.datos.titulo === 'Nueva').id; ver('compu: nueva primera', (await orden()).endsWith(`ej,${N},x`), await orden());
  const arr = async (id, y2) => { await fila(id).scrollIntoViewIfNeeded(); const r = await fila(id).boundingBox(); const X = r.x + r.width * 0.55, Y = r.y + 8; const yy = await y2(); await p.mouse.move(X, Y); await p.mouse.down(); for (let i = 1; i <= 16; i++) { await p.mouse.move(X, Y + (yy - Y) * i / 16); await S(20); await p.clock.runFor(20); } await S(200); await p.mouse.up(); await S(300); await p.clock.runFor(2500); await S(900); };
  await arr('x', async () => (await fila('g').boundingBox()).y + 3); ver('compu: intercalada', /al,(x,g|g,x)/.test(await orden()) && !!dato('x').trasHora || dato('x').hora === '13:45', [await orden(), dato('x')]);
  await p.keyboard.press('Escape'); await S(200); const o = await orden(); await arr('g', async () => (await fila('c').boundingBox()).y); ver('compu: con hora no se mueve', await orden() === o, await orden());
  await arr(N, async () => { const h = await p.locator(`${H} .hueco[data-hueco-ini="16:00"]`).boundingBox(); return h.y + h.height * 0.6; }); ver('compu: franja libre pone hora', dato(N).hora === '16:00', [dato(N).hora, dato(N).trasHora, await orden()]); await p.locator('.columna-hoy').screenshot({ path: '/tmp/vid/oc2.png' });
}
(async () => { const b = await K.chromium.launch(); if (process.argv[2] !== 'compu') await celular(b); if (process.argv[2] !== 'cel') await compu(b); await b.close(); K.fin(); })().catch((e) => { console.log('ERR', e.message.slice(0, 700), K.errores); process.exit(1); });

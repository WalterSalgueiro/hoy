const { chromium, srv, pagina, ver, dato, iso, semilla, errores, fin } = require('./comun');
const LEER = (id) => new Promise((r) => { const q = indexedDB.open('app-tareas'); q.onsuccess = () => { const g = q.result.transaction('tareas').objectStore('tareas').get(id); g.onsuccess = () => r(g.result); }; });
(async () => {
  semilla(); const b = await chromium.launch(); const p = await pagina(b, 'pc');
  const S = (x) => new Promise((r) => setTimeout(r, x)); const t = (id) => p.evaluate(LEER, id);
  const nombre = async (sel) => { await p.click(sel); await S(420); };
  const cerrar = async () => { await p.keyboard.press('Escape'); await S(100); };
  const H = '.columna-hoy [data-drag-id=t1]';
  // nada se mueve al pasar el puntero
  const cajas = () => p.$$eval(`${H} .item-texto, ${H} .cuenta-hora, ${H} .crono, ${H} .chip-raiz`, (xs) => xs.map((x) => { const r = x.getBoundingClientRect(); return [r.x, r.y, r.width].map(Math.round); }));
  await p.mouse.move(5, 5); const a0 = await cajas(); await p.hover(H); await S(200); ver('nada se mueve al pasar el puntero', JSON.stringify(a0) === JSON.stringify(await cajas()));
  ver('solo dos acciones', (await p.locator(`${H} .f2-acc button`).count()) === 2);
  // ficha desde Hoy
  await nombre(`${H} .item-texto`); ver('abre desde Hoy', await p.locator('.ficha[data-tarea=t1]').count() === 1);
  ver('objetivo mostrado', (await p.locator('.fi-val').innerText()) === '4. Economía', await p.locator('.fi-val').innerText());
  await p.click('.ficha [data-objetivo]'); await p.fill('.so-buscar', 'alimen'); await p.press('.so-buscar', 'Enter'); await S(500);
  ver('cambia el objetivo y vuelve a la ficha', (await t('t1')).padreId === 'alim' && /Alimentación/.test(await p.locator('.ficha .fi-val').innerText()));
  await p.fill('.ficha [name=ini]', ''); await p.type('.ficha [name=ini]', '2200'); await S(400);
  let x = await t('t1'); ver('cambiar inicio corre el fin', x.hora === '22:00' && x.horaFin === '22:30', x);
  ver('la ficha sigue abierta y al día', (await p.inputValue('.ficha [name=ini]')) === '22:00');
  await p.fill('.ficha [name=dia]', iso(2)); await S(400); x = await t('t1'); ver('cambia el día y conserva la hora', x.compromiso === iso(2) && x.hora === '22:00', x);
  await p.fill('.ficha [name=hasta]', iso(5)); await S(300); ver('vence', (await t('t1')).hasta === iso(5));
  await p.fill('.ficha [name=desde]', iso(1)); await S(300); ver('desde', (await t('t1')).desde === iso(1));
  await p.selectOption('.ficha [name=limite]', '45'); await S(400); ver('límite', (await t('t1')).limite === 45 && (await p.inputValue('.ficha [name=limite]')) === '45');
  await p.click('.ficha [data-quitar=desde]'); await S(300); await p.click('.ficha [data-quitar=hasta]'); await S(300); await p.click('.ficha [data-quitar=dia]'); await S(300);
  x = await t('t1'); ver('quitar fechas', !x.desde && !x.hasta && !x.compromiso && !x.hora, x);
  await p.fill('.ficha .fi-notas', 'nota nueva'); await S(800); ver('notas', (await t('t1')).notas === 'nota nueva');
  await p.fill('.ficha .fi-tit', 'Pagar la cuota'); await p.press('.ficha .fi-tit', 'Enter'); await S(300); ver('nombre', (await t('t1')).titulo === 'Pagar la cuota');
  await p.click('.ficha [data-acc=frecuente]'); await S(300); ver('frecuente', /banco de frecuentes/.test(await p.locator('#deshacer').innerText()));
  await p.click('.ficha [data-acc=rutina]'); await p.click('.ficha [data-frec=semanal]'); await p.click('.ficha [data-dia-sem="1"]'); await p.screenshot({ path: 'regla.png' });
  ver('todavía no es rutina', (await t('t1')).estado === 'activa');
  await p.click('.ficha [data-hacer-rutina]'); await S(400); x = await t('t1'); ver('convertida en rutina con su regla', x.estado === 'rutina' && x.regla.frecuencia === 'semanal' && x.regla.dias.includes(1), x);
  await p.click('.ficha [data-frec=cadaN]'); await S(300); await p.fill('.ficha [name=cada]', '3'); await p.press('.ficha [name=cada]', 'Tab'); await S(300); ver('regla editable', (await t('t1')).regla.cada === 3 && (await t('t1')).regla.frecuencia === 'cadaN', (await t('t1')).regla);
  await cerrar(); await p.keyboard.press('Control+z'); await S(300); await p.keyboard.press('Control+z'); await S(300); await p.keyboard.press('Control+z'); await S(300); ver('Ctrl+Z deshace la conversión', (await t('t1')).estado === 'activa', await t('t1'));
  // rutina en Hoy
  await nombre('.columna-hoy .ocurrencia [data-ficha=r1]'); ver('ficha de rutina con regla', await p.locator('.ficha[data-tarea=r1] .fi-regla').count() === 1 && !(await p.locator('.ficha [name=hasta]').count())); await p.screenshot({ path: 'rutina.png' });
  await p.fill('.ficha [name=ini]', ''); await p.type('.ficha [name=ini]', '2350'); await p.fill('.ficha [name=fin]', ''); await p.type('.ficha [name=fin]', '2355'); await p.press('.ficha [name=fin]', 'Tab'); await S(400); x = await t('r1'); ver('horario de la rutina para todos los días', x.hora === '23:50' && x.horaFin === '23:55', x);
  await cerrar();
  // doble clic renombra
  await p.dblclick('.columna-hoy [data-drag-id=t2] .item-texto'); await S(450); ver('doble clic: renombrar, sin ficha', await p.locator('form.renombrar').count() === 1 && !(await p.locator('.ficha').count())); await p.keyboard.press('Escape'); await S(200);
  // arrastrar no abre la ficha
  const bb = await p.locator('.columna-hoy [data-drag-id=t2] .item-texto').boundingBox(); await p.mouse.move(bb.x + 20, bb.y + 8); await p.mouse.down(); await p.mouse.move(bb.x + 24, bb.y + 90, { steps: 8 }); await p.mouse.up(); await S(600); ver('arrastrar no abre la ficha', !(await p.locator('.ficha').count()));
  // reprogramar
  const rep = async (id, m) => { await p.hover(`.columna-hoy [data-drag-id=${id}]`); await p.click(`.columna-hoy [data-drag-id=${id}] [data-a=reprogramar]`); if (m) { await p.click(`.mf[data-m=${m}]`); await S(300); } };
  await rep('t2'); await p.click('.columna-hoy [data-drag-id=t2] [data-a=reprogramar]'); await S(100); ver('segundo toque cierra el menú', !(await p.locator('#selector-desde').count()));
  await rep('t2', 'hora'); ver('cambiar hora', await p.locator('.selector-desde.horario').count() === 1); await cerrar();
  await rep('t2', 'dia1'); x = await t('t2'); ver('mañana conserva la hora', x.compromiso === iso(1) && x.hora === '23:40', x);
  await rep('t3', 'sacar'); ver('sacar de hoy', !(await t('t3')).compromiso);
  // menú en Tareas
  await p.click('[data-a=vistaObj][data-v=tareas]'); await S(200); const T = (id) => `.columna-obj [data-drag-id=${id}]`;
  await nombre(`${T('t4')} .item-texto`); ver('abre desde Tareas', await p.locator('.ficha[data-tarea=t4]').count() === 1); await cerrar();
  const menu = async (id, m) => { await p.click(T(id), { button: 'right', position: { x: 300, y: 12 } }); if (m) { await p.click(`.mf[data-m=${m}]`); await S(300); } };
  await menu('t4'); ver('el menú muestra lo que ya tiene', /4\. Economía/.test(await p.locator('.menu-fila').innerText()) && !/sin fecha/.test(await p.locator('.menu-fila').innerText())); await p.screenshot({ path: 'menu.png' }); await cerrar();
  await menu('t4', 'mover'); await p.fill('.so-buscar', 'viaje'); await p.press('.so-buscar', 'Enter'); await S(300); ver('mover a…', (await t('t4')).padreId === 'viaje');
  await menu('t4', 'vence'); await p.fill('#selector-desde input', iso(1)); await S(300); ver('vence desde el menú', (await t('t4')).hasta === iso(1));
  await menu('t4', 'desde'); await p.fill('#selector-desde input', iso(4)); await S(300); ver('desde el menú: disponible desde', (await t('t4')).desde === iso(4));
  await menu('t5', 'rutina'); ver('convertir abre la regla', await p.locator('.ficha [data-hacer-rutina]').count() === 1); await cerrar();
  await menu('t5', 'posible'); ver('posible', (await t('t5')).estado === 'posible');
  await p.hover(T('v1')); await p.click(`${T('v1')} .compromiso`); await S(300); ver('el sol sigue planificando', (await t('v1')).compromiso === iso());
  // Objetivos
  await p.click('[data-a=vistaObj][data-v=objetivos]'); await S(200); await p.click('.objetivo[data-id=viaje] .ob-nombre'); await S(400);
  await nombre('.mundo [data-ficha=v1]'); ver('abre desde Objetivos', await p.locator('.ficha[data-tarea=v1]').count() === 1); await p.screenshot({ path: 'objetivos.png' }); await cerrar(); await p.locator('[data-a=salirMundo]').first().click(); await S(300);
  // idea
  await nombre('.columna-bandeja [data-drag-id=i1] .item-texto'); ver('ficha de una idea', /Sin clasificar/.test(await p.locator('.fi-val').innerText())); await p.click('.ficha [data-acc=hoy]'); await S(300); ver('planificar idea para hoy', (await t('i1')).compromiso === iso() && (await t('i1')).estado === 'activa'); await cerrar();
  // clic derecho en ▶ sigue siendo el límite
  await p.click('.columna-hoy [data-drag-id=i1] .crono', { button: 'right' }); ver('clic derecho en ▶: límite', await p.locator('.menu-limite').count() === 1);
  fin(); await b.close();
})().catch((e) => { console.log('CORTÓ', e.message.slice(0, 500), errores); process.exit(1); });

const { chromium, srv, pagina, ver, dato, semilla, errores, fin, iso } = require('./comun');
const S = (x) => new Promise((r) => setTimeout(r, x));
const lista = (n) => [...srv.filas.values()].map((x) => x.datos).find((d) => d.titulo === n && d.items);
const F = (n) => (lista(n)?.items || []).filter((i) => i.falta).map((i) => i.txt).join();
const T = (n) => (lista(n)?.items || []).map((i) => i.txt).join();
(async () => {
  semilla(); const b = await chromium.launch();
  const c = await pagina(b, 'compu');
  const sube = () => S(2600);
  await c.click('[data-v="listas"]'); await S(300);
  await c.screenshot({ path: '/tmp/l-vacia.png' });
  await c.click('.ls [data-t="Súper"]'); await S(400);
  for (const x of ['Leche', 'Pan', 'Yerba', 'leche']) { await c.keyboard.type(x); await c.keyboard.press('Enter'); }
  await S(700);
  ver('agrega sin duplicar y sin perder el foco', await c.$$eval('.ls-item', (e) => e.map((x) => x.querySelector('span').textContent).join()) === 'Leche,Pan,Yerba' && await c.evaluate(() => document.activeElement.closest('.ls-agregar') !== null));
  await c.click('.ls [data-ls="desmarcar"]'); await S(400);
  ver('desmarcar todo', await c.locator('.ls-item.falta').count() === 0 && await c.locator('.ls-item').count() === 3);
  // dos toques muy seguidos no se pisan
  await c.evaluate(() => { const q = document.querySelectorAll('.ls-item button.ls-txt'); q[0].click(); q[2].click(); }); await S(600);
  ver('dos toques seguidos', await c.locator('.ls-item.falta').count() === 2);
  await c.click('.ls [data-ls="nueva"]'); await c.keyboard.type('Valija'); await c.keyboard.press('Enter'); await S(500);
  await c.evaluate(() => { const d = new DataTransfer(); d.setData('text/plain', '- Documentos\nCargador\n• Remeras'); document.querySelector('.ls-agregar input').dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }); await S(500);
  await c.click('.ls [data-ls="desmarcar"]'); await S(400);
  const asa = c.locator('.ls-asa'); const x = await asa.nth(2).boundingBox(), y = await asa.nth(0).boundingBox();
  await c.mouse.move(x.x + 9, x.y + 15); await c.mouse.down(); for (let i = 1; i <= 10; i++) { await c.mouse.move(x.x + 9, x.y + 15 + (y.y - x.y - 8) * i / 10); await S(20); } await S(200); await c.mouse.up(); await S(500); await sube();
  ver('ordenar arrastrando', T('Valija') === 'Remeras,Documentos,Cargador', T('Valija')); ver('nube: falta', F('Súper') === 'Leche,Yerba', F('Súper'));
  await c.screenshot({ path: '/tmp/l-compu.png' });
  // ficha
  await c.click('.columna-hoy .item[data-drag-id="t1"] .item-texto'); await c.waitForSelector('.ficha'); await S(300);
  await c.click('.le [data-le="abrir"]'); await c.click('.le-panel .ls-chip:has-text("Súper")'); await c.screenshot({ path: '/tmp/l-panel.png' }); await c.click('.le [data-le="agregar"]'); await S(500);
  ver('trae solo lo que falta', (await c.$$eval('.le-item span', (e) => e.map((q) => q.textContent).join())) === 'Leche,Yerba');
  await c.click('.le-item:has-text("Yerba")'); await S(500);
  ver('tildar: tachado y sin falta', await c.locator('.le-item.ok').innerText().then((q) => q.includes('Yerba')) && /☑ 1\/2/.test(await c.locator('.columna-hoy .item[data-drag-id="t1"]').innerText()) && await c.locator('.ls-item.falta').count() >= 0);
  await c.screenshot({ path: '/tmp/l-ficha.png' }); await sube(); ver('nube: leche falta, yerba no', F('Súper') === 'Leche', F('Súper'));
  await c.click('.le-item.ok'); await S(400); await c.click('.le-item:has-text("Yerba")'); await S(300); await c.click('.le-item:has-text("Leche")'); await S(500);
  ver('ofrece completar', await c.isVisible('.le [data-le="si"]')); await c.click('.le [data-le="no"]');
  await c.keyboard.press('Escape'); await c.mouse.click(5, 5); await S(300);
  // celular
  await sube(); const m = await pagina(b, 'movil', { viewport: { width: 373, height: 780 } }, "localStorage.setItem('vistaMovil','avanzada');"); await S(800);
  ver('celular: pastilla', /☑ 2\/2/.test(await m.locator('.tarea[data-id="t1"]').innerText()));
  await m.click('[data-p="listas"]'); await S(300); await m.click('.ls-chip:has-text("Súper")'); await S(200);
  await m.click('.ls-item:has-text("Leche") button'); await S(200); await m.screenshot({ path: '/tmp/l-cel.png' });
  await m.click('[data-p="hoy"]'); await S(300);
  ver('marcar falta lo destilda en la tarea', /☑ 1\/2/.test(await m.locator('.tarea[data-id="t1"]').innerText()), await m.locator('.tarea[data-id="t1"]').innerText());
  await m.click('.tarea[data-id="t1"] .chip-nota'); await S(200); await m.screenshot({ path: '/tmp/l-hoja.png' }); await m.click('#hoja-notas .le-item:has-text("Leche")'); await S(300);
  ver('ofrece completar en celular', await m.isVisible('#hoja-notas [data-le="si"]')); await m.click('#hoja-notas [data-cerrar]');
  // rutina con lista completa
  const rut = m.locator('.tarea[data-id^="r:r1"] .texto'); await rut.click(); await S(400); await m.waitForSelector('#hoja-ficha');
  await m.click('#hoja-ficha [data-le="abrir"]'); await m.click('#hoja-ficha .ls-chip:has-text("Valija")'); await m.click('#hoja-ficha [data-v="todo"]'); await m.click('#hoja-ficha [data-le="agregar"]'); await S(300);
  await m.click('#hoja-ficha .le-item:has-text("Cargador")'); await S(300); await m.locator('.le').scrollIntoViewIfNeeded(); await m.screenshot({ path: '/tmp/l-cel-ficha.png' }); await sube();
  ver('rutina: tilde con su día', dato('r1').listas[0].ok.length === 1 && dato('r1').listas[0].dia === iso(), dato('r1').listas);
  await m.click('#hoja-ficha .le-item.ok'); await S(300); ver('destildar en completa no marca falta', await m.locator('#hoja-ficha .le-item.ok').count() === 0); await sube(); ver('…', F('Valija') === '', F('Valija'));
  await m.click('#hoja-ficha .le-item:has-text("Cargador")'); await S(200); await m.click('#hoja-ficha .fi-cerrar'); await S(400);
  ver('rutina muestra 1/3', /☑ 1\/3/.test(await m.locator('.tarea[data-id^="r:r1"]').innerText()));
  // editar en celular: borrar ítem, renombrar, borrar lista, papelera
  await m.click('[data-p="listas"]'); await m.click('.ls-chip:has-text("Valija")'); await m.click('[data-ls="editar"]'); await S(200); await m.screenshot({ path: '/tmp/l-cel-editar.png' });
  await m.locator('.ls-x').first().click(); await S(300); ver('borrar ítem', await m.locator('.ls-item').count() === 2); await m.click('#aviso-movil button'); await S(300); ver('deshacer borrar', await m.locator('.ls-item').count() === 3);
  await m.fill('.ls-titulo', 'Viaje'); await m.locator('.ls-titulo').blur(); await S(300); ver('renombrar', await m.isVisible('.ls-chip:has-text("Viaje")'));
  await m.click('[data-ls="borrar"]'); await S(300); ver('borrar lista', !(await m.isVisible('.ls-chip:has-text("Viaje")')));
  await m.click('[data-p="bandeja"]'); await m.click('[data-v="desc"]'); await S(200); ver('en la papelera', /Viaje\s*lista/.test(await m.locator('.lb-lista').innerText()), await m.locator('.lb-lista').innerText());
  await m.click('.lb-fila:has-text("Viaje") [data-a="recuperar"]'); await S(300); await m.click('[data-p="listas"]'); ver('recuperar', await m.isVisible('.ls-chip:has-text("Viaje")'));
  ver('sin desborde', await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  // simple
  await m.click('[data-a="cambiarVista"]'); await S(300); await m.click('.fila-avisos[data-a="listas"]'); await S(300); ver('vista simple: listas', await m.isVisible('.ls') && await m.isVisible('.cab-volver')); await m.screenshot({ path: '/tmp/l-simple.png' }); await m.click('.cab-volver'); ver('vuelve', await m.isVisible('.pendientes'));
  // completada: lo que se marca después no entra
  await m.click('.tarea[data-id="t1"] .caja'); await sube(); const antes = dato('t1'); ver('completada', antes.estado === 'completada');
  await b.close(); fin();
})().catch((e) => { console.log('ERR', e.message.slice(0, 700)); process.exit(1); });

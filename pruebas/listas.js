const { chromium, srv, pagina, ver, dato, semilla, errores, fin } = require('./comun');
const S = (x) => new Promise((r) => setTimeout(r, x));
const pegar = (l, txt) => l.evaluate((n, x) => { const d = new DataTransfer(); d.setData('text/plain', x); n.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }, txt);
const arrastrar = async (p, de, a) => { const x = await de.boundingBox(), y = await a.boundingBox(); await p.mouse.move(x.x + x.width / 2, x.y + x.height / 2); await p.mouse.down(); for (let i = 1; i <= 12; i++) { await p.mouse.move(x.x + x.width / 2, x.y + x.height / 2 + (y.y + y.height - x.y - x.height / 2 + 2) * i / 12); await S(25); } await S(200); await p.mouse.up(); await S(300); };
(async () => {
  semilla(); const b = await chromium.launch(); const p = await pagina(b, 'compu');
  const N = (id) => p.evaluate((i) => new Promise((ok) => { const r = indexedDB.open('app-tareas'); r.onsuccess = () => { const q = r.result.transaction('tareas').objectStore('tareas').get(i); q.onsuccess = () => { r.result.close(); ok(q.result.notas); }; }; }), id);
  const abrir = async (id) => { await p.click(`.columna-hoy .item[data-drag-id="${id}"] .item-texto`); await p.waitForSelector('.ficha'); await S(300); };
  await abrir('t1');
  await p.keyboard.type('Ir temprano'); await p.keyboard.press('Enter'); await p.keyboard.type('- Leche x2'); await p.keyboard.press('Enter'); await p.keyboard.type('Pan'); await p.keyboard.press('Enter'); await S(700);
  ver('guion y Enter', await N('t1') === 'Ir temprano\n- Leche x2\n- Pan', await N('t1'));
  await pegar(p.locator('.nl-campo'), 'Yerba\n- Queso\n\n• Sal'); await S(500);
  ver('pegar varias', await N('t1') === 'Ir temprano\n- Leche x2\n- Pan\n- Yerba\n- Queso\n- Sal', await N('t1'));
  await p.locator('.nl-pend .nl-caja').nth(1).click(); await S(300);
  ver('tildado al final', (await p.locator('.nl-hechos').innerText()).includes('Pan') && (await N('t1')).includes('- [x] Pan\n- Yerba'));
  ver('pastilla', /☑ 1\/5/.test(await p.locator('.columna-hoy .item[data-drag-id="t1"]').innerText()));
  await p.locator('.nl-pend textarea').nth(3).focus(); await p.keyboard.press('Alt+ArrowUp'); await S(200); await p.keyboard.press('Alt+ArrowUp'); await S(400);
  ver('Alt+↑ dos veces', await N('t1') === 'Ir temprano\n- Leche x2\n- [x] Pan\n- Sal\n- Yerba\n- Queso', await N('t1'));
  await arrastrar(p, p.locator('.nl-pend .nl-asa').nth(0), p.locator('.nl-pend .nl-item').nth(3)); await S(300);
  ver('arrastrar', await N('t1') === 'Ir temprano\n- Sal\n- [x] Pan\n- Yerba\n- Queso\n- Leche x2', await N('t1'));
  await p.screenshot({ path: 'l-compu.png' });
  await p.locator('.nl-hechos .nl-caja').click(); await S(300);
  ver('destildar vuelve a su lugar', (await p.locator('.nl-pend textarea').evaluateAll((x) => x.map((y) => y.value))).join() === 'Sal,Pan,Yerba,Queso,Leche x2');
  await p.locator('.nl-pend textarea').nth(0).fill('Sal fina'); await p.keyboard.press('Escape'); await S(400);
  ver('Esc guarda lo escrito', (await N('t1')).includes('- Sal fina'), await N('t1'));
  await abrir('t1');
  for (let i = 0; i < 5; i++) await p.locator('.nl-pend .nl-caja').first().click(); // seguidos, sin esperar
  await S(700); ver('tildes rápidos', (await N('t1')).match(/\[x\]/g)?.length === 5, await N('t1'));
  ver('pregunta y no completa sola', await p.locator('.nl-completa').isVisible());
  await p.click('[data-nl=destildar]'); await S(400); ver('destildar todo', await N('t1') === 'Ir temprano\n- Sal fina\n- Pan\n- Yerba\n- Queso\n- Leche x2', await N('t1'));
  // celular
  await S(3500); ver('subió', dato('t1').notas === await N('t1'), dato('t1').notas);
  const m = await pagina(b, 'movil', { hasTouch: true });
  await m.tap('.chip-nota[data-id=t1]'); await S(200); await m.locator('#hoja-notas .nl-pend .nl-item').nth(1).tap(); await S(1200);
  ver('celular: tocar tilda', dato('t1').notas.includes('- [x] Pan'), dato('t1').notas);
  ver('celular: pastilla', /☑ 1\/5/.test(await m.locator('.chip-nota[data-id=t1]').innerText()));
  await m.screenshot({ path: 'l-movil.png' });
  await arrastrar(m, m.locator('.nl-pend .nl-asa').nth(0), m.locator('.nl-pend .nl-item').nth(3)); await S(900);
  ver('celular: arrastrar', dato('t1').notas === 'Ir temprano\n- Yerba\n- [x] Pan\n- Queso\n- Leche x2\n- Sal fina', dato('t1').notas);
  await m.fill('#hoja-notas .nl-campo', 'Huevos'); await m.click('#hoja-notas [data-cerrar]'); await S(900);
  ver('celular: agregar sin Enter', dato('t1').notas.endsWith('- Huevos'));
  await p.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); dispatchEvent(new Event('focus')); });
  await p.waitForFunction(() => /Huevos/.test([...document.querySelectorAll('.nl-pend textarea')].map((x) => x.value).join()), null, { timeout: 70000 }).then(() => ver('la ficha abierta muestra lo del celular', true), () => ver('la ficha abierta muestra lo del celular', false));
  await m.tap('.chip-nota[data-id=t1]'); while (await m.locator('.nl-pend .nl-item').count()) { await m.locator('.nl-pend .nl-item').first().tap(); await S(60); }
  await m.screenshot({ path: 'l-movil-fin.png' });
  await m.click('[data-nl=si]'); await S(900); ver('celular: completar', dato('t1').estado === 'completada' && !await m.locator('#hoja-notas').count());
  await m.click('.tarea[data-id=t3] .titulo'); await S(300); await m.click('.hoja-ficha [data-nl=lista]'); await m.keyboard.type('Uno'); await m.keyboard.press('Enter'); await m.keyboard.type('Dos'); await m.keyboard.press('Enter'); await S(300);
  await m.screenshot({ path: 'l-movil-ficha.png' }); await S(700);
  ver('celular: ficha', dato('t3').notas === 'secreto pilas\n- Uno\n- Dos', dato('t3').notas);
  await m.click('.hoja-ficha .fi-pie [data-cerrar]');
  // rutina en la compu
  await p.keyboard.press('Escape'); await S(300); await p.locator('.columna-hoy', { hasText: 'Ejercicio' }).getByText('Ejercicio', { exact: true }).first().click(); await S(400);
  await p.click('.ficha [data-nl=lista]'); await p.keyboard.type('Estirar'); await p.keyboard.press('Enter'); await S(300); await p.locator('.nl-pend .nl-caja').click(); await S(300); await p.click('[data-nl=si]'); await S(900);
  ver('rutina de hoy completada', await p.evaluate(() => new Promise((ok) => { const r = indexedDB.open('app-tareas'); r.onsuccess = () => { const q = r.result.transaction('tareas').objectStore('tareas').get('r1'); q.onsuccess = () => { r.result.close(); ok(Object.values(q.result.registro || {}).includes('hecha') && q.result.estado === 'rutina'); }; }; })));
  fin(); await b.close();
})().catch((e) => { console.log('CORTÓ', e.message.slice(0, 600), errores); process.exit(1); });

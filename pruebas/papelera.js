const { chromium, srv, pagina, ver, dato, iso, semilla, errores, fin } = require('./comun');
const LEER = (id, tabla = 'tareas') => new Promise((r) => { const q = indexedDB.open('app-tareas'); q.onsuccess = () => { const g = q.result.transaction(tabla).objectStore(tabla).get(id); g.onsuccess = () => r(g.result); }; });
(async () => {
  semilla(); const b = await chromium.launch();
  const p = await pagina(b, 'pc'), m = await pagina(b, 'movil');
  const S = (x) => new Promise((r) => setTimeout(r, x));
  const syncPc = async () => { await p.click('.boton-drive'); await S(900); };
  const syncM = async () => { await m.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await S(900); };
  const papPc = async () => { if (!(await p.locator('.lb-tab.on[data-v=desc]').count())) await p.click('.lb-tab[data-v=desc]'); await S(150); return p.locator('.lb-pap').allInnerTexts(); };
  // borrar una tarea, un objetivo con cosas adentro y una idea
  await p.hover('.columna-hoy [data-drag-id=t3]'); await p.click('.columna-hoy [data-drag-id=t3] [data-a=menuFila]'); await p.click('[data-m=eliminar]'); await S(300);
  await p.click('.objetivo[data-id=viaje] .ob-nombre'); await S(300); await p.click('.mu-accs [data-a=editarT]'); await p.click('[data-borrar]'); await S(300); if (await p.locator('.mundo').count()) await p.locator('[data-a=salirMundo]').first().click(); await S(300);
  await p.evaluate(() => document.querySelector('[data-a=descartarIdea][data-id=i1]').click()); await S(300);
  let f = await papPc(); console.log(f.map((x) => x.replace(/\n+/g, ' | ')));
  ver('tres filas, sin la vieja ni la convertida', f.length === 3, f);
  ver('dice tarea y camino', f.some((x) => /tarea · Cuidado del Hogar › Alimentación/.test(x)), f);
  ver('objetivo agrupado', f.some((x) => /Viaje al sur[\s\S]*objetivo · 2 adentro/.test(x)), f);
  ver('idea', f.some((x) => /Idea suelta[\s\S]*idea/.test(x)), f);
  await p.screenshot({ path: 'pap-pc.png' });
  await S(1800); await syncM();
  await m.click('[data-a=pestana][data-p=bandeja]'); await m.click('.lb-tab[data-v=desc]'); await S(200);
  ver('el celular ve lo mismo', (await m.locator('.lb-fila').count()) === 3, await m.locator('.lb-fila').allInnerTexts());
  await m.screenshot({ path: 'pap-movil.png' });
  // recuperar objetivo desde el celular
  await m.click('[data-a=recuperar][data-id=viaje]'); await S(1200);
  ver('objetivo recuperado con lo de adentro', dato('viaje').estado === 'activa' && dato('v1').estado === 'activa' && dato('v2').estado === 'completada' && !('estadoPrevio' in dato('v1')), [dato('viaje'), dato('v1'), dato('v2')]);
  // recuperar tarea en la compu: vuelve a su lugar; deshacer y rehacer
  await syncPc();
  ver('la compu recibe lo recuperado', (await p.evaluate(LEER, 'viaje')).estado === 'activa');
  await papPc(); await p.click('[data-a=recuperar][data-id=t3]'); await S(300);
  let t3 = await p.evaluate(LEER, 't3'); ver('tarea vuelve a su lugar y día', t3.estado === 'activa' && t3.padreId === 'alim' && t3.compromiso === iso(), t3);
  await p.click('#deshacer button'); await S(300);
  ver('deshacer la recuperación', (await p.evaluate(LEER, 't3')).estado === 'descartada');
  // eliminar definitivamente, con cancelar antes
  await papPc(); await p.click('[data-a=eliminarDefinitivo][data-id=t3]'); await p.screenshot({ path: 'conf-pc.png' }); await p.click('#confirmar [data-no]');
  ver('cancelar no borra', (await p.evaluate(LEER, 't3')).titulo === 'Comprar pilas');
  await p.click('[data-a=eliminarDefinitivo][data-id=t3]'); await p.click('#confirmar [data-si]'); await S(3000);
  t3 = await p.evaluate(LEER, 't3');
  ver('lápida sin contenido', t3.estado === 'eliminada' && !JSON.stringify(t3).match(/pilas/), t3);
  ver('la nube no guarda texto', !JSON.stringify([...srv.filas.values()]).includes('secreto'), [...srv.filas.values()].filter((x) => JSON.stringify(x).includes('secreto')));
  ver('imagen borrada de la nube', srv.borrados.includes('U1/im1'), srv.borrados);
  ver('tiempo conservado', dato('s1', 'sesiones') && !dato('s1', 'sesiones').borrada);
  const hecho = await p.locator('.columna-hecho').innerText(); ver('historia "Tarea eliminada"', /Tarea eliminada/.test(hecho) && /20′ trabajadas/.test(hecho), hecho);
  await p.click('.columna-hecho .avance'); await S(200); ver('no abre ficha de lo eliminado', !(await p.locator('.ficha').count()));
  await p.keyboard.press('Control+z'); await S(200); await p.keyboard.press('Control+z'); await S(200); await p.keyboard.press('Control+z'); await S(300);
  ver('Ctrl+Z no revive lo eliminado', (await p.evaluate(LEER, 't3')).estado === 'eliminada');
  await syncM(); ver('desaparece en el celular', !(await m.evaluate(() => localStorage.getItem('hoy-cache'))).includes('pilas'));
  // otro dispositivo con copia vieja que la toca después
  const { fusion } = {}; const viejo = { id: 't3', titulo: 'Comprar pilas', estado: 'descartada', padreId: 'alim', creada: 1, actualizada: Date.now() + 60000 };
  srv.filas.set('tareas:t3', { user_id: 'U1', tabla: 'tareas', id: 't3', datos: viejo, actualizada: viejo.actualizada, modificado: new Date(Date.now()).toISOString().replace('Z', '000+00:00') });
  await syncPc(); await S(800); await syncPc();
  ver('una copia vieja no la revive', dato('t3').estado === 'eliminada', dato('t3'));
  // lugar inexistente → A clasificar
  await p.evaluate(() => 0);
  await S(300); await p.evaluate(() => document.querySelector('.columna-hoy [data-drag-id=t2]') && 1);
  await p.hover('.columna-hoy [data-drag-id=t2]'); await p.click('.columna-hoy [data-drag-id=t2]', { button: 'right', position: { x: 200, y: 10 } }); await p.click('[data-m=eliminar]'); await S(300);
  await p.click('.objetivo[data-id=hogar] .ob-nombre, .objetivo[data-id=hogar] .ob-chip'); await S(300); await p.click('.mu-accs [data-a=editarT]'); await p.click('[data-borrar]'); await S(400);
  f = await papPc(); ver('una borrada antes queda como fila propia', f.some((x) => /^Pedir turno/.test(x)) && f.some((x) => /^Cuidado del Hogar[\s\S]*ámbito/.test(x)), f);
  await p.click('[data-a=recuperar][data-id=t2]'); await S(300);
  const t2 = await p.evaluate(LEER, 't2'); ver('sin lugar va a A clasificar', t2.estado === 'sin_clasificar' && t2.padreId === null && !t2.compromiso && t2.notas, t2);
  // frecuente desde clasificar
  await p.evaluate(() => document.querySelector('[data-a=clasificar][data-id=i2]').click()); await p.click('[data-m=frecuente]'); await S(500);
  f = await papPc(); ver('la idea convertida no aparece', !f.some((x) => /Regar/.test(x)), f);
  // crear y deshacer no deja rastro en la Papelera
  await p.fill('#ingreso-hoy', 'Efímera'); await p.press('#ingreso-hoy', 'Enter'); await S(400); await p.click('#deshacer button'); await S(400);
  f = await papPc(); ver('lo creado y deshecho no aparece', !f.some((x) => /Efímera/.test(x)), f);
  // vaciar desde el celular, incluye lo viejo
  await S(1800); await syncM();
  await m.click('[data-a=verPapeleraVieja]'); ver('muestra lo de más de 30 días', /Cosa vieja/.test(await m.locator('.lb-lista').innerText()));
  await m.click('[data-a=vaciarPapelera]'); const q = await m.locator('#hoja-confirmar').innerText(); console.log(q.replace(/\n+/g, ' | ')); await m.screenshot({ path: 'vaciar-movil.png' });
  await m.click('#hoja-confirmar [data-si]'); await S(1200);
  ver('vaciado', (await m.locator('.lb-fila').count()) === 0 && dato('viejo').estado === 'eliminada' && dato('hogar').titulo === '', dato('viejo'));
  await syncPc(); f = await papPc(); ver('vacía también en la compu', f.length === 0, f);
  ver('la rutina del ámbito también', dato('r1').estado === 'eliminada');
  // borrar en el celular deslizando
  await p.fill('#ingreso-hoy', 'Desde la compu'); await p.press('#ingreso-hoy', 'Enter'); await S(2600); await syncM(); await m.click('[data-a=pestana][data-p=hoy]'); await S(200);
  await S(1500); // el celular se redibuja cada 30 s desde que abre, y ese redibujado corta el gesto: se deja pasar
  const li = m.locator('.tarea', { hasText: 'Desde la compu' }); const bb = await li.locator('.titulo').boundingBox();
  await m.mouse.move(bb.x + 60, bb.y + 8); await m.mouse.down(); await m.mouse.move(bb.x - 20, bb.y + 8, { steps: 5 }); await m.mouse.move(bb.x - 80, bb.y + 8, { steps: 5 }); await m.mouse.up(); await S(300);
  await m.click('#fondo-borrar [data-borrar]', { timeout: 3000 }); await S(1200); await syncPc();
  f = await papPc(); ver('borrada en el celular aparece en la Papelera de la compu', f.some((x) => /Desde la compu[\s\S]*tarea · Sin ámbito/.test(x)), f);
  fin(); await b.close();
})().catch((e) => { console.log('CORTÓ', e.message.slice(0, 600), errores); process.exit(1); });

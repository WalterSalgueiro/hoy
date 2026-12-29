const { chromium, srv, pagina, ver, dato, iso, semilla, errores, fin } = require('./comun');
(async () => {
  semilla(); const b = await chromium.launch(); const m = await pagina(b, 'movil'); const S = (x) => new Promise((r) => setTimeout(r, x));
  await m.screenshot({ path: 'mhoy.png' });
  await m.click('.tarea[data-id=t1] .titulo'); await S(200); ver('ficha del celular', await m.locator('#hoja-ficha').count() === 1);
  await m.click('[data-objetivo]'); await m.click('[data-elegir-objetivo=alim]'); await S(900); ver('cambia objetivo', dato('t1').padreId === 'alim');
  await m.click('[data-mas]'); await m.click('[data-frecuente]'); await S(300); await m.click('#aviso-movil button'); await S(900);
  ver('frecuente deshecha: anulada', [...srv.filas.values()].some((x) => x.datos.anulada));
  await m.click('.hoja-ficha .fi-pie [data-cerrar]'); await S(200);
  await m.click('.tarea[data-id=t1] [data-a=tildar]'); await S(900); ver('tildar', dato('t1').estado === 'completada');
  await m.click('[data-a=pestana][data-p=bandeja]'); await m.click('.idea[data-id=i1]'); await S(200); await m.locator('#hoja-clasificar button', { hasText: 'Frecuente' }).click(); await S(900);
  ver('idea a frecuente: marcada', dato('i1').convertida && dato('i1').estado === 'descartada', dato('i1'));
  await m.click('.lb-tab[data-v=desc]'); await S(200); ver('no aparece en la Papelera', !/Idea suelta/.test(await m.locator('.lb-lista').innerText()));
  await m.click('.idea[data-id=i2]'); await S(200); await m.locator('#hoja-clasificar button', { hasText: 'Descartar' }).click(); await S(400);
  ver('descartada aparece', /Regar plantas\s*idea/.test(await m.locator('.lb-lista').innerText()), await m.locator('.lb-lista').innerText());
  await m.click('[data-a=eliminarDefinitivo][data-id=i2]'); await m.screenshot({ path: 'mconf.png' }); await m.click('[data-si]'); await S(900); ver('eliminada', dato('i2').estado === 'eliminada');
  fin(); await b.close();
})().catch((e) => { console.log('CORTÓ', e.message.slice(0, 500), errores); process.exit(1); });
